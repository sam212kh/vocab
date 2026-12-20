import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useSpeakingProgressStore } from './speakingProgress'

beforeEach(() => {
    setActivePinia(createPinia())
})

describe('speakingProgress store', () => {
    it('tracks a high-water mark and completes once all steps are reached', () => {
        const store = useSpeakingProgressStore()

        store.recordProgress('introduce-yourself', 1, 3)
        store.recordProgress('introduce-yourself', 2, 3)

        expect(store.stepsDone('introduce-yourself')).toBe(2)
        expect(store.forTopic('introduce-yourself')?.completedAt).toBeNull()

        store.recordProgress('introduce-yourself', 3, 3)

        expect(store.forTopic('introduce-yourself')?.completedAt).not.toBeNull()
        expect(store.completedCount).toBe(1)
    })

    it('never regresses on retry (recording a lower step than already reached)', () => {
        const store = useSpeakingProgressStore()

        store.recordProgress('introduce-yourself', 3, 5)
        store.recordProgress('introduce-yourself', 1, 5)

        expect(store.stepsDone('introduce-yourself')).toBe(3)
    })

    it('touch creates an entry without marking progress', () => {
        const store = useSpeakingProgressStore()

        store.touch('small-talk')

        expect(store.stepsDone('small-talk')).toBe(0)
        expect(store.forTopic('small-talk')).toBeDefined()
    })

    it('persists across store instances', () => {
        const first = useSpeakingProgressStore()
        first.recordProgress('ordering-food', 2, 4)

        setActivePinia(createPinia())
        const second = useSpeakingProgressStore()

        expect(second.stepsDone('ordering-food')).toBe(2)
    })

    it('does not touch SRS storage', () => {
        const before = localStorage.getItem('english-upgrade-word-progress')

        const store = useSpeakingProgressStore()
        store.recordProgress('making-tea', 1, 2)

        expect(localStorage.getItem('english-upgrade-word-progress')).toBe(before)
    })

    it('migration drops malformed entries', () => {
        localStorage.setItem(
            'english-upgrade-speaking-progress',
            JSON.stringify({ __version: 1, data: [{ bad: 1 }, { topicId: 'ok', stepsCompleted: 2, lastVisitedAt: 0, completedAt: null }] })
        )

        const store = useSpeakingProgressStore()

        expect(store.progress).toHaveLength(1)
        expect(store.stepsDone('ok')).toBe(2)
    })
})
