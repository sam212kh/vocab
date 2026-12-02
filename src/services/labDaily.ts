import type { LabDailyItem, LabDailyManifestEntry, LabDailyState } from '../types/engineeringLab'

/**
 * Daily Engineering Challenge — pure selection and streak rules. No I/O, no store.
 *
 * Two rules this file exists to guarantee:
 * 1. **The day's item does not change once chosen.** Reloading, failing an evaluation or
 *    coming back later must not reroll it into something easier.
 * 2. **Nothing repeats until the pool is exhausted**, so the learner cannot be handed the
 *    same task twice while fourteen others are unseen.
 */

/** Local calendar day, not UTC: the learner's "today" is the one on their own clock. */
export function dayKey(date: Date): string {
    const year = date.getFullYear()
    const month = `${date.getMonth() + 1}`.padStart(2, '0')
    const day = `${date.getDate()}`.padStart(2, '0')

    return `${year}-${month}-${day}`
}

export function previousDay(key: string): string {
    const [year, month, day] = key.split('-').map(Number)
    const date = new Date(year, (month ?? 1) - 1, day ?? 1)

    date.setDate(date.getDate() - 1)

    return dayKey(date)
}

/** Stable per-day hash, so the same day and the same pool always give the same item. */
function seed(key: string): number {
    let hash = 2166136261

    for (let index = 0; index < key.length; index++) {
        hash ^= key.charCodeAt(index)
        hash = Math.imul(hash, 16777619)
    }

    return hash >>> 0
}

export function emptyDailyState(): LabDailyState {
    return { day: '', itemId: '', completedDay: null, seen: [], streak: 0, lastCompletedDay: null }
}

export interface DailySelection {
    item: LabDailyManifestEntry
    state: LabDailyState
    /** The learner has already finished today's challenge. */
    done: boolean
}

/**
 * Picks (or keeps) today's item. Items already seen are skipped until every item has been
 * served; only then does the cycle start again, so a pool of fourteen lasts fourteen days.
 */
export function selectDaily(
    pool: LabDailyManifestEntry[],
    state: LabDailyState,
    today: string,
): DailySelection | null {
    const live = pool.filter(entry => entry.status === 'live' && !!entry.file)

    if (!live.length) return null

    /* Already chosen for today: keep it, whatever happened since. */
    if (state.day === today) {
        const current = live.find(entry => entry.id === state.itemId)

        if (current) return { item: current, state, done: state.completedDay === today }
    }

    const unseen = live.filter(entry => !state.seen.includes(entry.id))
    const candidates = unseen.length ? unseen : live
    /* Pool exhausted: start a fresh cycle rather than freezing on the last item. */
    const seen = unseen.length ? state.seen : []
    const item = candidates[seed(today) % candidates.length]

    return {
        item,
        state: { ...state, day: today, itemId: item.id, completedDay: null, seen: [...seen, item.id] },
        done: false,
    }
}

/**
 * Marks today done and recomputes the streak from the stored last-completed day. The streak
 * is never incremented blindly: finishing twice in one day does not count twice, and a
 * missed day resets it rather than silently carrying over.
 */
export function completeDaily(state: LabDailyState, today: string): LabDailyState {
    if (state.completedDay === today) return state

    const continued = state.lastCompletedDay === previousDay(today)

    return {
        ...state,
        completedDay: today,
        lastCompletedDay: today,
        streak: continued ? state.streak + 1 : 1,
    }
}

/** A streak only holds while it is current: shown as 0 once a day has been missed. */
export function currentStreak(state: LabDailyState, today: string): number {
    if (!state.lastCompletedDay) return 0

    return state.lastCompletedDay === today || state.lastCompletedDay === previousDay(today) ? state.streak : 0
}

export interface DailyPoolProgress {
    seen: number
    total: number
}

export function poolProgress(pool: LabDailyManifestEntry[], state: LabDailyState): DailyPoolProgress {
    const live = pool.filter(entry => entry.status === 'live' && !!entry.file)
    const ids = new Set(live.map(entry => entry.id))

    return { seen: state.seen.filter(id => ids.has(id)).length, total: live.length }
}

/** Which evaluator a daily item routes to. Both already exist; neither is bypassed. */
export function evaluatorFor(item: Pick<LabDailyItem, 'kind'>): 'prompt' | 'answer' {
    return item.kind === 'improve-prompt' ? 'prompt' : 'answer'
}
