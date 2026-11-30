/**
 * Pure session-queue transitions for the Memory Lab (Technique F — Delayed
 * Repetition). Kept separate from the Vue composable so "insert the word
 * back in later, not immediately" is directly testable without mounting
 * anything.
 */

export interface QueueState<T> {
    items: T[]
    /** Index into `items` of the word currently being shown. */
    position: number
    /** Keys already requeued once this session — never requeue the same word twice. */
    requeued: Set<string>
}

export function createQueue<T>(items: T[]): QueueState<T> {
    return { items, position: 0, requeued: new Set() }
}

export function current<T>(state: QueueState<T>): T | null {
    return state.items[state.position] ?? null
}

export function isFinished<T>(state: QueueState<T>): boolean {
    return state.position >= state.items.length
}

export function advance<T>(state: QueueState<T>): QueueState<T> {
    return { ...state, position: state.position + 1 }
}

/**
 * Re-inserts `item` later in the queue — at least `gap` other words ahead
 * of the current position (never immediately next), and never past the
 * end. A word already requeued once this session is left alone: repeated
 * difficulty on the SAME pass isn't "spacing," it's just stalling.
 */
export function requeueDelayed<T>(state: QueueState<T>, item: T, keyOf: (item: T) => string, gap = 3): QueueState<T> {
    const key = keyOf(item)

    if (state.requeued.has(key)) return state

    const insertAt = Math.min(state.items.length, state.position + 1 + gap)
    const items = [...state.items]
    items.splice(insertAt, 0, item)

    return { items, position: state.position, requeued: new Set(state.requeued).add(key) }
}
