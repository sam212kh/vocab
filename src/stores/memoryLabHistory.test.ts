import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useMemoryLabHistoryStore } from './memoryLabHistory'

beforeEach(() => {
    setActivePinia(createPinia())
})

describe('memoryLabHistory store', () => {
    it('a never-assessed word reports null, not a guessed default', () => {
        const store = useMemoryLabHistoryStore()

        expect(store.lastAssessmentFor('ephemeral')).toBeNull()
    })

    it('reports the MOST RECENT assessment for a word when several exist', () => {
        const store = useMemoryLabHistoryStore()

        store.recordAssessment('ephemeral', 'difficult')
        store.recordAssessment('ephemeral', 'easy')

        expect(store.lastAssessmentFor('ephemeral')).toBe('easy')
    })

    it('normalizes case/whitespace so the same word is tracked consistently', () => {
        const store = useMemoryLabHistoryStore()

        store.recordAssessment('  Ephemeral ', 'forgot')

        expect(store.lastAssessmentFor('ephemeral')).toBe('forgot')
    })

    it('persists across store instances', () => {
        const first = useMemoryLabHistoryStore()
        first.recordAssessment('persist', 'easy')

        setActivePinia(createPinia())
        const second = useMemoryLabHistoryStore()

        expect(second.lastAssessmentFor('persist')).toBe('easy')
    })

    it('records sound-lab experiments as free-form observation, with no derived verdict', () => {
        const store = useMemoryLabHistoryStore()

        store.recordExperiment({ frequencyHz: 432, durationSeconds: 300, feltFocused: true, wordsRememberedIndependently: 4, wouldUseAgain: true })

        expect(store.experiments).toHaveLength(1)
        expect(store.experiments[0].frequencyHz).toBe(432)
    })
})
