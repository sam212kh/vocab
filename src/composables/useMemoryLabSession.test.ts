import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useMemoryLabSession } from './useMemoryLabSession'
import { useWordProgressStore } from '../stores/wordProgress'
import { useMemoryLabHistoryStore } from '../stores/memoryLabHistory'

import type { Word } from '../types/vocabulary'

beforeEach(() => {
    setActivePinia(createPinia())
})

function word(overrides: Partial<Word> = {}): Word {
    return {
        courseId: 'c', lessonId: 'l', word: 'acquire', meaning: 'به دست آوردن؛ کسب کردن',
        level: 'B1', pos: 'verb', synonyms: [{ word: 'obtain', meaning: 'تحصیل کردن' }],
        examples: [{ english: 'She acquired a new skill.', persian: 'او مهارت جدیدی کسب کرد.' }],
        miniContext: '', ...overrides,
    }
}

describe('useMemoryLabSession', () => {
    it('builds a session containing exactly the requested count when enough hard words exist', () => {
        const words = Array.from({ length: 10 }, (_, i) => word({ word: `w${i}` }))
        const session = useMemoryLabSession(words)

        session.startSession('quick', 5)

        expect(session.sessionLength.value).toBe(5)
        expect(session.started.value).toBe(true)
        expect(session.sessionComplete.value).toBe(false)
    })

    it('with fewer hard words than the session size, uses every word exactly once — no crash, no duplicates', () => {
        const words = [word({ word: 'solo' })]
        const session = useMemoryLabSession(words)

        session.startSession('standard', 10)

        expect(session.sessionLength.value).toBe(1)
        expect(session.currentWord.value?.word).toBe('solo')
    })

    it('meaning recall always asks for one input, never a box per verified meaning, but still exposes every meaning as accepted', () => {
        const words = [word()]
        const session = useMemoryLabSession(words)
        session.startSession('quick', 1)

        expect(session.currentMeaningTarget.value.expectedCount).toBe(1)
        expect(session.currentMeaningTarget.value.accepted).toEqual(['به دست آوردن', 'کسب کردن', 'تحصیل کردن'])
        expect(session.currentMeanings.value.map(m => m.text)).toEqual(session.currentMeaningTarget.value.accepted)

        const result = session.submitMeaningRecall(['کسب کردن'])
        expect(result?.allCorrect).toBe(true)
    })

    it('a blank answer is marked wrong, never auto-correct', () => {
        const words = [word()]
        const session = useMemoryLabSession(words)
        session.startSession('quick', 1)

        const result = session.submitMeaningRecall([''])
        expect(result?.allCorrect).toBe(false)
    })

    it('meaning recall updates the real SRS record (reuses the existing store, not a parallel one)', () => {
        const words = [word()]
        const session = useMemoryLabSession(words)
        session.startSession('quick', 1)

        session.submitMeaningRecall(['به دست آوردن'])

        const progress = useWordProgressStore().progress.find(p => p.wordId === 'acquire')
        expect(progress?.correctAnswers).toBe(1)
    })

    it('sentence production is a deterministic contains-check, not an invented grade', () => {
        const words = [word()]
        const session = useMemoryLabSession(words)
        session.startSession('quick', 1)

        expect(session.submitSentenceProduction('I will acquire this skill soon.')).toBe(true)
        expect(session.submitSentenceProduction('This sentence has nothing relevant.')).toBe(false)
    })

    it('a "forgot" self-assessment in an intensive session brings the word back later, not immediately', () => {
        const words = Array.from({ length: 5 }, (_, i) => word({ word: `w${i}` }))
        const session = useMemoryLabSession(words)
        session.startSession('intensive', 5)

        const first = session.currentWord.value!.word
        session.recordSelfAssessment('forgot')
        session.nextWord()

        expect(session.currentWord.value?.word).not.toBe(first) // not immediately next
        expect(session.sessionLength.value).toBeGreaterThan(5) // but it WAS requeued
    })

    it('a "forgot" self-assessment in a quick session does NOT requeue (no delayed repetition outside intensive mode)', () => {
        const words = Array.from({ length: 5 }, (_, i) => word({ word: `w${i}` }))
        const session = useMemoryLabSession(words)
        session.startSession('quick', 5)

        session.recordSelfAssessment('forgot')

        expect(session.sessionLength.value).toBe(5)
    })

    it('self-assessment is recorded separately from exercise evidence — it never touches the SRS/evidence ledger itself', () => {
        const words = [word()]
        const session = useMemoryLabSession(words)
        session.startSession('quick', 1)

        session.recordSelfAssessment('easy')

        const progress = useWordProgressStore().progress.find(p => p.wordId === 'acquire')
        expect(progress).toBeUndefined() // no SRS attempt was recorded just from a self-assessment

        expect(useMemoryLabHistoryStore().lastAssessmentFor('acquire')).toBe('easy')
    })

    it('reports session completion once every word (including any requeued ones) has been advanced past', () => {
        const words = [word({ word: 'only' })]
        const session = useMemoryLabSession(words)
        session.startSession('quick', 1)

        expect(session.sessionComplete.value).toBe(false)
        session.nextWord()
        expect(session.sessionComplete.value).toBe(true)
        expect(session.currentWord.value).toBeNull()
    })
})
