import type { ContentMetadata, Example } from './vocabulary'
import type { Exercise } from './exercise'

/**
 * Software Engineering & AI Communication Lab — content + derived-state types.
 * Content lives in public/data/engineering-lab/. Mastery is NEVER stored here:
 * it is derived from the Learning Evidence ledger (services/labDimensions.ts).
 */

export type LabTrackId = 'communication' | 'technical' | 'interview' | 'prompting' | 'ai-dev'

export const LAB_TRACK_IDS: LabTrackId[] = ['communication', 'technical', 'interview', 'prompting', 'ai-dev']

/** `planned` modules are registered but hidden from learners and excluded from progress. */
export type LabStatus = 'live' | 'planned'

export interface LabModuleManifest extends ContentMetadata {
    id: string
    track: LabTrackId
    title: string
    titlePersian: string
    status: LabStatus
    /** Relative to public/data/engineering-lab/. Required when live. */
    file?: string
}

export interface LabManifest {
    version: number
    modules: LabModuleManifest[]
}

/**
 * Where an expression's Persian meanings come from. Meanings are NEVER invented at runtime:
 * - `library`: resolved from the vocabulary library via `libraryWord` (authoritative, all senses).
 * - `authored`: glosses written in the content file, shown only once `reviewed` is true.
 */
export type LabMeaningSource = 'library' | 'authored'

export interface LabExpression {
    id: string
    english: string
    context: string
    contextPersian: string
    meaningSource: LabMeaningSource
    libraryWord?: string
    /** Every authored sense. None may be dropped when displayed. */
    meanings?: string[]
    reviewed: boolean
    examples: Example[]
    /** Technical concepts this expression helps explain. */
    conceptIds?: string[]
}

/** An author-verified technical concept. `facts` are the ground truth used to judge technical accuracy. */
export interface LabConcept {
    id: string
    term: string
    termPersian?: string
    facts: string[]
}

export interface LabDialogueLine {
    speaker: string
    english: string
    persian: string
}

export type LabTaskKind = 'sentence' | 'explain' | 'message' | 'role-play' | 'review'

/** A free-production task. `frame` present = guided (assisted) production; absent = independent. */
export interface LabTask {
    id: string
    kind: LabTaskKind
    prompt: string
    promptPersian: string
    conceptIds?: string[]
    targetExpressions?: string[]
    frame?: string
    scenarioId?: string
}

/** Lesson order is enforced by validation: teach → check → produce → apply. */
export interface LabLesson {
    id: string
    track: LabTrackId
    title: string
    titlePersian: string
    objectives: { id: string; text: string; textPersian?: string }[]
    teach: LabExpression[]
    concepts?: LabConcept[]
    check: Exercise[]
    dialogue?: LabDialogueLine[]
    produce: LabTask[]
    apply: LabTask[]
}

/* ---------------- evidence-derived read model ---------------- */

export type LabDimensionId =
    | 'general-english'
    | 'professional-communication'
    | 'technical-vocabulary'
    | 'technical-explanation'
    | 'speaking-fluency'
    | 'listening-comprehension'
    | 'writing'
    | 'prompt-engineering'
    | 'ai-dev-communication'

export type LabDimensionStatus = 'unknown' | 'emerging' | 'established'

export interface LabDimensionSummary {
    id: LabDimensionId
    status: LabDimensionStatus
    /** Items with independent, verified evidence at the dimension's target stage. */
    demonstrated: number
    /** Items the learner has any evidence for. */
    touched: number
}

/** Five-level understanding of one technical concept. Each level is evidenced on its own — never inferred from another. */
export type LabUnderstandingLevel =
    | 'understands'
    | 'recognizes-terminology'
    | 'explains-with-help'
    | 'explains-independently'
    | 'defends-decision'

export const LAB_UNDERSTANDING_LEVELS: LabUnderstandingLevel[] = [
    'understands',
    'recognizes-terminology',
    'explains-with-help',
    'explains-independently',
    'defends-decision',
]

export type LabUnderstanding = Record<LabUnderstandingLevel, boolean>

/** Axes of one evaluated answer. Technical correctness and language quality are never combined. */
export type LabTechnicalVerdict = 'correct' | 'partly' | 'incorrect' | 'cannot-judge'

export interface LabAnswerOutcome {
    /** Concept judged, if any. */
    conceptId?: string
    technical: LabTechnicalVerdict
    /** Language issues found (valid alternative phrasings are NOT counted). */
    languageIssues: number
    /** Communication objective met (structure, completeness, trade-offs). null = not judged. */
    communicationMet: boolean | null
}

/* ---------------- interactive engineering simulation ---------------- */

export type LabScenarioRole = 'teammate' | 'manager' | 'interviewer' | 'product-manager' | 'client' | 'reviewer'

/** What the learner is expected to DO in a step. Drives the AI's in-character behaviour, not a grade. */
export type LabStepExpectation =
    | 'clarify'
    | 'hypothesis'
    | 'investigate'
    | 'solution'
    | 'respond-objection'
    | 'explain'
    | 'compare'

export interface LabScenarioStep {
    id: string
    objective: string
    objectivePersian: string
    /** The in-character line that opens this step. */
    aiOpening: string
    expects: LabStepExpectation[]
    /** After this many learner turns the step moves on, marked incomplete rather than looping forever. */
    maxTurns: number
    /** Who the learner is addressing — tone and detail are judged against this, not an expert default. */
    audience?: string
    /** Code or log the learner must react to. */
    snippet?: string
    conceptIds?: string[]
    /** Shown on request. Using it makes the turn assisted, never independent. */
    hint?: string
    hintPersian?: string
}

export interface LabScenario extends ContentMetadata {
    id: string
    title: string
    titlePersian: string
    role: LabScenarioRole
    learnerRole: string
    situation: string
    situationPersian: string
    concepts?: LabConcept[]
    steps: LabScenarioStep[]
    completionCriteria: string
}

export interface LabScenarioManifestEntry extends ContentMetadata {
    id: string
    title: string
    titlePersian: string
    status: LabStatus
    file?: string
}

/** How the AI judged the learner's latest turn against the step objective. Never shown as a score. */
export type LabStepStatus = 'objective-met' | 'continue' | 'needs-prompt'

export interface LabTurn {
    role: 'ai' | 'learner'
    text: string
    stepId: string
    at: number
    /** Learner turns only. A typed turn is never speaking evidence. */
    inputMethod?: 'text' | 'voice'
    voiceConfidence?: number | null
    /** The learner used the step hint before this turn. */
    assisted?: boolean
}

export interface LabScenarioState {
    scenarioId: string
    stepIndex: number
    turns: LabTurn[]
    status: 'active' | 'completed'
    startedAt: number
    /** Steps that ran out of turns without the objective being met. */
    incompleteSteps: string[]
    /** Steps where the learner revealed the hint. */
    hintedSteps: string[]
    /** Steps whose objective the learner met unaided. */
    metSteps: string[]
}
