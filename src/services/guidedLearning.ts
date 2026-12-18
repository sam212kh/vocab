import { meaningRecallTarget } from './meaningRecall'
import { lexKey } from './evidenceBridge'
import { EVIDENCE_STAGES } from '../types/evidence'

import type { ItemSummary } from '../types/evidence'
import type { Word, WordProgress } from '../types/vocabulary'

export type GuidedStepId = 'learn' | 'practice' | 'meaning-recall'

export interface GuidedStep {
    id: GuidedStepId
    title: string
    objective: string
    required: boolean
    route: (courseId: string, lessonId: string) => string
}

export interface GuidedStepStatus extends GuidedStep {
    eligible: boolean
    completed: boolean
}

export const GUIDED_STEPS: readonly GuidedStep[] = [
    { id: 'learn', title: 'Learn expressions', objective: 'See the expression, meaning, examples and pronunciation.', required: true, route: (courseId, lessonId) => `/courses/${courseId}/lessons/${lessonId}` },
    { id: 'practice', title: 'Recall expressions', objective: 'Retrieve the English expression from its Persian meaning.', required: true, route: (courseId, lessonId) => `/practice?courseId=${encodeURIComponent(courseId)}&lessonId=${encodeURIComponent(lessonId)}` },
    { id: 'meaning-recall', title: 'Recall meanings', objective: 'Recall every verified Persian meaning when a word has more than one.', required: true, route: (courseId, lessonId) => `/meaning-recall?courseId=${encodeURIComponent(courseId)}&lessonId=${encodeURIComponent(lessonId)}` },
]

function attempted(progress: WordProgress | undefined): boolean {
    return !!progress && (progress.status !== 'new' || progress.correctAnswers > 0 || progress.wrongAnswers > 0)
}

/**
 * True when the learner already has real evidence of this word from
 * ANYWHERE in the app (SRS review, another course, a journey, ...) —
 * at least 'recognized' on the evidence ladder, which requires several
 * independent correct answers (evidenceEngine.ts), not one lucky guess.
 * Lets a learner skip a lesson's Learn/Practice steps for words they've
 * already demonstrably learned elsewhere, instead of re-grinding them.
 */
function masteredElsewhere(summary: ItemSummary | null): boolean {
    return !!summary?.ladderStage && EVIDENCE_STAGES.indexOf(summary.ladderStage) >= EVIDENCE_STAGES.indexOf('recognized')
}

function hasContext(summary: ItemSummary | null, context: string): boolean {
    return !!summary?.history.some(entry => entry.ctx === context && entry.mode !== 'view')
}

export function eligibleForMeaningRecall(words: Word[]): Word[] {
    return words.filter(word => meaningRecallTarget(word).accepted.length > 1)
}

export function guidedStepStatuses(
    words: Word[],
    progress: WordProgress[],
    evidenceFor: (key: string) => ItemSummary | null,
): GuidedStepStatus[] {
    const progressByWord = new Map(progress.filter(item => item.wordId).map(item => [item.wordId.trim().toLowerCase(), item]))
    const eligible = eligibleForMeaningRecall(words)
    const allIntroduced = words.length > 0 && words.every(word => {
        const summary = evidenceFor(lexKey(word.word))
        return summary?.stages.exposed.satisfied === true || attempted(progressByWord.get(word.word.trim().toLowerCase())) || masteredElsewhere(summary)
    })
    const allPractised = words.length > 0 && words.every(word => {
        const summary = evidenceFor(lexKey(word.word))
        return attempted(progressByWord.get(word.word.trim().toLowerCase())) || masteredElsewhere(summary)
    })
    const allMeaningsRecalled = eligible.length > 0 && eligible.every(word => hasContext(evidenceFor(lexKey(word.word)), 'meaning-recall'))

    return GUIDED_STEPS.map(step => ({
        ...step,
        eligible: step.id !== 'meaning-recall' || eligible.length > 0,
        completed: step.id === 'learn' ? allIntroduced : step.id === 'practice' ? allPractised : eligible.length === 0 || allMeaningsRecalled,
    }))
}

export function nextGuidedStep(statuses: GuidedStepStatus[]): GuidedStepStatus | null {
    return statuses.find(step => step.eligible && !step.completed) ?? null
}

export function lessonComplete(statuses: GuidedStepStatus[]): boolean {
    return statuses.filter(step => step.required && step.eligible).every(step => step.completed)
}

/**
 * The next lesson in course order after `currentLessonId`, or `null` at the
 * course's last lesson (or if the current lesson isn't in `courseLessons` at
 * all) — `LessonView.vue`'s "Continue to the next lesson" CTA falls back to
 * "Learning complete" in that case rather than ever guessing a fallback
 * lesson. No hardcoded unit/lesson id anywhere in this lookup.
 */
export function findNextLesson<T extends { id: string }>(courseLessons: T[], currentLessonId: string): T | null {
    const index = courseLessons.findIndex(lesson => lesson.id === currentLessonId)
    if (index < 0) return null

    return courseLessons[index + 1] ?? null
}

