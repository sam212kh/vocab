import { describe, expect, it } from 'vitest'

import { decideRecallAttempt } from './recallAttempt'

const state = (attemptsUsed: number, awaitingFinalRecall = false) => ({ attemptsUsed, awaitingFinalRecall })

describe('decideRecallAttempt — active recall correction', () => {
    it('a correct first attempt finalizes as independent correct', () => {
        expect(decideRecallAttempt(true, state(0), 2)).toEqual({ action: 'finalize-correct' })
    })

    it('a wrong attempt with retries remaining never reveals the answer', () => {
        expect(decideRecallAttempt(false, state(0), 2)).toEqual({ action: 'retry' })
        expect(decideRecallAttempt(false, state(1), 2)).toEqual({ action: 'retry' })
    })

    it('a correct retry (never having seen the answer) still finalizes as independent correct', () => {
        expect(decideRecallAttempt(true, state(1), 2)).toEqual({ action: 'finalize-correct' })
    })

    it('exhausting the attempt limit finalizes as wrong and triggers the forced reveal', () => {
        expect(decideRecallAttempt(false, state(2), 2)).toEqual({ action: 'finalize-wrong-then-reveal' })
    })

    it('a zero attempt limit reveals immediately on the first wrong answer', () => {
        expect(decideRecallAttempt(false, state(0), 0)).toEqual({ action: 'finalize-wrong-then-reveal' })
    })

    it('the post-reveal confirmation recall is recorded as its own outcome, correct or not', () => {
        expect(decideRecallAttempt(true, state(2, true), 2)).toEqual({ action: 'record-final-recall', correct: true })
        expect(decideRecallAttempt(false, state(2, true), 2)).toEqual({ action: 'record-final-recall', correct: false })
    })

    it('awaiting-final-recall takes priority even if the typed text happens to be wrong/right in either direction', () => {
        // Guards against ever re-entering "retry" or "finalize-correct" once the answer has been revealed.
        expect(decideRecallAttempt(true, state(5, true), 2).action).toBe('record-final-recall')
        expect(decideRecallAttempt(false, state(5, true), 2).action).toBe('record-final-recall')
    })
})
