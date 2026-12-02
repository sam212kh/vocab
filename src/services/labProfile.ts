import { conceptKey, lexKey, objectiveKey } from './evidenceBridge'
import { conceptUnderstanding, highestUnderstandingLevel, summarizeDimension } from './labDimensions'
import { PROMPT_DIMENSION_IDS } from '../types/promptWorkshop'

import type { EvidenceEntry, ItemSummary } from '../types/evidence'
import type {
    LabConcept,
    LabDailyManifestEntry,
    LabDimensionId,
    LabDimensionSummary,
    LabLesson,
    LabScenario,
    LabScenarioManifestEntry,
    LabUnderstandingLevel,
} from '../types/engineeringLab'
import type { PromptChallengeManifestEntry } from '../types/promptWorkshop'

/**
 * Builds the learner's nine-dimension Lab profile from content + the evidence ledger. PURE.
 *
 * Nothing here is stored and nothing is assumed. A dimension the learner has produced no
 * independent, verified evidence for is `unknown` — which is a real answer, not zero. The
 * difference matters: "we have not assessed this" and "you are bad at this" are not the
 * same claim, and only one of them is true here.
 */

type SummaryLookup = (key: string) => ItemSummary | null

/** Everything the profile can be computed from. Missing content simply contributes no keys. */
export interface LabProfileSources {
    lessons: LabLesson[]
    scenarios: { entry: LabScenarioManifestEntry; scenario: LabScenario }[]
    challenges: PromptChallengeManifestEntry[]
    daily: LabDailyManifestEntry[]
}

export const emptySources = (): LabProfileSources => ({ lessons: [], scenarios: [], challenges: [], daily: [] })

/**
 * Which evidence mode counts as "demonstrated" for each dimension. These differ on purpose:
 * knowing a term is recognition, explaining a concept unprompted is production, and holding a
 * position under challenge is application. Using one bar for all nine would let an easy
 * dimension stand in for a hard one.
 */
const TARGET: Record<LabDimensionId, EvidenceEntry['mode']> = {
    'general-english': 'recall',
    'professional-communication': 'production',
    'technical-vocabulary': 'recognition',
    'technical-explanation': 'production',
    'speaking-fluency': 'production',
    'listening-comprehension': 'recognition',
    writing: 'production',
    'prompt-engineering': 'production',
    'ai-dev-communication': 'application',
}

const COMMUNICATION_TRACKS = new Set(['communication', 'interview'])
const TECHNICAL_TRACKS = new Set(['technical', 'ai-dev'])

function lessonKeys(lessons: LabLesson[]) {
    const general: string[] = []
    const technicalTerms: string[] = []
    const technicalConcepts: string[] = []
    const communication: string[] = []
    const listening: string[] = []

    for (const lesson of lessons) {
        const technical = TECHNICAL_TRACKS.has(lesson.track)

        for (const expression of lesson.teach) {
            const key = lexKey(expression.english)

            /* A phrase is vocabulary in both senses; which dimension it feeds is the track's call. */
            if (technical) technicalTerms.push(key)
            else general.push(key)
        }

        for (const concept of lesson.concepts ?? []) technicalConcepts.push(conceptKey(concept.id))

        if (COMMUNICATION_TRACKS.has(lesson.track) || technical) {
            for (const objective of lesson.objectives) communication.push(objectiveKey(lesson.id, objective.id))
        }

        /* Listening is evidenced by the dialogue step, and only where a dialogue exists. */
        if (lesson.dialogue?.length) listening.push(objectiveKey(lesson.id, 'listen'))
    }

    return { general, technicalTerms, technicalConcepts, communication, listening }
}

function scenarioKeys(scenarios: LabProfileSources['scenarios']) {
    const communication: string[] = []
    const concepts: string[] = []
    const aiDev: string[] = []

    for (const { entry, scenario } of scenarios) {
        for (const step of scenario.steps) {
            const key = objectiveKey(`engineering-lab/scenario/${scenario.id}`, step.id)

            /* Instructing and reviewing an agent is its own dimension, not general communication. */
            if (entry.id === 'agent-instruction') aiDev.push(key)
            else communication.push(key)
        }

        for (const concept of scenario.concepts ?? []) concepts.push(conceptKey(concept.id))
    }

    return { communication, concepts, aiDev }
}

function promptKeys(challenges: PromptChallengeManifestEntry[], daily: LabDailyManifestEntry[]) {
    const keys: string[] = []

    for (const challenge of challenges) {
        for (const dimension of PROMPT_DIMENSION_IDS) keys.push(objectiveKey(`prompt-workshop/${challenge.id}`, dimension))
    }

    /* Daily prompt items write under their own challenge id, so they count here too. */
    for (const item of daily.filter(entry => entry.kind === 'improve-prompt')) {
        for (const dimension of PROMPT_DIMENSION_IDS) keys.push(objectiveKey(`prompt-workshop/daily/${item.id}`, dimension))
    }

    return keys
}

function dailyKeys(daily: LabDailyManifestEntry[]) {
    const writing: string[] = []
    const communication: string[] = []

    for (const item of daily) {
        const key = objectiveKey(`engineering-lab/daily/${item.id}`, item.kind)

        if (item.kind === 'slack-message') writing.push(key)
        else if (item.kind !== 'improve-prompt') communication.push(key)
    }

    return { writing, communication }
}

/** Ledger keys per dimension. Exported so a test can assert the mapping without a store. */
export function dimensionKeys(sources: LabProfileSources): Record<LabDimensionId, string[]> {
    const lesson = lessonKeys(sources.lessons)
    const scenario = scenarioKeys(sources.scenarios)
    const day = dailyKeys(sources.daily)

    const communication = [...lesson.communication, ...scenario.communication, ...day.communication]

    return {
        'general-english': lesson.general,
        'professional-communication': communication,
        'technical-vocabulary': lesson.technicalTerms,
        'technical-explanation': [...lesson.technicalConcepts, ...scenario.concepts],
        /* Speaking and writing are the same items seen through a different lens: the ledger
         * records which skill each attempt used, so the same key can evidence either. */
        'speaking-fluency': communication,
        'listening-comprehension': lesson.listening,
        writing: [...day.writing, ...promptKeys(sources.challenges, sources.daily)],
        'prompt-engineering': promptKeys(sources.challenges, sources.daily),
        'ai-dev-communication': scenario.aiDev,
    }
}

export interface LabProfileDimension extends LabDimensionSummary {
    /** No content maps to this dimension yet, so `unknown` means "nothing to do", not "not tried". */
    unavailable: boolean
}

/** Speaking and writing must be evidenced by the matching skill, not by any attempt at all. */
const SKILL_FILTER: Partial<Record<LabDimensionId, 'speaking' | 'writing'>> = {
    'speaking-fluency': 'speaking',
    writing: 'writing',
}

function withSkill(summaryFor: SummaryLookup, skill: 'speaking' | 'writing'): SummaryLookup {
    return key => {
        const summary = summaryFor(key)

        if (!summary) return null

        const history = summary.history.filter(entry => entry.skill === skill)

        if (!history.length) return null

        return { ...summary, history, evidenceCount: history.length }
    }
}

export function buildLabProfile(sources: LabProfileSources, summaryFor: SummaryLookup): LabProfileDimension[] {
    const keys = dimensionKeys(sources)

    return (Object.keys(TARGET) as LabDimensionId[]).map(id => {
        const skill = SKILL_FILTER[id]
        const lookup = skill ? withSkill(summaryFor, skill) : summaryFor
        const summary = summarizeDimension({ id, keys: keys[id], target: TARGET[id] }, lookup)

        return { ...summary, unavailable: keys[id].length === 0 }
    })
}

export interface LabConceptProfile {
    id: string
    term: string
    termPersian?: string
    highest: LabUnderstandingLevel | null
    levels: ReturnType<typeof conceptUnderstanding>
}

/** Every concept the learner could have met, with its five-level ladder. */
export function conceptProfiles(sources: LabProfileSources, summaryFor: SummaryLookup): LabConceptProfile[] {
    const concepts = new Map<string, LabConcept>()
    const terms = new Map<string, Set<string>>()

    const add = (concept: LabConcept, expressions: string[]) => {
        if (!concepts.has(concept.id)) concepts.set(concept.id, concept)

        const bucket = terms.get(concept.id) ?? new Set<string>()

        for (const expression of expressions) bucket.add(expression)
        terms.set(concept.id, bucket)
    }

    for (const lesson of sources.lessons) {
        for (const concept of lesson.concepts ?? []) {
            add(concept, lesson.teach.filter(expression => expression.conceptIds?.includes(concept.id)).map(expression => expression.english))
        }
    }

    for (const { scenario } of sources.scenarios) for (const concept of scenario.concepts ?? []) add(concept, [])

    return [...concepts.values()].map(concept => {
        const levels = conceptUnderstanding(concept.id, [...(terms.get(concept.id) ?? [])], summaryFor)

        return { id: concept.id, term: concept.term, termPersian: concept.termPersian, highest: highestUnderstandingLevel(levels), levels }
    })
}

/** How much of the profile rests on anything at all — used to caption it honestly. */
export function profileCoverage(dimensions: LabProfileDimension[]): { assessed: number; available: number } {
    const available = dimensions.filter(dimension => !dimension.unavailable)

    return { assessed: available.filter(dimension => dimension.status !== 'unknown').length, available: available.length }
}
