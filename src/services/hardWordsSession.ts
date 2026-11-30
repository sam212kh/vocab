import type { Word, WordStatus } from '../types/vocabulary'

/**
 * Session-level word selection for the Hard Words Memory Lab.
 * Pure, deterministic given an `rng` — nothing here touches Vue, storage,
 * or timers, so every rule is directly unit-testable.
 */

export type Rng = () => number

/** mulberry32 — tiny deterministic PRNG for tests ("deterministic random injection"). Not used by default; production calls pass plain `Math.random`. */
export function seededRng(seed: number): Rng {
    let a = seed >>> 0

    return () => {
        a |= 0
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/** Fisher-Yates — unbiased, O(n). Never sorts by any property (that would reintroduce a predictable order). */
export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
    const result = [...items]

    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[result[i], result[j]] = [result[j], result[i]]
    }

    return result
}

/**
 * Weighted sample WITHOUT replacement (roulette-wheel). Used so SRS
 * priority can influence which words are picked when trimming a large
 * Hard Words collection down to a session size — never to decide final
 * on-screen ORDER, which is always reshuffled afterward.
 */
export function weightedSample<T>(items: readonly T[], weightOf: (item: T) => number, count: number, rng: Rng = Math.random): T[] {
    const pool = [...items]
    const result: T[] = []

    while (pool.length && result.length < count) {
        const weights = pool.map(item => Math.max(0, weightOf(item)) + 1e-9)
        const total = weights.reduce((sum, w) => sum + w, 0)
        let target = rng() * total
        let index = 0

        for (; index < weights.length - 1; index++) {
            target -= weights[index]
            if (target <= 0) break
        }

        result.push(pool.splice(index, 1)[0])
    }

    return result
}

export interface SessionPoolEntry {
    word: Word
    /** SRS `practicePriority` for this word, 0 if unknown/untracked. Higher = more overdue. */
    priority: number
    status: WordStatus | 'unknown'
}

/**
 * Builds one session's word list from the learner's full Hard Words
 * collection:
 *  - If the collection already fits within `count`, every word is used —
 *    just reshuffled so the on-screen order isn't insertion/alphabetical.
 *  - Otherwise, words are drawn from EVERY present status bucket (so a
 *    session doesn't become all-new or all-mastered by chance), weighted
 *    within each bucket by SRS priority, then the final selection is
 *    shuffled — priority affects WHICH words are chosen, never the order
 *    they appear in.
 */
export function buildSessionPool(entries: readonly SessionPoolEntry[], count: number, rng: Rng = Math.random): Word[] {
    if (count <= 0 || !entries.length) return []

    if (entries.length <= count) return shuffle(entries.map(entry => entry.word), rng)

    const byStatus = new Map<string, SessionPoolEntry[]>()

    for (const entry of entries) {
        const bucket = byStatus.get(entry.status) ?? []
        bucket.push(entry)
        byStatus.set(entry.status, bucket)
    }

    const statuses = [...byStatus.keys()]
    const perStatus = Math.max(1, Math.floor(count / statuses.length))
    const selected: SessionPoolEntry[] = []

    for (const status of statuses) {
        const bucket = byStatus.get(status)!
        selected.push(...weightedSample(bucket, entry => entry.priority, Math.min(perStatus, bucket.length), rng))
    }

    const stillNeeded = count - selected.length

    if (stillNeeded > 0) {
        const selectedWords = new Set(selected.map(entry => entry.word.word))
        const remaining = entries.filter(entry => !selectedWords.has(entry.word.word))
        selected.push(...weightedSample(remaining, entry => entry.priority, stillNeeded, rng))
    }

    return shuffle(selected.slice(0, count).map(entry => entry.word), rng)
}

export type SessionMode = 'quick' | 'standard' | 'intensive'

export const SESSION_MODE_WORD_COUNT: Record<SessionMode, number> = {
    quick: 5,
    standard: 10,
    intensive: 15,
}
