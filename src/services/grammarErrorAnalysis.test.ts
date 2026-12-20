import { describe, expect, it } from 'vitest'

import { classifyGrammarErrors, recurringGrammarErrors } from './grammarErrorAnalysis'

describe('grammar error analysis', () => {
    it('does not classify a successful answer as an error', () => {
        expect(classifyGrammarErrors({ correct: true })).toEqual([])
    })

    it('returns an explainable recurring recommendation', () => {
        const result = recurringGrammarErrors([
            { topicId: 'present-simple', exerciseId: 'a', tags: ['agreement'], at: 1 },
            { topicId: 'present-simple', exerciseId: 'b', tags: ['agreement'], at: 2 },
            { topicId: 'past-simple', exerciseId: 'c', tags: ['tense'], at: 3 },
        ])

        expect(result[0]).toMatchObject({ tag: 'agreement', count: 2, topicIds: ['present-simple'] })
        expect(result[0].reason).toContain('subject')
    })
})
