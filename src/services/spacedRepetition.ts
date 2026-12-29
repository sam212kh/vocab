import { createEmptyCard } from 'ts-fsrs'

import type { WordProgress } from '../types/vocabulary'

/**
 * Serializable mirror of ts-fsrs's `Card` (which uses `Date` objects, unsafe
 * to JSON-stringify into localStorage directly). This is the FSRS migration's
 * "expand" stage: the field exists and is backfilled for every word/topic,
 * but nothing reads it yet — `calculateNextReview` above is still what
 * schedules reviews. See the migration plan for the later stages that will
 * compute it on every answer (shadow mode) and eventually schedule from it.
 */
export interface StoredFsrsState {
    due: number
    stability: number
    difficulty: number
    scheduledDays: number
    learningSteps: number
    reps: number
    lapses: number
    /** ts-fsrs `State` enum value: 0 New, 1 Learning, 2 Review, 3 Relearning. */
    state: number
    lastReview: number | null
}

/** Fresh-start seed: treated as if reviewed for the first time at `now`. */
export function createFreshFsrsState(now: number = Date.now()): StoredFsrsState {
    const card = createEmptyCard(new Date(now))

    return {
        due: card.due.getTime(),
        stability: card.stability,
        difficulty: card.difficulty,
        scheduledDays: card.scheduled_days,
        learningSteps: card.learning_steps,
        reps: card.reps,
        lapses: card.lapses,
        state: card.state,
        lastReview: card.last_review ? card.last_review.getTime() : null,
    }
}

const isFiniteNumber = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value)

/**
 * Defensive parse for a stored `fsrs` field: keeps it as-is when it already
 * has the right shape (so re-running migration on an already-migrated record
 * is a no-op, not a reset), otherwise backfills a fresh seed.
 */
export function normalizeStoredFsrsState(value: unknown): StoredFsrsState {
    if (!value || typeof value !== 'object') {
        return createFreshFsrsState()
    }

    const item = value as Partial<StoredFsrsState>

    if (
        isFiniteNumber(item.due) &&
        isFiniteNumber(item.stability) &&
        isFiniteNumber(item.difficulty) &&
        isFiniteNumber(item.scheduledDays) &&
        isFiniteNumber(item.learningSteps) &&
        isFiniteNumber(item.reps) &&
        isFiniteNumber(item.lapses) &&
        isFiniteNumber(item.state)
    ) {
        return {
            due: item.due,
            stability: item.stability,
            difficulty: item.difficulty,
            scheduledDays: item.scheduledDays,
            learningSteps: item.learningSteps,
            reps: item.reps,
            lapses: item.lapses,
            state: item.state,
            lastReview: isFiniteNumber(item.lastReview) ? item.lastReview : null,
        }
    }

    return createFreshFsrsState()
}

const DAY =
    24 * 60 * 60 * 1000

const WRONG_REVIEW_DELAY =
    10 * 60 * 1000

const MIN_EASE_FACTOR = 1.3

const DEFAULT_EASE_FACTOR = 2.5

/*
 * SM-2 quality scale (0-5), collapsed from the app's
 * binary correct/wrong signal:
 *
 * 5 → correct, and the previous rep was also correct
 *     (confident, well-established recall)
 * 3 → correct, but either recovering from a previous miss
 *     or helped by a hint/frame/shown answer — a hinted
 *     recall is a bare pass, never a confident one, since
 *     the easier retrieval leaves a weaker memory trace
 *     (desirable-difficulty / retrieval-effort research)
 * 0 → wrong
 */
function deriveQuality(
    progress: WordProgress,
    correct: boolean,
    assisted: boolean
): number {
    if (!correct) {
        return 0
    }

    if (assisted) {
        return 3
    }

    return progress.streak > 0 ? 5 : 3
}

export interface SpacedRepetitionResult {
    nextReviewAt: number
    easeFactor: number
    intervalDays: number
}

export function calculateNextReview(
    progress: WordProgress,
    correct: boolean,
    options?: { assisted?: boolean }
): SpacedRepetitionResult {
    const now = Date.now()

    const easeFactor =
        typeof progress.easeFactor === 'number' &&
        Number.isFinite(progress.easeFactor)
            ? progress.easeFactor
            : DEFAULT_EASE_FACTOR

    const intervalDays =
        typeof progress.intervalDays === 'number' &&
        Number.isFinite(progress.intervalDays)
            ? progress.intervalDays
            : 0

    const quality = deriveQuality(progress, correct, options?.assisted ?? false)

    /*
     * Failed rep: SM-2 resets the repetition progress
     * entirely, but the word still needs to come back
     * soon within this session rather than tomorrow.
     */
    if (quality < 3) {
        return {
            nextReviewAt: now + WRONG_REVIEW_DELAY,
            easeFactor: Math.max(
                MIN_EASE_FACTOR,
                easeFactor - 0.2
            ),
            intervalDays: 0,
        }
    }

    const nextEaseFactor = Math.max(
        MIN_EASE_FACTOR,
        easeFactor +
            (0.1 -
                (5 - quality) *
                    (0.08 + (5 - quality) * 0.02))
    )

    let nextIntervalDays: number

    if (intervalDays <= 0) {
        nextIntervalDays = 1
    } else if (intervalDays === 1) {
        nextIntervalDays = 6
    } else {
        nextIntervalDays = Math.round(
            intervalDays * nextEaseFactor
        )
    }

    return {
        nextReviewAt: now + nextIntervalDays * DAY,
        easeFactor: nextEaseFactor,
        intervalDays: nextIntervalDays,
    }
}
