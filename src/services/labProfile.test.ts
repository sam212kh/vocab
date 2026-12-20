import { describe, expect, it } from 'vitest'

import { buildLabProfile, conceptProfiles, dimensionKeys, emptySources, profileCoverage } from './labProfile'

import type { EvidenceEntry, ItemSummary } from '../types/evidence'
import type { LabDimensionId, LabLesson, LabScenario, LabScenarioManifestEntry } from '../types/engineeringLab'

const entry = (over: Partial<EvidenceEntry> = {}): EvidenceEntry =>
    ({ t: 1, mode: 'production', ok: true, independent: true, verified: true, skill: 'writing', ...over } as EvidenceEntry)

/** Minimal summary: only the fields the profile actually reads. */
const summary = (key: string, history: EvidenceEntry[]): ItemSummary =>
    ({ key, kind: 'objective', history, evidenceCount: history.length } as unknown as ItemSummary)

const lookupOf = (map: Record<string, EvidenceEntry[]>) => (key: string) =>
    (map[key] ? summary(key, map[key]) : null)

const lesson = (over: Partial<LabLesson> = {}): LabLesson => ({
    id: 'technical/explain-api',
    track: 'technical',
    title: 'Explaining an API',
    titlePersian: 'توضیح API',
    objectives: [{ id: 'obj-1', text: 'Explain an endpoint' }],
    teach: [{ id: 'e1', english: 'the contract', context: '', contextPersian: '', meaningSource: 'authored', reviewed: true, examples: [], conceptIds: ['api-contract'] }],
    concepts: [{ id: 'api-contract', term: 'API contract', facts: ['It is the agreed shape.'] }],
    check: [],
    produce: [],
    apply: [],
    ...over,
})

const scenarioPair = (id: string, steps: string[], concepts: string[] = []) => ({
    entry: { id, title: id, titlePersian: id, status: 'live' as const, file: `${id}.json` } as LabScenarioManifestEntry,
    scenario: {
        id,
        steps: steps.map(step => ({ id: step, objective: '', objectivePersian: '', aiOpening: '', expects: [], maxTurns: 3 })),
        concepts: concepts.map(cid => ({ id: cid, term: cid, facts: ['f'] })),
    } as unknown as LabScenario,
})

describe('dimensionKeys', () => {
    it('sends technical terms and general phrases to different dimensions', () => {
        const keys = dimensionKeys({
            ...emptySources(),
            lessons: [lesson(), lesson({ id: 'communication/standup', track: 'communication', concepts: [], teach: [{ id: 'e2', english: 'to be blocked', context: '', contextPersian: '', meaningSource: 'authored', reviewed: true, examples: [] }] })],
        })

        expect(keys['technical-vocabulary']).toEqual(['lex:the contract'])
        expect(keys['general-english']).toEqual(['lex:to be blocked'])
    })

    it('counts a listening key only where a dialogue exists', () => {
        const withDialogue = dimensionKeys({ ...emptySources(), lessons: [lesson({ dialogue: [{ speaker: 'A', english: 'hi', persian: 'سلام' }] })] })
        const without = dimensionKeys({ ...emptySources(), lessons: [lesson()] })

        expect(withDialogue['listening-comprehension']).toEqual(['objective:technical/explain-api#listen'])
        expect(without['listening-comprehension']).toEqual([])
    })

    it('treats agent instruction as its own dimension, not general communication', () => {
        const keys = dimensionKeys({ ...emptySources(), scenarios: [scenarioPair('agent-instruction', ['s1']), scenarioPair('api-incident', ['s1'])] })

        expect(keys['ai-dev-communication']).toEqual(['objective:engineering-lab/scenario/agent-instruction#s1'])
        expect(keys['professional-communication']).toEqual(['objective:engineering-lab/scenario/api-incident#s1'])
    })

    it('counts daily prompt items toward prompt engineering, under their own id', () => {
        const keys = dimensionKeys({
            ...emptySources(),
            daily: [{ id: 'd-prompt', kind: 'improve-prompt', title: 't', titlePersian: 'ت', estimatedMinutes: 8, status: 'live', file: 'x.json' }],
        })

        expect(keys['prompt-engineering']).toContain('objective:prompt-workshop/daily/d-prompt#goal')
        /* A prompt item is not also general communication: it would double-count. */
        expect(keys['professional-communication']).toEqual([])
    })

    it('routes a Slack message to writing, not to speaking', () => {
        const keys = dimensionKeys({
            ...emptySources(),
            daily: [{ id: 'd-slack', kind: 'slack-message', title: 't', titlePersian: 'ت', estimatedMinutes: 5, status: 'live', file: 'x.json' }],
        })

        expect(keys.writing).toContain('objective:engineering-lab/daily/d-slack#slack-message')
        expect(keys['speaking-fluency']).toEqual([])
    })
})

describe('buildLabProfile', () => {
    const sources = { ...emptySources(), scenarios: [scenarioPair('api-incident', ['clarify', 'hypothesis', 'investigate'])] }
    const key = (step: string) => `objective:engineering-lab/scenario/api-incident#${step}`

    it('reports a dimension with no evidence as unknown, never as zero', () => {
        const profile = buildLabProfile(sources, () => null)
        const communication = profile.find(dimension => dimension.id === 'professional-communication')!

        expect(communication.status).toBe('unknown')
        expect(communication.demonstrated).toBe(0)
        expect(communication.touched).toBe(0)
        expect(communication.unavailable).toBe(false)
    })

    it('marks a dimension with no content at all as unavailable', () => {
        const profile = buildLabProfile(sources, () => null)

        expect(profile.find(dimension => dimension.id === 'listening-comprehension')!.unavailable).toBe(true)
        expect(profile.find(dimension => dimension.id === 'professional-communication')!.unavailable).toBe(false)
    })

    it('does not count assisted or unverified work toward a dimension', () => {
        const lookup = lookupOf({
            [key('clarify')]: [entry({ mode: 'application', independent: false })],
            [key('hypothesis')]: [entry({ mode: 'application', verified: false })],
        })

        const communication = buildLabProfile(sources, lookup).find(dimension => dimension.id === 'professional-communication')!

        /* Both attempts are recorded, so they are "touched" — but neither is demonstrated. */
        expect(communication.touched).toBe(2)
        expect(communication.demonstrated).toBe(0)
        expect(communication.status).toBe('unknown')
    })

    it('needs repeated demonstrations before calling a dimension established', () => {
        const once = lookupOf({ [key('clarify')]: [entry({ mode: 'production' })] })
        const thrice = lookupOf({
            [key('clarify')]: [entry({ mode: 'production' })],
            [key('hypothesis')]: [entry({ mode: 'production' })],
            [key('investigate')]: [entry({ mode: 'production' })],
        })

        expect(buildLabProfile(sources, once).find(d => d.id === 'professional-communication')!.status).toBe('emerging')
        expect(buildLabProfile(sources, thrice).find(d => d.id === 'professional-communication')!.status).toBe('established')
    })

    it('does not let typed work evidence speaking', () => {
        const typed = lookupOf({
            [key('clarify')]: [entry({ mode: 'production', skill: 'writing' })],
            [key('hypothesis')]: [entry({ mode: 'production', skill: 'writing' })],
            [key('investigate')]: [entry({ mode: 'production', skill: 'writing' })],
        })

        const profile = buildLabProfile(sources, typed)

        expect(profile.find(d => d.id === 'professional-communication')!.status).toBe('established')
        /* Same items, same successes — but none of them was spoken. */
        expect(profile.find(d => d.id === 'speaking-fluency')!.status).toBe('unknown')
        expect(profile.find(d => d.id === 'speaking-fluency')!.touched).toBe(0)
    })

    it('counts spoken work toward speaking', () => {
        const spoken = lookupOf({ [key('clarify')]: [entry({ mode: 'production', skill: 'speaking' })] })

        expect(buildLabProfile(sources, spoken).find(d => d.id === 'speaking-fluency')!.demonstrated).toBe(1)
    })

    it('returns all nine dimensions, always', () => {
        const ids = buildLabProfile(emptySources(), () => null).map(dimension => dimension.id)

        expect(ids).toEqual<LabDimensionId[]>([
            'general-english', 'professional-communication', 'technical-vocabulary', 'technical-explanation',
            'speaking-fluency', 'listening-comprehension', 'writing', 'prompt-engineering', 'ai-dev-communication',
        ])
    })
})

describe('conceptProfiles', () => {
    const sources = { ...emptySources(), lessons: [lesson()], scenarios: [scenarioPair('api-incident', ['s1'], ['slow-query'])] }

    it('collects concepts from lessons and scenarios without duplicating them', () => {
        const profiles = conceptProfiles({ ...sources, scenarios: [...sources.scenarios, scenarioPair('other', ['s1'], ['slow-query'])] }, () => null)

        expect(profiles.map(profile => profile.id)).toEqual(['api-contract', 'slow-query'])
    })

    it('reports no understanding at all when there is no evidence', () => {
        const profile = conceptProfiles(sources, () => null)[0]

        expect(profile.highest).toBeNull()
        expect(Object.values(profile.levels).every(value => value === false)).toBe(true)
    })

    it('does not infer a lower level from a higher one', () => {
        /* Defending a decision is application. It must not back-fill "recognises the terminology". */
        const lookup = lookupOf({ 'concept:api-contract': [entry({ mode: 'application' })] })
        const profile = conceptProfiles(sources, lookup).find(item => item.id === 'api-contract')!

        expect(profile.levels['defends-decision']).toBe(true)
        expect(profile.levels['recognizes-terminology']).toBe(false)
        expect(profile.levels['explains-independently']).toBe(false)
    })

    it('reads terminology recognition from the lesson\'s own expressions', () => {
        const lookup = lookupOf({ 'lex:the contract': [entry({ mode: 'recognition' })] })
        const profile = conceptProfiles(sources, lookup).find(item => item.id === 'api-contract')!

        expect(profile.levels['recognizes-terminology']).toBe(true)
        expect(profile.highest).toBe('recognizes-terminology')
    })
})

describe('profileCoverage', () => {
    it('counts only dimensions the content can actually evidence', () => {
        const profile = buildLabProfile({ ...emptySources(), scenarios: [scenarioPair('api-incident', ['clarify'])] }, () => null)

        const coverage = profileCoverage(profile)

        expect(coverage.assessed).toBe(0)
        /* Communication and speaking share the key set; the other seven have no content. */
        expect(coverage.available).toBe(2)
    })
})
