import { describe, expect, it } from 'vitest'

import { decideCorrectionFlow } from './correctionFlow'

describe('decideCorrectionFlow', () => {
    it('accepts a correct first answer with no correction demanded', () => {
        expect(decideCorrectionFlow(true, { stage: 'answering', correctionAttemptsUsed: 0 }))
            .toEqual({ action: 'accept' })
    })

    it('demands a correction on the first wrong answer', () => {
        expect(decideCorrectionFlow(false, { stage: 'answering', correctionAttemptsUsed: 0 }))
            .toEqual({ action: 'require-correction' })
    })

    it('accepts a correct retype and clears the correction stage', () => {
        expect(decideCorrectionFlow(true, { stage: 'correcting', correctionAttemptsUsed: 1 }))
            .toEqual({ action: 'accept' })
    })

    it('uncapped: a wrong retype always asks for another retype, no matter how many tries', () => {
        expect(decideCorrectionFlow(false, { stage: 'correcting', correctionAttemptsUsed: 50 }))
            .toEqual({ action: 'retry-correction' })
    })

    it('capped: a wrong retype under the cap asks for another retype', () => {
        expect(decideCorrectionFlow(false, { stage: 'correcting', correctionAttemptsUsed: 1 }, { capped: 2 }))
            .toEqual({ action: 'retry-correction' })
    })

    it('capped: a wrong retype at the cap releases the gate instead of looping forever', () => {
        expect(decideCorrectionFlow(false, { stage: 'correcting', correctionAttemptsUsed: 2 }, { capped: 2 }))
            .toEqual({ action: 'release-after-cap' })
    })
})
