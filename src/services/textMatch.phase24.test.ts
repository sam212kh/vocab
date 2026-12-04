import { describe, expect, it } from 'vitest'
import { meaningAnswerMatches, normalizeAnswer } from './textMatch'

describe('Phase 24 Persian answer normalization', () => {
    it('normalizes Arabic characters, punctuation, spacing, and ZWNJ', () => {
        expect(normalizeAnswer('  كِتاب‌ها،  ')).toBe('کتابها')
    })

    it('accepts an authored equivalent Persian meaning', () => {
        expect(meaningAnswerMatches(' ثابت‌کردن ', ['ثابت کردن'])).toBe(true)
        expect(meaningAnswerMatches('', ['ثابت کردن'])).toBe(false)
    })
})
