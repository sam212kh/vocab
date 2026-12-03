import { describe, expect, it } from 'vitest'

import { coreVocabulary, lemmaCandidates, resolveVocabularyWord } from './vocabularyResolver'
import type { Word } from '../types/vocabulary'

const word = (value: string, meaning: string, pos = 'noun'): Word => ({
    courseId: 'test', lessonId: 'test', word: value, meaning, level: 'B2', pos,
    synonyms: [], examples: [], miniContext: '',
})

describe('central vocabulary resolver', () => {
    it('resolves proved to prove and selects the contextual sense', () => {
        const result = resolveVocabularyWord('proved', coreVocabulary(), 'Patience proved essential during negotiations.')
        expect(result?.lemma).toBe('prove')
        expect(result?.match).toBe('core')
        expect(result?.contextualMeaning).toBe('معلوم شد / ثابت شد')
    })

    it('resolves regular inflections only when a dictionary record exists', () => {
        const result = resolveVocabularyWord('negotiations', [word('negotiation', 'مذاکره')])
        expect(result?.lemma).toBe('negotiation')
        expect(resolveVocabularyWord('unknowns', [word('known', 'شناخته‌شده')])).toBeNull()
    })

    it('supports irregular, participle and function-word lookup', () => {
        expect(lemmaCandidates('waiting')).toContain('wait')
        expect(lemmaCandidates('customers')).toContain('customer')
        expect(resolveVocabularyWord('while', [])?.word.pos).toBe('conjunction')
    })
})
