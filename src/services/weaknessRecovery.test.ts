import { describe, expect, it } from 'vitest'

import { summarizeItem, emptyCounts } from './evidenceEngine'
import { deriveRecoveryQueue } from './weaknessRecovery'
import type { EvidenceEntry, EvidenceMode, ItemEvidence, ItemKind } from '../types/evidence'
import type { SkillName } from '../types/skillProfile'

const DAY = 24 * 60 * 60 * 1000
const NOW = 100 * DAY

function entry(
    mode: EvidenceMode,
    ok: boolean | null,
    opts: { daysAgo?: number; independent?: boolean; verified?: boolean; skill?: SkillName; ctx?: string } = {},
): EvidenceEntry {
    return {
        t: NOW - (opts.daysAgo ?? 0) * DAY,
        mode,
        ok,
        independent: opts.independent ?? true,
        verified: opts.verified ?? true,
        ...(opts.skill ? { skill: opts.skill } : {}),
        ...(opts.ctx ? { ctx: opts.ctx } : {}),
    }
}

function item(key: string, kind: ItemKind, entries: EvidenceEntry[]): ItemEvidence {
    const sorted = [...entries].sort((a, b) => a.t - b.t)
    return {
        key,
        kind,
        firstSeenAt: sorted[0].t,
        lastAt: sorted[sorted.length - 1].t,
        counts: emptyCounts(),
        exposures: 0,
        entries: sorted,
    }
}

function summarize(it: ItemEvidence) {
    return summarizeItem(it, NOW)
}

describe('weakness recovery projection', () => {
    it('surfaces an item with recent independent failures as an active weakness', () => {
        const summary = summarize(item('lex:recall', 'word', [
            entry('recall', false, { daysAgo: 1, skill: 'vocabulary' }),
            entry('recall', false, { daysAgo: 0, skill: 'vocabulary' }),
        ]))

        const queue = deriveRecoveryQueue({ summaries: [summary], now: NOW })

        expect(queue.active).toHaveLength(1)
        expect(queue.active[0].key).toBe('lex:recall')
        expect(queue.active[0].skill).toBe('vocabulary')
        expect(queue.active[0].recentFailures).toBe(2)
        expect(queue.active[0].priority).toBeGreaterThan(0)
    })

    it('treats an assisted-only success as unresolved — it never counts as mastery', () => {
        const summary = summarize(item('lex:assisted', 'word', [
            entry('recall', true, { daysAgo: 0, independent: false, skill: 'vocabulary' }),
        ]))

        const queue = deriveRecoveryQueue({ summaries: [summary], now: NOW })

        expect(queue.active).toHaveLength(1)
        expect(queue.active[0].assistedSuccesses).toBe(1)
        expect(queue.active[0].independentSuccesses).toBe(0)
    })

    it('excludes a mastered item from the active queue and counts it as mastered', () => {
        const summary = summarize(item('lex:mastered', 'word', [
            entry('recall', true, { daysAgo: 20, skill: 'vocabulary' }),
            entry('recall', true, { daysAgo: 14, skill: 'vocabulary' }),
            entry('recall', true, { daysAgo: 7, skill: 'vocabulary' }),
            entry('recall', true, { daysAgo: 2, skill: 'vocabulary' }),
        ]))

        const queue = deriveRecoveryQueue({ summaries: [summary], now: NOW })

        expect(queue.active).toHaveLength(0)
        expect(queue.counts.mastered).toBe(1)
    })

    it('marks a due item scheduled_review and keeps it active', () => {
        const summary = summarize(item('lex:due', 'word', [
            entry('recall', true, { daysAgo: 3, skill: 'vocabulary' }),
        ]))

        const queue = deriveRecoveryQueue({ summaries: [summary], now: NOW, dueKeys: new Set(['lex:due']) })

        expect(queue.active).toHaveLength(1)
        expect(queue.active[0].status).toBe('scheduled_review')
        expect(queue.active[0].due).toBe(true)
    })

    it('suggests a mode the learner has not yet passed independently (recovery as transfer, not replay)', () => {
        const summary = summarize(item('lex:mode', 'word', [
            // recognition passed independently; recall never passed.
            entry('recognition', true, { daysAgo: 5, skill: 'vocabulary' }),
            entry('recognition', true, { daysAgo: 4, skill: 'vocabulary' }),
            entry('recall', false, { daysAgo: 1, skill: 'vocabulary' }),
        ]))

        const queue = deriveRecoveryQueue({ summaries: [summary], now: NOW })

        expect(queue.active[0].suggestedMode).toBe('recall')
    })

    it('orders the queue by priority (more recent failures first)', () => {
        const low = summarize(item('lex:low', 'word', [entry('recall', false, { daysAgo: 1 })]))
        const high = summarize(item('lex:high', 'word', [
            entry('recall', false, { daysAgo: 2 }),
            entry('recall', false, { daysAgo: 1 }),
            entry('recall', false, { daysAgo: 0 }),
        ]))

        const queue = deriveRecoveryQueue({ summaries: [low, high], now: NOW })

        expect(queue.active.map(w => w.key)).toEqual(['lex:high', 'lex:low'])
    })

    it('respects the recency window', () => {
        const stale = summarize(item('lex:stale', 'word', [entry('recall', false, { daysAgo: 60 })]))

        const queue = deriveRecoveryQueue({ summaries: [stale], now: NOW, windowMs: 30 * DAY })

        expect(queue.active).toHaveLength(0)
    })
})
