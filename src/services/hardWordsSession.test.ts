import { describe, expect, it } from 'vitest'

import { buildSessionPool, seededRng, shuffle, weightedSample } from './hardWordsSession'

import type { Word } from '../types/vocabulary'
import type { SessionPoolEntry } from './hardWordsSession'

function word(text: string): Word {
    return { courseId: 'c', lessonId: 'l', word: text, meaning: 'م', level: 'A1', pos: 'noun', synonyms: [], examples: [], miniContext: '' }
}

describe('shuffle', () => {
    it('contains exactly the same items, just reordered', () => {
        const input = ['a', 'b', 'c', 'd', 'e']
        const result = shuffle(input, seededRng(1))

        expect([...result].sort()).toEqual([...input].sort())
    })

    it('two different seeds produce different orders (not a no-op)', () => {
        const input = Array.from({ length: 10 }, (_, i) => i)

        expect(shuffle(input, seededRng(1))).not.toEqual(shuffle(input, seededRng(2)))
    })

    it('does not mutate the input array', () => {
        const input = [1, 2, 3]
        shuffle(input, seededRng(1))

        expect(input).toEqual([1, 2, 3])
    })
})

describe('weightedSample', () => {
    it('never returns more items than requested or than exist', () => {
        const items = [1, 2, 3]

        expect(weightedSample(items, () => 1, 10, seededRng(1))).toHaveLength(3)
        expect(weightedSample(items, () => 1, 2, seededRng(1))).toHaveLength(2)
    })

    it('never duplicates an item (sampling without replacement)', () => {
        const items = Array.from({ length: 20 }, (_, i) => i)
        const result = weightedSample(items, () => 1, 20, seededRng(7))

        expect(new Set(result).size).toBe(20)
    })

    it('a zero-weight item can still appear (every weight gets a tiny floor) but a much heavier item appears far more often across repeated draws', () => {
        const items = ['rare', 'common']
        let commonFirst = 0

        for (let seed = 0; seed < 200; seed++) {
            const [first] = weightedSample(items, item => (item === 'common' ? 100 : 0), 1, seededRng(seed))
            if (first === 'common') commonFirst++
        }

        expect(commonFirst).toBeGreaterThan(150)
    })
})

describe('buildSessionPool', () => {
    const entry = (text: string, priority: number, status: SessionPoolEntry['status']): SessionPoolEntry => ({ word: word(text), priority, status })

    it('uses every word, just reshuffled, when the collection already fits the session size', () => {
        const entries = [entry('a', 0, 'new'), entry('b', 0, 'new'), entry('c', 0, 'new')]
        const pool = buildSessionPool(entries, 5, seededRng(1))

        expect(pool.map(w => w.word).sort()).toEqual(['a', 'b', 'c'])
    })

    it('never produces duplicates within one session', () => {
        const entries = Array.from({ length: 30 }, (_, i) => entry(`w${i}`, i % 5, i % 2 === 0 ? 'new' : 'learning'))
        const pool = buildSessionPool(entries, 10, seededRng(3))

        expect(new Set(pool.map(w => w.word)).size).toBe(10)
        expect(pool).toHaveLength(10)
    })

    it('mixes statuses — a trimmed session is not entirely one status when multiple are available', () => {
        const entries = [
            ...Array.from({ length: 20 }, (_, i) => entry(`new-${i}`, 0, 'new')),
            ...Array.from({ length: 20 }, (_, i) => entry(`mastered-${i}`, 0, 'mastered')),
        ]
        const pool = buildSessionPool(entries, 10, seededRng(4))

        const hasNew = pool.some(w => w.word.startsWith('new-'))
        const hasMastered = pool.some(w => w.word.startsWith('mastered-'))

        expect(hasNew).toBe(true)
        expect(hasMastered).toBe(true)
    })

    it('a word with zero hard words returns an empty session, never an error', () => {
        expect(buildSessionPool([], 10, seededRng(1))).toEqual([])
    })

    it('with fewer than two hard words, the session is just that one word (or none) — handled gracefully, no crash', () => {
        expect(buildSessionPool([entry('solo', 0, 'new')], 10, seededRng(1))).toHaveLength(1)
    })

    it('different seeds on the same input produce different session orders across "sessions"', () => {
        const entries = Array.from({ length: 8 }, (_, i) => entry(`w${i}`, 0, 'new'))

        const first = buildSessionPool(entries, 8, seededRng(10)).map(w => w.word)
        const second = buildSessionPool(entries, 8, seededRng(11)).map(w => w.word)

        expect(first).not.toEqual(second)
    })
})
