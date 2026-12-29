import { createEmptyCard, fsrs, Rating } from 'ts-fsrs'

import type { Card, CardInput, Grade } from 'ts-fsrs'
import type { WordProgress } from '../types/vocabulary'

/**
 * Serializable mirror of ts-fsrs's `Card` (which uses `Date` objects, unsafe
 * to JSON-stringify into localStorage directly). `calculateNextReview` below
 * is still the only thing that schedules reviews; `previewFsrsReview` keeps
 * this field advancing in parallel on every answer (the migration's "verify"
 * / shadow-mode stage) so FSRS's predictions can be compared against the
 * real SM-2 schedule before anything switches over to reading it.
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

function toFsrsCardInput(stored: StoredFsrsState): CardInput {
    return {
        due: stored.due,
        stability: stored.stability,
        difficulty: stored.difficulty,
        elapsed_days: 0, // recomputed by the scheduler from due/last_review/now
        scheduled_days: stored.scheduledDays,
        learning_steps: stored.learningSteps,
        reps: stored.reps,
        lapses: stored.lapses,
        state: stored.state,
        last_review: stored.lastReview,
    }
}

function fromFsrsCard(card: Card): StoredFsrsState {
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

/** Lazily constructed: a stateless scheduler, safe to share across calls. */
let fsrsScheduler: ReturnType<typeof fsrs> | null = null

function getFsrsScheduler() {
    return (fsrsScheduler ??= fsrs())
}

export interface FsrsPreview {
    state: StoredFsrsState
    intervalDays: number
}

/**
 * Shadow-mode sibling of calculateNextReview: computes what FSRS would have
 * scheduled for the same answer. Callers advance the stored `fsrs` field
 * with the result so it keeps pace with real answers, but nothing reads
 * `intervalDays`/`state.due` here to actually schedule a review yet.
 *
 * Grade mapping: wrong -> Again, hint-assisted correct -> Hard, confident
 * correct -> Good. Nothing in the app signals "trivially easy" yet, so
 * Rating.Easy is never produced — a known gap, not a migration bug.
 */
export function previewFsrsReview(
    stored: StoredFsrsState,
    correct: boolean,
    options?: { assisted?: boolean },
    now: number = Date.now()
): FsrsPreview {
    const grade: Grade = !correct ? Rating.Again : options?.assisted ? Rating.Hard : Rating.Good
    const { card } = getFsrsScheduler().next(toFsrsCardInput(stored), now, grade)

    return {
        state: fromFsrsCard(card),
        intervalDays: card.scheduled_days,
    }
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
