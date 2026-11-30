import { describe, expect, it } from 'vitest'

import { pickTechnique } from './memoryTechniques'

describe('pickTechnique', () => {
    it('quick sessions always use the simplest technique, with no rotation', () => {
        expect(pickTechnique(0, null, 'quick')).toBe('active-recall')
        expect(pickTechnique(5, null, 'quick')).toBe('active-recall')
    })

    it('standard sessions rotate through a 3-technique cycle by occurrence index', () => {
        expect(pickTechnique(0, null, 'standard')).toBe('active-recall')
        expect(pickTechnique(1, null, 'standard')).toBe('reverse-recall')
        expect(pickTechnique(2, null, 'standard')).toBe('context-recall')
        expect(pickTechnique(3, null, 'standard')).toBe('active-recall')
    })

    it('intensive sessions rotate through all 5 techniques, including audio and sentence production', () => {
        const seen = new Set(Array.from({ length: 5 }, (_, i) => pickTechnique(i, null, 'intensive')))

        expect(seen).toEqual(new Set(['active-recall', 'reverse-recall', 'audio-recall', 'context-recall', 'sentence-production']))
    })

    it('a word just marked "forgot" gets active-recall next, regardless of rotation or mode', () => {
        expect(pickTechnique(2, 'forgot', 'intensive')).toBe('active-recall')
    })

    it('a pronunciation gap routes to audio-recall next time', () => {
        expect(pickTechnique(1, 'knew-meaning-not-pronunciation', 'standard')).toBe('audio-recall')
    })

    it('a sentence-production gap routes to sentence-production next time', () => {
        expect(pickTechnique(1, 'knew-but-no-sentence', 'standard')).toBe('sentence-production')
    })

    it('an "easy" assessment does not override the rotation', () => {
        expect(pickTechnique(1, 'easy', 'standard')).toBe('reverse-recall')
    })
})
