/**
 * Pure decision logic for "active recall correction" — what should happen
 * after a typed recall attempt, independent of any view/store. Kept here
 * (not inline in PracticeView.vue/MeaningRecallView.vue) specifically so
 * it's unit-testable, same convention as `guidedLearning.ts`/`soundLabMath.ts`.
 *
 * Replaces the old "wrong answer -> passive reveal -> Continue" flow with:
 *   wrong, attempts remain -> retry (never shown the answer)
 *   wrong, attempts exhausted -> finalize as wrong, THEN force one revealed
 *     confirmation recall (taught, not graded against SRS again)
 *   correct (first try or any retry before reveal) -> finalize as correct,
 *     independent — slower is still independent, since nothing was shown
 *   the post-reveal confirmation recall's own result is recorded separately
 *     as assisted (independent: false), never upgraded to independent mastery
 */

export interface RecallAttemptState {
    /** Wrong submissions so far for the current item, before any reveal. */
    attemptsUsed: number
    /** True once attempts were exhausted and the answer has been revealed, awaiting the final confirmation recall. */
    awaitingFinalRecall: boolean
}

export type RecallAttemptDecision =
    /** First-or-retry success with nothing ever shown — finalize as independent correct. */
    | { action: 'finalize-correct' }
    /** Wrong, but attempts remain — never reveal, let them try again. */
    | { action: 'retry' }
    /** Wrong, attempts exhausted — finalize as wrong (SRS/evidence fire once), then reveal + demand one more typed recall. */
    | { action: 'finalize-wrong-then-reveal' }
    /** The post-reveal confirmation recall's own result — evidence only, independent: false, no further SRS write. */
    | { action: 'record-final-recall'; correct: boolean }

export function decideRecallAttempt(
    isCorrect: boolean,
    state: RecallAttemptState,
    maxAttemptsBeforeReveal: number
): RecallAttemptDecision {
    if (state.awaitingFinalRecall) {
        return { action: 'record-final-recall', correct: isCorrect }
    }

    if (isCorrect) {
        return { action: 'finalize-correct' }
    }

    if (state.attemptsUsed < maxAttemptsBeforeReveal) {
        return { action: 'retry' }
    }

    return { action: 'finalize-wrong-then-reveal' }
}
