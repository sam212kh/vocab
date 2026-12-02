import type { ContentMetadata } from './vocabulary'
import type { LabStatus } from './engineeringLab'

/**
 * Prompt Engineering Workshop — content + evaluation types.
 *
 * Prompting is taught here as REQUIREMENT COMMUNICATION, not as keywords: every
 * dimension below asks whether another party (human or agent) could act on the
 * instruction, never whether it contains a magic phrase.
 */

export type PromptDimensionId =
    | 'goal'
    | 'context'
    | 'specificity'
    | 'constraints'
    | 'acceptance'
    | 'scope'
    | 'format'
    | 'examples'
    | 'edge-cases'
    | 'verification'

export const PROMPT_DIMENSION_IDS: PromptDimensionId[] = [
    'goal',
    'context',
    'specificity',
    'constraints',
    'acceptance',
    'scope',
    'format',
    'examples',
    'edge-cases',
    'verification',
]

/**
 * `cannot-judge` is a real outcome, not a failure: it is what the gateway returns when the
 * model's claim did not quote the learner's prompt, so nothing is recorded either way.
 */
export type PromptDimensionVerdict = 'met' | 'partly' | 'missing' | 'cannot-judge'

export interface PromptDimensionResult {
    id: PromptDimensionId
    verdict: PromptDimensionVerdict
    /** Exact words from the learner's prompt that justify a `met`/`partly`. Empty otherwise. */
    quote: string
    why: string
    whyPersian: string
}

export type PromptChallengeLevel = 'foundation' | 'practitioner' | 'advanced'

/** One rung of the vague → agent-workflow ladder. Shown only AFTER the learner has submitted. */
export interface PromptLadderRung {
    tier: 'vague' | 'structured' | 'context-rich' | 'specified' | 'agent-workflow'
    prompt: string
    /** What this rung adds that the one below it lacked. */
    gap: string
    gapPersian: string
}

export interface PromptChallenge extends ContentMetadata {
    id: string
    title: string
    titlePersian: string
    level: PromptChallengeLevel
    status: LabStatus
    /** The engineering task the learner must write a prompt for. */
    brief: string
    briefPersian: string
    /** Facts about the codebase/situation the learner may legitimately use. Never invented at runtime. */
    context: string[]
    contextPersian: string[]
    snippet?: string
    /** Only these dimensions are judged for this challenge. A dimension that cannot apply is never scored. */
    dimensions: PromptDimensionId[]
    /** Locked until a submission exists — the learner must write first. */
    reference: {
        prompt: string
        notes: string[]
        notesPersian: string[]
    }
    ladder?: PromptLadderRung[]
}

export interface PromptChallengeManifestEntry extends ContentMetadata {
    id: string
    title: string
    titlePersian: string
    level: PromptChallengeLevel
    status: LabStatus
    file?: string
}

export interface PromptEvaluation {
    schemaVersion: string
    dimensions: PromptDimensionResult[]
    /** A rewrite of the learner's own prompt, not a replacement task. Empty when the model could not ground it. */
    improved: string
    /** The single most valuable thing to add next. */
    nextStep: string
    nextStepPersian: string
    needsHumanCheck: boolean
}

/** What the learner has done on one challenge. Submission timestamps gate the reference prompt. */
export interface PromptAttemptState {
    challengeId: string
    draft: string
    /** Each submitted prompt, oldest first. Empty = reference still locked. */
    submissions: { text: string; at: number }[]
    /** The learner chose to reveal the reference prompt or the ladder. */
    revealedAt: number | null
}
