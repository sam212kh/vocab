import { describe, expect, it } from 'vitest'

import { conceptUnderstanding, highestUnderstandingLevel, summarizeDimension } from './labDimensions'
import { summarizeItem, emptyCounts } from './evidenceEngine'

import type { EvidenceEntry, ItemEvidence, ItemKind, ItemSummary } from '../types/evidence'

const NOW = Date.UTC(2026, 11, 2)
const DAY = 86400000

function item(key: string, kind: ItemKind, entries: Partial<EvidenceEntry>[]): ItemEvidence {
    const full = entries.map((e, i) => ({ t: NOW - (entries.length - i) * DAY, mode: 'recognition', ok: true, independent: true, verified: true, ...e }) as EvidenceEntry)

    const counts = emptyCounts()

    for (const entry of full) counts[entry.mode].attempts++

    return { key, kind, firstSeenAt: full[0]?.t ?? NOW, lastAt: full.at(-1)?.t ?? NOW, counts, exposures: 0, entries: full }
}

function lookup(...items: ItemEvidence[]) {
    const map = new Map(items.map(i => [i.key, summarizeItem(i, NOW)]))

    return (key: string): ItemSummary | null => map.get(key) ?? null
}

describe('conceptUnderstanding', () => {
    it('is all false with no evidence', () => {
        const u = conceptUnderstanding('db-index', ['index'], lookup())

        expect(Object.values(u).every(v => v === false)).toBe(true)
        expect(highestUnderstandingLevel(u)).toBeNull()
    })

    it('does not infer lower levels from a higher one', () => {
        const u = conceptUnderstanding('db-index', ['index'], lookup(item('concept:db-index', 'concept', [{ mode: 'production' }])))

        expect(u['explains-independently']).toBe(true)
        expect(u.understands).toBe(false)
        expect(u['recognizes-terminology']).toBe(false)
    })

    it('assisted production is "explains with help" only', () => {
        const u = conceptUnderstanding('db-index', [], lookup(item('concept:db-index', 'concept', [{ mode: 'production', independent: false }])))

        expect(u['explains-with-help']).toBe(true)
        expect(u['explains-independently']).toBe(false)
    })

    it('failures and unverified successes do not count', () => {
        const u = conceptUnderstanding('c', ['t'], lookup(
            item('concept:c', 'concept', [{ mode: 'application', ok: false }, { mode: 'recognition', verified: false }]),
        ))

        expect(u['defends-decision']).toBe(false)
        expect(u.understands).toBe(false)
    })

    it('terminology comes from lex evidence', () => {
        const u = conceptUnderstanding('c', ['Index'], lookup(item('lex:index', 'expression', [{ mode: 'recognition' }])))

        expect(u['recognizes-terminology']).toBe(true)
        expect(highestUnderstandingLevel(u)).toBe('recognizes-terminology')
    })
})

describe('summarizeDimension', () => {
    const dim = { id: 'technical-explanation' as const, keys: ['concept:a', 'concept:b', 'concept:c', 'concept:d'], target: 'production' as const }

    it('unknown without independent verified evidence, even when touched', () => {
        const s = summarizeDimension(dim, lookup(item('concept:a', 'concept', [{ mode: 'production', independent: false }])))

        expect(s).toMatchObject({ status: 'unknown', demonstrated: 0, touched: 1 })
    })

    it('one success is emerging, three is established', () => {
        const mk = (k: string) => item(`concept:${k}`, 'concept', [{ mode: 'production' }])

        expect(summarizeDimension(dim, lookup(mk('a'))).status).toBe('emerging')
        expect(summarizeDimension(dim, lookup(mk('a'), mk('b'), mk('c'))).status).toBe('established')
    })
})

describe('a dimension target is a floor, not an exact match', () => {
    const keys = ['objective:a', 'objective:b', 'objective:c']
    const lookup = (map: Record<string, EvidenceEntry[]>) => (key: string) =>
        (map[key] ? ({ key, kind: 'objective', history: map[key], evidenceCount: map[key].length } as unknown as ItemSummary) : null)

    const good = (mode: EvidenceEntry['mode']): EvidenceEntry =>
        ({ t: 1, mode, ok: true, independent: true, verified: true, skill: 'writing' } as EvidenceEntry)

    it('counts harder evidence toward an easier target', () => {
        /* Defending a decision under challenge must not read as "has not explained anything". */
        const summary = summarizeDimension(
            { id: 'professional-communication', keys, target: 'production' },
            lookup({ 'objective:a': [good('application')], 'objective:b': [good('application')], 'objective:c': [good('production')] }),
        )

        expect(summary.demonstrated).toBe(3)
        expect(summary.status).toBe('established')
    })

    it('does not count easier evidence toward a harder target', () => {
        const summary = summarizeDimension(
            { id: 'ai-dev-communication', keys, target: 'application' },
            lookup({ 'objective:a': [good('production')], 'objective:b': [good('recall')] }),
        )

        expect(summary.touched).toBe(2)
        expect(summary.demonstrated).toBe(0)
        expect(summary.status).toBe('unknown')
    })

    it('still refuses assisted and unverified work at any mode', () => {
        const summary = summarizeDimension(
            { id: 'professional-communication', keys, target: 'production' },
            lookup({
                'objective:a': [{ t: 1, mode: 'application', ok: true, independent: false, verified: true } as EvidenceEntry],
                'objective:b': [{ t: 1, mode: 'application', ok: true, independent: true, verified: false } as EvidenceEntry],
            }),
        )

        expect(summary.demonstrated).toBe(0)
    })
})
