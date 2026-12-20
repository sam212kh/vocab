import { describe, expect, it } from 'vitest'

import {
    completeDaily,
    currentStreak,
    dayKey,
    emptyDailyState,
    evaluatorFor,
    poolProgress,
    previousDay,
    selectDaily,
} from './labDaily'

import type { LabDailyManifestEntry } from '../types/engineeringLab'

const entry = (id: string, status: 'live' | 'planned' = 'live'): LabDailyManifestEntry =>
    ({ id, kind: 'explain-concept', title: id, titlePersian: id, estimatedMinutes: 6, status, file: `${id}.json` })

const pool = ['a', 'b', 'c', 'd'].map(id => entry(id))

describe('dayKey / previousDay', () => {
    it('uses the local calendar day, not UTC', () => {
        /* 23:30 local on the 5th is still the 5th, whatever UTC says. */
        expect(dayKey(new Date(2026, 2, 5, 23, 30))).toBe('2026-03-05')
        expect(dayKey(new Date(2026, 2, 5, 0, 15))).toBe('2026-03-05')
    })

    it('steps back across month and year boundaries', () => {
        expect(previousDay('2026-03-01')).toBe('2026-02-28')
        expect(previousDay('2026-01-01')).toBe('2025-12-31')
    })
})

describe('selectDaily', () => {
    it('returns null when nothing is live', () => {
        expect(selectDaily([entry('x', 'planned')], emptyDailyState(), '2026-03-05')).toBeNull()
    })

    it('ignores planned items and items with no file', () => {
        const mixed = [entry('p', 'planned'), { ...entry('nofile'), file: undefined }, entry('real')]

        expect(selectDaily(mixed, emptyDailyState(), '2026-03-05')?.item.id).toBe('real')
    })

    it('gives the same item for the same day', () => {
        const first = selectDaily(pool, emptyDailyState(), '2026-03-05')!
        const second = selectDaily(pool, emptyDailyState(), '2026-03-05')!

        expect(first.item.id).toBe(second.item.id)
    })

    it('keeps today\'s item once chosen, even after a failed attempt', () => {
        const chosen = selectDaily(pool, emptyDailyState(), '2026-03-05')!
        /* Re-selecting with the stored state must not reroll into a different task. */
        const again = selectDaily(pool, chosen.state, '2026-03-05')!

        expect(again.item.id).toBe(chosen.item.id)
        expect(again.state.seen).toEqual(chosen.state.seen)
    })

    it('never repeats an item until the pool is exhausted', () => {
        let state = emptyDailyState()
        const served: string[] = []

        for (let day = 1; day <= 4; day++) {
            const selection = selectDaily(pool, state, `2026-03-0${day}`)!

            served.push(selection.item.id)
            state = selection.state
        }

        expect(new Set(served).size).toBe(4)
    })

    it('starts a fresh cycle once every item has been served', () => {
        let state = emptyDailyState()

        for (let day = 1; day <= 4; day++) state = selectDaily(pool, state, `2026-03-0${day}`)!.state

        const fifth = selectDaily(pool, state, '2026-03-05')!

        expect(fifth.item.id).toBeTruthy()
        /* The cycle restarts rather than freezing on the last item or returning null. */
        expect(fifth.state.seen).toEqual([fifth.item.id])
    })

    it('reports an already-finished day as done', () => {
        const chosen = selectDaily(pool, emptyDailyState(), '2026-03-05')!
        const finished = completeDaily(chosen.state, '2026-03-05')

        expect(selectDaily(pool, finished, '2026-03-05')!.done).toBe(true)
    })

    it('a new day clears the completed flag', () => {
        const chosen = selectDaily(pool, emptyDailyState(), '2026-03-05')!
        const finished = completeDaily(chosen.state, '2026-03-05')
        const tomorrow = selectDaily(pool, finished, '2026-03-06')!

        expect(tomorrow.done).toBe(false)
        expect(tomorrow.state.completedDay).toBeNull()
    })
})

describe('streaks', () => {
    it('counts the first completion as one', () => {
        expect(completeDaily(emptyDailyState(), '2026-03-05').streak).toBe(1)
    })

    it('extends only on consecutive days', () => {
        let state = completeDaily(emptyDailyState(), '2026-03-05')

        state = completeDaily(state, '2026-03-06')

        expect(state.streak).toBe(2)
    })

    it('resets after a missed day rather than carrying over', () => {
        let state = completeDaily(emptyDailyState(), '2026-03-05')

        state = completeDaily(state, '2026-03-08')

        expect(state.streak).toBe(1)
    })

    it('does not count the same day twice', () => {
        const once = completeDaily(emptyDailyState(), '2026-03-05')
        const twice = completeDaily(once, '2026-03-05')

        expect(twice.streak).toBe(1)
        expect(twice).toBe(once)
    })

    it('shows zero once the streak is stale, without erasing the record', () => {
        const state = completeDaily(emptyDailyState(), '2026-03-05')

        expect(currentStreak(state, '2026-03-05')).toBe(1)
        expect(currentStreak(state, '2026-03-06')).toBe(1)
        /* Two days later the streak is broken, so showing it would be a lie. */
        expect(currentStreak(state, '2026-03-07')).toBe(0)
        expect(state.streak).toBe(1)
    })

    it('is zero before anything is completed', () => {
        expect(currentStreak(emptyDailyState(), '2026-03-05')).toBe(0)
    })
})

describe('poolProgress', () => {
    it('counts only items still in the live pool', () => {
        const state = { ...emptyDailyState(), seen: ['a', 'b', 'deleted-item'] }

        expect(poolProgress(pool, state)).toEqual({ seen: 2, total: 4 })
    })
})

describe('evaluatorFor', () => {
    it('routes prompt work to the prompt evaluator and everything else to the answer evaluator', () => {
        expect(evaluatorFor({ kind: 'improve-prompt' })).toBe('prompt')
        expect(evaluatorFor({ kind: 'review-snippet' })).toBe('answer')
        expect(evaluatorFor({ kind: 'slack-message' })).toBe('answer')
    })
})
