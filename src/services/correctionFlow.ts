/**
 * Pure decision logic for "mandatory correction" — generalizes the proven
 * shape of recallAttempt.ts (retry -> finalize-wrong-then-reveal ->
 * record-final-recall) to any surface that must force a learner to produce
 * a corrected answer before continuing, instead of just showing the fix and
 * letting them click past it. recallAttempt.ts itself is untouched; this is
 * a separate, more general primitive other surfaces share so the gate isn't
 * reimplemented per view.
 *
 * Two shapes of "correct":
 * - Fixed-answer surfaces (Grammar, Translation, fill-blank, dictation):
 *   there's one known right answer, so the retype loop is uncapped — call
 *   with no `capped` option. The learner always gets there eventually.
 * - AI-graded free text (Engineering Lab, Writing, Conversation): there's no
 *   single right string, and every retype costs a Gateway call, so the loop
 *   is capped — further wrong retypes past the cap release the gate anyway
 *   rather than trap the learner forever.
 */

export interface CorrectionFlowState {
    /** 'answering' before any submission; 'correcting' once a wrong answer demanded a retype. */
    stage: 'answering' | 'correcting'
    /** Retype attempts made so far while in 'correcting'. */
    correctionAttemptsUsed: number
}

export type CorrectionFlowDecision =
    /** Correct on the first try, or the retype matched — nothing more required. */
    | { action: 'accept' }
    /** First wrong answer — reveal the correction and demand a retype. */
    | { action: 'require-correction' }
    /** Retype still wrong, more tries allowed — demand another retype. */
    | { action: 'retry-correction' }
    /** Retype still wrong after the cap — release the gate so the learner isn't stuck. */
    | { action: 'release-after-cap' }

export function decideCorrectionFlow(
    isCorrect: boolean,
    state: CorrectionFlowState,
    options: { capped?: number } = {}
): CorrectionFlowDecision {
    if (isCorrect) return { action: 'accept' }

    if (state.stage === 'answering') return { action: 'require-correction' }

    if (options.capped !== undefined && state.correctionAttemptsUsed >= options.capped) {
        return { action: 'release-after-cap' }
    }

    return { action: 'retry-correction' }
}
