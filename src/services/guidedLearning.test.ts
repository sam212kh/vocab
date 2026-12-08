import { describe, expect, it } from 'vitest'

import { findNextLesson, guidedStepStatuses, eligibleForMeaningRecall, lessonComplete, nextGuidedStep } from './guidedLearning'
import { emptyHelpTally } from './evidenceEngine'

import type { ItemSummary } from '../types/evidence'
import type { Word, WordProgress } from '../types/vocabulary'

const word = (overrides: Partial<Word> = {}): Word => ({
    courseId: 'course', lessonId: 'lesson', word: 'approach', meaning: 'رویکرد', level: 'B1', pos: 'noun',
    synonyms: [{ word: 'method', meaning: 'روش' }], examples: [], miniContext: '', ...overrides,
})

const progress = (wordId: string): WordProgress => ({
    wordId, courseId: 'course', lessonId: 'lesson', status: 'learning', level: 1,
    pos: 'noun', correctAnswers: 1, wrongAnswers: 0, streak: 1, lastReviewedAt: Date.now(),
    nextReviewAt: null, practicePriority: 0, easeFactor: 2.5, intervalDays: 1,
})

const summary = (contexts: string[], ladderStage: ItemSummary['ladderStage'] = 'exposed'): ItemSummary => ({
    key: 'lex:approach', kind: 'word', ladderStage, stage: ladderStage,
    stages: { exposed: { satisfied: true, qualifyingSuccesses: 0, distinctDays: 1, distinctContexts: 1, missing: [] }, recognized: { satisfied: false, qualifyingSuccesses: 0, distinctDays: 0, distinctContexts: 0, missing: [] }, recalled: { satisfied: false, qualifyingSuccesses: 0, distinctDays: 0, distinctContexts: 0, missing: [] }, produced: { satisfied: false, qualifyingSuccesses: 0, distinctDays: 0, distinctContexts: 0, missing: [] }, applied: { satisfied: false, qualifyingSuccesses: 0, distinctDays: 0, distinctContexts: 0, missing: [] } },
    evidenceCount: contexts.length, lastObservedAt: Date.now(), firstSeenAt: Date.now(), independentSuccesses: 0,
    assistedSuccesses: 0, unverifiedSuccesses: 0, help: emptyHelpTally(), confidence: 0, strength: 'insufficient', conflicting: false,
    contradicted: false, recent: { attempts: 0, successes: 0 }, historical: { attempts: 0, successes: 0 }, longestRetainedDays: null,
    history: contexts.map(ctx => ({ t: Date.now(), mode: 'recall', ok: true, independent: true, verified: true, ctx })),
})

describe('guidedLearning', () => {
    it('only adds Meaning Recall when verified data contains multiple meanings', () => {
        expect(eligibleForMeaningRecall([word()])).toHaveLength(1)
        expect(eligibleForMeaningRecall([word({ synonyms: [] })])).toHaveLength(0)
    })

    it('keeps the lesson sequence ordered and distinguishes completion from exposure', () => {
        const words = [word()]
        const none = guidedStepStatuses(words, [], () => null)
        expect(nextGuidedStep(none)?.id).toBe('learn')
        expect(lessonComplete(none)).toBe(false)

        const learned = guidedStepStatuses(words, [], () => summary([]))
        expect(nextGuidedStep(learned)?.id).toBe('practice')

        const practiced = guidedStepStatuses(words, [progress('approach')], () => summary([]))
        expect(nextGuidedStep(practiced)?.id).toBe('meaning-recall')

        const recalled = guidedStepStatuses(words, [progress('approach')], () => summary(['meaning-recall']))
        expect(nextGuidedStep(recalled)).toBeNull()
        expect(lessonComplete(recalled)).toBe(true)
    })

    describe('findNextLesson — advancing to the next lesson in course order', () => {
        const lessons = [{ id: 'batch-01' }, { id: 'batch-02' }, { id: 'batch-03' }]

        it('finishing a middle lesson advances to the following one', () => {
            expect(findNextLesson(lessons, 'batch-01')?.id).toBe('batch-02')
            expect(findNextLesson(lessons, 'batch-02')?.id).toBe('batch-03')
        })

        it('finishing the last lesson in the course returns null — never a hardcoded fallback lesson', () => {
            expect(findNextLesson(lessons, 'batch-03')).toBeNull()
        })

        it('a single-lesson course has no next lesson', () => {
            expect(findNextLesson([{ id: 'only' }], 'only')).toBeNull()
        })

        it('a lesson id absent from the course (stale/bad route) returns null rather than guessing', () => {
            expect(findNextLesson(lessons, 'does-not-exist')).toBeNull()
        })

        it('an empty course returns null', () => {
            expect(findNextLesson([], 'batch-01')).toBeNull()
        })
    })

    describe('mastery already demonstrated elsewhere', () => {
        it('a word already at "recognized" or higher elsewhere skips Learn/Practice with zero in-lesson attempts', () => {
            const words = [word({ synonyms: [] })] // no meaning-recall step for this word

            const statuses = guidedStepStatuses(words, [], () => summary([], 'recognized'))

            expect(nextGuidedStep(statuses)).toBeNull()
            expect(lessonComplete(statuses)).toBe(true)
        })

        it('mere exposure elsewhere ("exposed" stage) does NOT skip Practice — a single lucky view is not mastery', () => {
            const words = [word({ synonyms: [] })]

            const statuses = guidedStepStatuses(words, [], () => summary([], 'exposed'))

            expect(nextGuidedStep(statuses)?.id).toBe('practice')
        })

        it('with zero evidence anywhere, the lesson still requires Learn then Practice as before', () => {
            const words = [word({ synonyms: [] })]

            const statuses = guidedStepStatuses(words, [], () => null)

            expect(nextGuidedStep(statuses)?.id).toBe('learn')
        })
    })
})

