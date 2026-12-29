import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useGrammarProgressStore } from './grammarProgress'

beforeEach(() => {
    setActivePinia(createPinia())
})

describe('grammarProgress store', () => {
    it('creates a new topic record on first access', () => {
        const store = useGrammarProgressStore()

        const progress = store.getTopicProgress('present-simple')

        expect(progress.status).toBe('new')
        expect(progress.streak).toBe(0)
    })

    it('a passed session moves the topic to reviewing and schedules a future review', () => {
        const store = useGrammarProgressStore()

        store.recordSession('articles', true, 5, 1)

        const progress = store.getTopicProgress('articles')

        expect(progress.status).toBe('reviewing')
        expect(progress.streak).toBe(1)
        expect(progress.nextReviewAt).toBeGreaterThan(Date.now())
        expect(progress.intervalDays).toBe(1)
    })

    it('mastery requires 3 consecutive passed sessions, not one', () => {
        const store = useGrammarProgressStore()

        store.recordSession('past-simple', true, 5, 0)
        expect(store.getTopicProgress('past-simple').status).toBe('reviewing')

        store.recordSession('past-simple', true, 6, 0)
        expect(store.getTopicProgress('past-simple').status).toBe('reviewing')

        store.recordSession('past-simple', true, 6, 0)
        expect(store.getTopicProgress('past-simple').status).toBe('mastered')
    })

    it('a failed session resets the streak and drops back to learning', () => {
        const store = useGrammarProgressStore()

        store.recordSession('present-perfect', true, 5, 0)
        store.recordSession('present-perfect', false, 2, 4)

        const progress = store.getTopicProgress('present-perfect')

        expect(progress.status).toBe('learning')
        expect(progress.streak).toBe(0)
    })

    it('failed sessions come back soon (SM-2 wrong-answer requeue), passed ones later', () => {
        const store = useGrammarProgressStore()

        store.recordSession('fail-topic', false, 1, 5)
        store.recordSession('pass-topic', true, 5, 0)

        const failed = store.getTopicProgress('fail-topic')
        const passed = store.getTopicProgress('pass-topic')

        expect(failed.nextReviewAt!).toBeLessThan(passed.nextReviewAt!)
    })

    it('getDueTopics excludes untouched topics and future-scheduled ones', () => {
        const store = useGrammarProgressStore()

        store.recordSession('due-topic', true, 5, 0)
        store.getTopicProgress('due-topic').nextReviewAt = Date.now() - 1000

        store.recordSession('future-topic', true, 5, 0)

        const due = store.getDueTopics().map(item => item.topicId)

        expect(due).toContain('due-topic')
        expect(due).not.toContain('future-topic')
    })

    it('persists across store instances', () => {
        const first = useGrammarProgressStore()
        first.recordSession('articles', true, 4, 2)

        setActivePinia(createPinia())
        const second = useGrammarProgressStore()

        expect(second.getTopicProgress('articles').correctAnswers).toBe(4)
    })

    it('backfills a fresh fsrs state for legacy records that predate it (FSRS migration expand stage)', () => {
        localStorage.setItem(
            'english-upgrade-grammar-progress',
            JSON.stringify([
                {
                    topicId: 'pre-fsrs-topic',
                    status: 'learning',
                    correctAnswers: 2,
                    wrongAnswers: 0,
                    streak: 1,
                    lastPracticedAt: 1000,
                    nextReviewAt: 2000,
                    easeFactor: 2.5,
                    intervalDays: 1,
                    // no `fsrs` field at all — this is the pre-migration shape
                },
            ])
        )

        const store = useGrammarProgressStore()
        const topic = store.getTopicProgress('pre-fsrs-topic')

        expect(topic.fsrs).toBeDefined()
        expect(topic.fsrs?.state).toBe(0)
        expect(topic.fsrs?.reps).toBe(0)
    })

    it('does not reset an already-migrated fsrs state on a later load (idempotent)', () => {
        localStorage.setItem(
            'english-upgrade-grammar-progress',
            JSON.stringify([
                {
                    topicId: 'already-migrated-topic',
                    status: 'reviewing',
                    correctAnswers: 5,
                    wrongAnswers: 0,
                    streak: 5,
                    lastPracticedAt: 1000,
                    nextReviewAt: 2000,
                    easeFactor: 2.6,
                    intervalDays: 12,
                    fsrs: {
                        due: 2000,
                        stability: 8.4,
                        difficulty: 3.2,
                        scheduledDays: 12,
                        learningSteps: 0,
                        reps: 5,
                        lapses: 0,
                        state: 2,
                        lastReview: 1000,
                    },
                },
            ])
        )

        const store = useGrammarProgressStore()
        const topic = store.getTopicProgress('already-migrated-topic')

        expect(topic.fsrs).toEqual({
            due: 2000,
            stability: 8.4,
            difficulty: 3.2,
            scheduledDays: 12,
            learningSteps: 0,
            reps: 5,
            lapses: 0,
            state: 2,
            lastReview: 1000,
        })
    })
})
