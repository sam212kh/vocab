import { ref } from 'vue'
import { defineStore } from 'pinia'

import {
    calculateNextReview,
    createFreshFsrsState,
    normalizeStoredFsrsState,
    previewFsrsReview,
} from '../services/spacedRepetition'

import {
    createVersionedRepository,
} from '../persistence/versionedStorage'

import { useToastStore } from './toast'
import { useLearningEvidenceStore } from './learningEvidence'
import { lexKey } from '../services/evidenceBridge'
import type { EvidenceMode } from '../types/evidence'
import type { SkillName } from '../types/skillProfile'

import type {
    Example,
    VocabularyRecovery,
    VocabularyRecoveryStatus,
    WordProgress,
    WordStatus,
} from '../types/vocabulary'

const STORAGE_KEY =
    'english-upgrade-word-progress'

/** v3 adds `fsrs` (FSRS migration "expand" stage, see spacedRepetition.ts). */
const STORAGE_VERSION = 3

const VALID_STATUSES: WordStatus[] = [
    'new',
    'learning',
    'reviewing',
    'mastered',
]

const repository = createVersionedRepository<WordProgress[]>({
    key: STORAGE_KEY,
    version: STORAGE_VERSION,
    defaultValue: () => [],
    migrate: migrateStoredProgress,
})

/**
 * Optional description of HOW an SRS answer was produced. When supplied, the
 * attempt is also written to the learning-evidence ledger. Without it nothing is
 * recorded there (speech read-aloud and self-rated buttons are not evidence).
 * `independent: false` also caps the SM-2 quality at a bare pass in recordCorrect,
 * so a hint-assisted answer never schedules like a confident one.
 */
export interface SrsEvidence {
    mode: Exclude<EvidenceMode, 'view'>
    /** false when a hint / shown answer helped (default true). */
    independent?: boolean
    ctx?: string
    skill?: SkillName
}

function writeEvidence(word: string, courseId: string, correct: boolean, evidence?: SrsEvidence) {
    if (!evidence) return

    useLearningEvidenceStore().record({
        key: lexKey(word),
        kind: courseId === 'real-life' ? 'expression' : 'word',
        mode: evidence.mode,
        ok: correct,
        independent: evidence.independent ?? true,
        verified: true,
        ctx: evidence.ctx,
        skill: evidence.skill ?? 'vocabulary',
    })
}

export const useWordProgressStore =
    defineStore(
        'wordProgress',
        () => {
            const { value: initialProgress, migratedFromLegacy } =
                repository.load()

            const progress =
                ref<WordProgress[]>(initialProgress)

            if (migratedFromLegacy && initialProgress.length) {
                useToastStore().push(
                    'Existing word progress was migrated to the new storage format.',
                    'info'
                )
            }

            function normalizeWord(
                word: string
            ): string {
                return word
                    .trim()
                    .toLowerCase()
            }

            function getProgress(
                word: string,
                courseId = '',
                lessonId = ''
            ): WordProgress {
                const normalized =
                    normalizeWord(word)

                let existing =
                    progress.value.find(
                        item =>
                            normalizeWord(
                                item.wordId
                            ) === normalized
                    )

                if (existing) {
                    /*
                     * Old records may not have
                     * source information.
                     *
                     * Fill it only when we now
                     * know the source.
                     */
                    let changed = false

                    if (
                        !existing.courseId &&
                        courseId
                    ) {
                        existing.courseId =
                            courseId

                        changed = true
                    }

                    if (
                        !existing.lessonId &&
                        lessonId
                    ) {
                        existing.lessonId =
                            lessonId

                        changed = true
                    }

                    if (changed) {
                        save()
                    }

                    return existing
                }

                const newProgress:
                    WordProgress = {
                    wordId: normalized,

                    courseId,

                    lessonId,

                    status: 'new',

                    level: 0,

                    pos: '',

                    correctAnswers: 0,

                    wrongAnswers: 0,

                    streak: 0,

                    lastReviewedAt: null,

                    nextReviewAt: null,

                    practicePriority: 0,

                    easeFactor: 2.5,

                    intervalDays: 0,

                    fsrs: createFreshFsrsState(),
                }

                progress.value.push(
                    newProgress
                )

                save()

                return newProgress
            }

            function recordCorrect(
                word: string,
                courseId = '',
                lessonId = '',
                evidence?: SrsEvidence
            ) {
                const item =
                    getProgress(
                        word,
                        courseId,
                        lessonId
                    )

                /*
                 * Derive SM-2 quality from the streak
                 * BEFORE it is incremented below, so a
                 * fresh/just-recovered word is graded
                 * as a bare pass rather than a confident
                 * repeat.
                 */
                const schedule =
                    calculateNextReview(
                        item,
                        true,
                        { assisted: evidence?.independent === false }
                    )

                const fsrsPreview = previewFsrsReview(
                    item.fsrs ?? createFreshFsrsState(),
                    true,
                    { assisted: evidence?.independent === false }
                )

                item.correctAnswers++

                item.streak++

                item.lastReviewedAt =
                    Date.now()

                item.level =
                    Math.min(
                        item.level + 1,
                        5
                    )

                if (
                    item.streak >= 5
                ) {
                    item.status =
                        'mastered'
                } else if (
                    item.streak >= 2
                ) {
                    item.status =
                        'reviewing'
                } else {
                    item.status =
                        'learning'
                }

                item.practicePriority =
                    Math.max(
                        0,
                        item.practicePriority -
                        1
                    )

                item.easeFactor =
                    schedule.easeFactor

                item.intervalDays =
                    schedule.intervalDays

                item.nextReviewAt =
                    schedule.nextReviewAt

                item.fsrs =
                    fsrsPreview.state

                writeEvidence(word, item.courseId || courseId, true, evidence)

                save()
            }

            function recordWrong(
                word: string,
                courseId = '',
                lessonId = '',
                evidence?: SrsEvidence
            ) {
                const item =
                    getProgress(
                        word,
                        courseId,
                        lessonId
                    )

                const schedule =
                    calculateNextReview(
                        item,
                        false
                    )

                const fsrsPreview = previewFsrsReview(
                    item.fsrs ?? createFreshFsrsState(),
                    false
                )

                item.wrongAnswers++

                item.streak = 0

                item.status =
                    'learning'

                item.practicePriority++

                item.lastReviewedAt =
                    Date.now()

                item.easeFactor =
                    schedule.easeFactor

                item.intervalDays =
                    schedule.intervalDays

                item.nextReviewAt =
                    schedule.nextReviewAt

                item.fsrs =
                    fsrsPreview.state

                writeEvidence(word, item.courseId || courseId, false, evidence)

                save()
            }

            function recordRecoveryFailure(input: {
                word: string
                lemma?: string
                meaning?: string
                pos?: string
                examples?: Example[]
                courseId?: string
                lessonId?: string
                sourceRoute?: string
                sourceSessionId?: string
                context?: string
                assisted?: boolean
            }): VocabularyRecovery {
                const progressItem = getProgress(input.lemma || input.word, input.courseId, input.lessonId)
                const now = Date.now()
                const existing = progressItem.recovery
                const context = input.context?.trim()
                const next: VocabularyRecovery = existing ?? {
                    surfaceForm: input.word.trim(),
                    lemma: (input.lemma || input.word).trim().toLowerCase(),
                    meaning: input.meaning?.trim() ?? '',
                    pos: input.pos?.trim() ?? '',
                    examples: input.examples ?? [],
                    sourceRoute: input.sourceRoute ?? '/session',
                    sourceSessionId: input.sourceSessionId ?? '',
                    sourceContexts: [],
                    firstIncorrectAt: now,
                    lastIncorrectAt: now,
                    incorrectAttemptCount: 0,
                    status: 'needs_review',
                    lastIndependentRetrievalAt: null,
                    nextReviewAt: null,
                    assistedAttemptCount: 0,
                }

                next.surfaceForm = input.word.trim() || next.surfaceForm
                next.lemma = (input.lemma || next.lemma || input.word).trim().toLowerCase()
                if (input.meaning?.trim()) next.meaning = input.meaning.trim()
                if (input.pos?.trim()) next.pos = input.pos.trim()
                if (input.examples?.length) next.examples = input.examples
                if (input.sourceRoute) next.sourceRoute = input.sourceRoute
                if (input.sourceSessionId) next.sourceSessionId = input.sourceSessionId
                if (context && !next.sourceContexts.includes(context)) next.sourceContexts.push(context)
                next.lastIncorrectAt = now
                next.incorrectAttemptCount += 1
                next.status = 'needs_review'
                next.nextReviewAt = null
                if (input.assisted) next.assistedAttemptCount += 1
                progressItem.recovery = next
                save()
                return next
            }

            function recordRecoveryAttempt(
                word: string,
                independent: boolean,
                correct: boolean,
            ): VocabularyRecovery | null {
                const item = progress.value.find(progressItem => normalizeWord(progressItem.wordId) === normalizeWord(word) || normalizeWord(progressItem.recovery?.surfaceForm ?? '') === normalizeWord(word))
                const recovery = item?.recovery
                if (!recovery) return null

                if (!independent) {
                    recovery.assistedAttemptCount += 1
                    recovery.status = 'in_progress'
                    save()
                    return recovery
                }

                if (correct) {
                    recovery.status = 'recovered'
                    recovery.lastIndependentRetrievalAt = Date.now()
                    recovery.nextReviewAt = item?.nextReviewAt ?? null
                } else {
                    recovery.status = 'needs_review'
                    recovery.lastIncorrectAt = Date.now()
                    recovery.incorrectAttemptCount += 1
                    recovery.nextReviewAt = null
                }
                save()
                return recovery
            }

            function getActiveRecovery(): VocabularyRecovery[] {
                const now = Date.now()
                return progress.value
                    .map(item => item.recovery)
                    .filter((item): item is VocabularyRecovery => {
                        if (!item || item.status === 'recovered') return false
                        return item.status !== 'scheduled_review' || item.nextReviewAt === null || item.nextReviewAt <= now
                    })
                    .sort((a, b) => {
                        if (b.incorrectAttemptCount !== a.incorrectAttemptCount) return b.incorrectAttemptCount - a.incorrectAttemptCount
                        return b.lastIncorrectAt - a.lastIncorrectAt
                    })
            }

            function isDue(
                word: string
            ): boolean {
                const item =
                    getProgress(word)

                if (
                    item.nextReviewAt ===
                    null
                ) {
                    return true
                }

                return (
                    item.nextReviewAt <=
                    Date.now()
                )
            }

            function getDueWords():
                WordProgress[] {
                const now =
                    Date.now()

                return progress.value
                    .filter(item => {
                        return (
                            item.nextReviewAt ===
                            null ||
                            item.nextReviewAt <=
                            now
                        )
                    })
                    .sort(
                        (
                            a,
                            b
                        ) => {
                            /*
                             * Higher priority first.
                             */
                            if (
                                a.practicePriority !==
                                b.practicePriority
                            ) {
                                return (
                                    b.practicePriority -
                                    a.practicePriority
                                )
                            }

                            /*
                             * Older reviews first.
                             */
                            return (
                                (a.nextReviewAt ??
                                    0) -
                                (b.nextReviewAt ??
                                    0)
                            )
                        }
                    )
            }

            function resetWord(
                word: string
            ) {
                const normalized =
                    normalizeWord(word)

                progress.value =
                    progress.value.filter(
                        item =>
                            normalizeWord(
                                item.wordId
                            ) !== normalized
                    )

                save()
            }

            function clear() {
                progress.value = []

                save()
            }

            function save() {
                repository.save(progress.value)
            }

            return {
                progress,

                getProgress,

                recordCorrect,

                recordWrong,

                recordRecoveryFailure,
                recordRecoveryAttempt,
                getActiveRecovery,

                isDue,

                getDueWords,

                resetWord,

                clear,
            }
        }
    )

function migrateStoredProgress(
    raw: unknown,
    _storedVersion: number | null
): WordProgress[] {
    if (!Array.isArray(raw)) {
        return []
    }

    const normalized: WordProgress[] = []

    const seen = new Set<string>()

    for (const item of raw) {
        const result = normalizeStoredProgress(item)

        if (!result) {
            continue
        }

        /*
         * Prevent duplicate Progress
         * records for the same word.
         */
        if (seen.has(result.wordId)) {
            continue
        }

        seen.add(result.wordId)

        normalized.push(result)
    }

    return normalized
}

function normalizeStoredProgress(
    item: unknown
): WordProgress | null {
    if (
        !item ||
        typeof item !== 'object'
    ) {
        return null
    }

    const value =
        item as Partial<WordProgress>

    if (
        typeof value.wordId !==
        'string'
    ) {
        return null
    }

    const wordId =
        value.wordId
            .trim()
            .toLowerCase()

    if (!wordId) {
        return null
    }

    const status =
        VALID_STATUSES.includes(
            value.status as WordStatus
        )
            ? (value.status as WordStatus)
            : 'new'

    return {
        wordId,

        courseId:
            typeof value.courseId ===
            'string'
                ? value.courseId
                : '',

        lessonId:
            typeof value.lessonId ===
            'string'
                ? value.lessonId
                : '',

        status,

        level:
            typeof value.level ===
            'number' &&
            Number.isFinite(
                value.level
            )
                ? Math.max(
                    0,
                    Math.min(
                        5,
                        Math.floor(
                            value.level
                        )
                    )
                )
                : 0,

        pos:
            typeof value.pos ===
            'string'
                ? value.pos
                : '',

        correctAnswers:
            typeof value.correctAnswers ===
            'number' &&
            Number.isFinite(
                value.correctAnswers
            )
                ? Math.max(
                    0,
                    Math.floor(
                        value.correctAnswers
                    )
                )
                : 0,

        wrongAnswers:
            typeof value.wrongAnswers ===
            'number' &&
            Number.isFinite(
                value.wrongAnswers
            )
                ? Math.max(
                    0,
                    Math.floor(
                        value.wrongAnswers
                    )
                )
                : 0,

        streak:
            typeof value.streak ===
            'number' &&
            Number.isFinite(
                value.streak
            )
                ? Math.max(
                    0,
                    Math.floor(
                        value.streak
                    )
                )
                : 0,

        lastReviewedAt:
            typeof value.lastReviewedAt ===
            'number' &&
            Number.isFinite(
                value.lastReviewedAt
            )
                ? value.lastReviewedAt
                : null,

        nextReviewAt:
            typeof value.nextReviewAt ===
            'number' &&
            Number.isFinite(
                value.nextReviewAt
            )
                ? value.nextReviewAt
                : null,

        practicePriority:
            typeof value.practicePriority ===
            'number' &&
            Number.isFinite(
                value.practicePriority
            )
                ? Math.max(
                    0,
                    Math.floor(
                        value.practicePriority
                    )
                )
                : 0,

        easeFactor:
            typeof value.easeFactor ===
            'number' &&
            Number.isFinite(
                value.easeFactor
            )
                ? Math.max(1.3, value.easeFactor)
                : 2.5,

        intervalDays:
            typeof value.intervalDays ===
            'number' &&
            Number.isFinite(
                value.intervalDays
            )
                ? Math.max(0, value.intervalDays)
                : 0,

        fsrs: normalizeStoredFsrsState(value.fsrs),

        ...(normalizeRecovery(value.recovery)),
    }
}

function normalizeRecovery(value: unknown): { recovery?: VocabularyRecovery } {
    if (!value || typeof value !== 'object') return {}
    const item = value as Partial<VocabularyRecovery>
    const statuses: VocabularyRecoveryStatus[] = ['needs_review', 'in_progress', 'recovered', 'scheduled_review']
    const status = statuses.includes(item.status as VocabularyRecoveryStatus) ? item.status as VocabularyRecoveryStatus : 'needs_review'
    const surfaceForm = typeof item.surfaceForm === 'string' ? item.surfaceForm.trim() : ''
    const lemma = typeof item.lemma === 'string' ? item.lemma.trim().toLowerCase() : ''
    if (!surfaceForm || !lemma) return {}
    return {
        recovery: {
            surfaceForm,
            lemma,
            meaning: typeof item.meaning === 'string' ? item.meaning : '',
            pos: typeof item.pos === 'string' ? item.pos : '',
            examples: Array.isArray(item.examples) ? item.examples.filter((example): example is Example => !!example && typeof example === 'object' && typeof example.english === 'string' && typeof example.persian === 'string') : [],
            sourceRoute: typeof item.sourceRoute === 'string' ? item.sourceRoute : '/session',
            sourceSessionId: typeof item.sourceSessionId === 'string' ? item.sourceSessionId : '',
            sourceContexts: Array.isArray(item.sourceContexts) ? item.sourceContexts.filter((context): context is string => typeof context === 'string') : [],
            firstIncorrectAt: Number(item.firstIncorrectAt) || Date.now(),
            lastIncorrectAt: Number(item.lastIncorrectAt) || Date.now(),
            incorrectAttemptCount: Math.max(0, Number(item.incorrectAttemptCount) || 0),
            status,
            lastIndependentRetrievalAt: typeof item.lastIndependentRetrievalAt === 'number' ? item.lastIndependentRetrievalAt : null,
            nextReviewAt: typeof item.nextReviewAt === 'number' ? item.nextReviewAt : null,
            assistedAttemptCount: Math.max(0, Number(item.assistedAttemptCount) || 0),
        },
    }
}
