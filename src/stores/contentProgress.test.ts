import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useContentProgressStore } from './contentProgress'

beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
})

describe('contentProgress store', () => {
    it('opening a passage never marks it completed', () => {
        const store = useContentProgressStore()

        store.markOpened('reading', 'passage-1')

        expect(store.statusFor('reading', 'passage-1')).toBe('opened')
        expect(store.completedIds('reading')).toEqual([])
    })

    it('advances opened -> attempted -> completed and stamps each transition once', () => {
        const store = useContentProgressStore()

        store.markOpened('reading', 'passage-1')
        store.markAttempted('reading', 'passage-1')
        store.markCompleted('reading', 'passage-1')

        const record = store.records['reading:passage-1']
        expect(record.status).toBe('completed')
        expect(record.openedAt).not.toBeNull()
        expect(record.attemptedAt).not.toBeNull()
        expect(record.completedAt).not.toBeNull()
        expect(store.completedIds('reading')).toEqual(['passage-1'])
    })

    it('never downgrades a completed record back to opened', () => {
        const store = useContentProgressStore()

        store.markCompleted('listening', 'activity-1')
        store.markOpened('listening', 'activity-1')

        expect(store.statusFor('listening', 'activity-1')).toBe('completed')
    })

    it('keeps reading and listening progress for the same content id separate', () => {
        const store = useContentProgressStore()

        store.markCompleted('reading', 'shared-id')

        expect(store.statusFor('reading', 'shared-id')).toBe('completed')
        expect(store.statusFor('listening', 'shared-id')).toBeNull()
    })

    it('persists across store instances via the same localStorage key', () => {
        useContentProgressStore().markCompleted('reading', 'passage-1')

        setActivePinia(createPinia())
        expect(useContentProgressStore().completedIds('reading')).toEqual(['passage-1'])
    })

    it('drops a corrupt or foreign record instead of crashing', () => {
        localStorage.setItem('english-upgrade-content-progress', JSON.stringify({
            __version: 1,
            data: {
                'reading:ok': { activityType: 'reading', contentId: 'ok', status: 'completed', openedAt: 1, attemptedAt: 2, completedAt: 3 },
                'reading:bad': { activityType: 'reading', contentId: 'bad', status: 'not-a-real-status', openedAt: 1 },
                garbage: 'not even an object',
            },
        }))

        const store = useContentProgressStore()

        expect(store.completedIds('reading')).toEqual(['ok'])
    })
})
