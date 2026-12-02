import { objectiveKey } from './evidenceBridge'

import { PROMPT_DIMENSION_IDS } from '../types/promptWorkshop'

import type { RecordPerformanceInput } from '../stores/performance'
import type { EvidenceInput } from '../types/evidence'
import type {
    PromptAttemptState,
    PromptChallenge,
    PromptDimensionId,
    PromptDimensionVerdict,
} from '../types/promptWorkshop'

/**
 * What the gateway actually sends back. `id` is a plain string on the wire, so this layer
 * verifies it is a dimension the app knows rather than trusting the response's shape.
 */
export interface JudgedDimension {
    id: string
    verdict: PromptDimensionVerdict
}

/**
 * Prompt Workshop — pure rules. No I/O, no store, no fetch.
 *
 * The teaching rule this file exists to enforce: **the learner writes before they are shown
 * anything.** The reference prompt and the tier ladder stay locked until a submission exists,
 * because reading a good prompt first and then writing teaches recognition, not production.
 */

export const DIMENSION_SET = new Set<string>(PROMPT_DIMENSION_IDS)

export function emptyAttempt(challengeId: string): PromptAttemptState {
    return { challengeId, draft: '', submissions: [], revealedAt: null }
}

/** The one gate. Everything the learner could copy from is behind it. */
export function referenceUnlocked(attempt: PromptAttemptState | null): boolean {
    return !!attempt && attempt.submissions.length > 0
}

/** Dimensions this challenge declares, filtered to ones the app actually knows. */
export function dimensionsFor(challenge: Pick<PromptChallenge, 'dimensions'>): PromptDimensionId[] {
    return challenge.dimensions.filter((id): id is PromptDimensionId => DIMENSION_SET.has(id))
}

export function recordSubmission(attempt: PromptAttemptState, text: string, at: number): PromptAttemptState {
    const trimmed = text.trim()

    if (!trimmed) return attempt

    return { ...attempt, draft: '', submissions: [...attempt.submissions, { text: trimmed, at }] }
}

/**
 * Revealing is a one-way, recorded act. It cannot be undone, and evidence written after it
 * is never independent — the learner has seen the answer by then.
 */
export function reveal(attempt: PromptAttemptState, at: number): PromptAttemptState {
    if (!referenceUnlocked(attempt)) return attempt

    return attempt.revealedAt === null ? { ...attempt, revealedAt: at } : attempt
}

export interface PromptAttemptProgress {
    attempts: number
    /** Dimensions the gateway could actually anchor in the learner's words. */
    judged: number
    met: number
    asked: number
}

export function attemptProgress(dimensions: JudgedDimension[], attempts: number): PromptAttemptProgress {
    return {
        attempts,
        asked: dimensions.length,
        judged: dimensions.filter(item => item.verdict !== 'cannot-judge').length,
        met: dimensions.filter(item => item.verdict === 'met').length,
    }
}

export interface PromptEvidenceInput {
    challengeId: string
    evaluation: { dimensions: JudgedDimension[] }
    /** The learner had already revealed the reference prompt or ladder when they wrote this. */
    afterReveal: boolean
    at?: number
}

export interface PromptEvidence {
    evidence: EvidenceInput[]
    performance: RecordPerformanceInput[]
}

/**
 * One evidence item per judged dimension, so the learner's prompt skill is a profile rather
 * than a score. Honesty rules, same as the rest of the Lab:
 *
 * - `cannot-judge` writes NOTHING. A dimension the model could not anchor is not evidence
 *   either way — neither a pass nor a failure.
 * - `partly` is recorded as not-ok: half a requirement is a requirement an agent can misread.
 * - After the reference prompt has been revealed, nothing is independent. The learner may
 *   keep practising; it simply stops counting toward a stage.
 */
export function evidenceForPromptAttempt(input: PromptEvidenceInput): PromptEvidence {
    const evidence: EvidenceInput[] = []

    for (const dimension of input.evaluation.dimensions) {
        if (dimension.verdict === 'cannot-judge') continue
        /* An id the app does not know would write an orphan ledger key no dimension reads. */
        if (!DIMENSION_SET.has(dimension.id)) continue

        evidence.push({
            key: objectiveKey(`prompt-workshop/${input.challengeId}`, dimension.id),
            kind: 'objective',
            mode: 'production',
            ok: dimension.verdict === 'met',
            q: dimension.verdict,
            independent: !input.afterReveal,
            verified: true,
            ctx: `prompt:${input.challengeId}`,
            skill: 'writing',
            at: input.at,
        })
    }

    /* A prompt is written, never spoken: writing analytics only, and only when something was judged. */
    const performance: RecordPerformanceInput[] = evidence.length
        ? [{
            skill: 'writing',
            activityId: `prompt-${input.challengeId}`,
            lessonId: `prompt-workshop/${input.challengeId}`,
            result: evidence.every(item => item.ok) ? 'correct' : 'incorrect',
            context: 'professional',
        }]
        : []

    return { evidence, performance }
}

/** Ledger keys for the `prompt-engineering` Lab dimension, across every challenge attempted. */
export function promptDimensionKeys(challengeIds: string[], dimensions: PromptDimensionId[]): string[] {
    return challengeIds.flatMap(id => dimensions.map(dimension => objectiveKey(`prompt-workshop/${id}`, dimension)))
}
