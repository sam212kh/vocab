import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useWordProgressStore } from './wordProgress'

beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
})

describe('Phase 24 vocabulary recovery', () => {
    it('keeps one canonical recovery record and preserves wrong-attempt history', () => {
        const store = useWordProgressStore()
        store.recordRecoveryFailure({ word: 'proved', lemma: 'prove', meaning: 'ثابت کردن؛ معلوم شدن', sourceSessionId: 's1' })
        store.recordRecoveryFailure({ word: 'proved', lemma: 'prove', meaning: 'ثابت کردن؛ معلوم شدن', sourceSessionId: 's2' })

        expect(store.progress).toHaveLength(1)
        expect(store.getActiveRecovery()[0]?.incorrectAttemptCount).toBe(2)
        expect(store.getActiveRecovery()[0]?.sourceSessionId).toBe('s2')
    })

    it('does not recover an item from assisted playback, but independent retrieval does', () => {
        const store = useWordProgressStore()
        store.recordRecoveryFailure({ word: 'proved', lemma: 'prove', meaning: 'معلوم شدن' })
        store.recordRecoveryAttempt('proved', false, true)
        expect(store.getActiveRecovery()[0]?.status).toBe('in_progress')
        store.recordRecoveryAttempt('proved', true, true)
        expect(store.getActiveRecovery()).toHaveLength(0)
        expect(store.getProgress('prove').recovery?.status).toBe('recovered')
    })

    it('keeps an independently failed recovery item active', () => {
        const store = useWordProgressStore()
        store.recordRecoveryFailure({ word: 'negotiations', lemma: 'negotiation', meaning: 'مذاکرات' })
        store.recordRecoveryAttempt('negotiations', true, false)
        expect(store.getActiveRecovery()[0]?.incorrectAttemptCount).toBe(2)
        expect(store.getActiveRecovery()[0]?.status).toBe('needs_review')
    })
})
