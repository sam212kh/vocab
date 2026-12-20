import { describe, expect, it } from 'vitest'

import { emptyCounts } from './evidenceEngine'
import {
    buildLearningHistory,
    filterHistory,
    firstAttemptAccuracy,
    historyFromLedger,
    historyFromWriting,
    humanizeLedgerKey,
    overallAccuracy,
    repeatedMistakes,
    summarizeIndependence,
} from './learningHistory'

import type { EvidenceEntry, ItemEvidence, ItemKind } from '../types/evidence'
import type { WritingSubmission } from '../types/writing'

const DAY_MS = 86_400_000

function entry(t: number, overrides: Partial<EvidenceEntry> = {}): EvidenceEntry {
    return { t, mode: 'recall', ok: true, independent: true, verified: true, ...overrides }
}

function item(key: string, kind: ItemKind, entries: EvidenceEntry[]): ItemEvidence {
    return {
        key,
        kind,
        firstSeenAt: entries[0]?.t ?? 0,
        lastAt: entries[entries.length - 1]?.t ?? 0,
        exposures: 0,
        counts: emptyCounts(),
        entries,
    }
}

function writingSubmission(overrides: Partial<WritingSubmission> = {}): WritingSubmission {
    return {
        id: 'sub-1',
        promptId: 'prompt-1',
        text: 'I go to store yesterday.',
        wordCount: 5,
        submittedAt: 1000,
        constraintsPassed: true,
        constraintIssues: [],
        assistanceUsed: false,
        assistanceLevels: [],
        evaluations: [],
        ...overrides,
    }
}

describe('humanizeLedgerKey', () => {
    it('strips the kind prefix and reformats separators', () => {
        expect(humanizeLedgerKey('grammar:there-is-there-are')).toBe('there is there are')
        expect(humanizeLedgerKey('objective:lab/standup#greet-team')).toBe('greet team')
        expect(humanizeLedgerKey('lex:mountain')).toBe('mountain')
    })
})

describe('historyFromLedger', () => {
    it('excludes exposure-only (view mode) entries — they have no result', () => {
        const items = { 'lex:mountain': item('lex:mountain', 'word', [entry(1, { mode: 'view', ok: null })]) }
        expect(historyFromLedger(items)).toHaveLength(0)
    })

    it('maps an independent correct recall to a correct, independent row', () => {
        const items = { 'lex:mountain': item('lex:mountain', 'word', [entry(1, { ok: true, independent: true })]) }
        const [row] = historyFromLedger(items)

        expect(row.result).toBe('correct')
        expect(row.independent).toBe(true)
        expect(row.bucket).toBe('language')
        expect(row.activityLabel).toBe('mountain')
    })

    it('marks a no-answer distinctly from a wrong answer', () => {
        const items = {
            'lex:mountain': item('lex:mountain', 'word', [entry(1, { ok: false, q: 'no-answer' })]),
        }
        expect(historyFromLedger(items)[0].result).toBe('no-answer')
    })

    it('marks a hint-assisted success as assisted, never independent', () => {
        const items = {
            'lex:mountain': item('lex:mountain', 'word', [entry(1, { ok: true, independent: false, assistance: 'hint' })]),
        }
        const [row] = historyFromLedger(items)

        expect(row.independent).toBe(false)
        expect(row.assistance).toBe('hint')
        expect(row.result).toBe('correct')
    })

    it('buckets Engineering Lab concept and objective kinds as professional, everything else as language', () => {
        const items = {
            'concept:api-design': item('concept:api-design', 'concept', [entry(1)]),
            'objective:lab/standup#greet': item('objective:lab/standup#greet', 'objective', [entry(1)]),
            'grammar:there-is': item('grammar:there-is', 'grammar', [entry(1)]),
        }
        const rows = historyFromLedger(items)

        expect(rows.find(r => r.kind === 'concept')?.bucket).toBe('professional')
        expect(rows.find(r => r.kind === 'objective')?.bucket).toBe('professional')
        expect(rows.find(r => r.kind === 'grammar')?.bucket).toBe('language')
    })

    it('never mutates the source ledger', () => {
        const items = { 'lex:mountain': item('lex:mountain', 'word', [entry(1), entry(2, { ok: false })]) }
        const snapshot = JSON.parse(JSON.stringify(items))

        historyFromLedger(items)

        expect(items).toEqual(snapshot)
    })
})

describe('historyFromWriting', () => {
    it('keeps the learner\'s real submitted text and the real corrected version, never fabricated', () => {
        const submission = writingSubmission({
            evaluations: [
                {
                    submissionId: 'sub-1',
                    evaluatedAt: 1500,
                    correctedVersion: 'I went to the store yesterday.',
                    naturalVersion: 'I went to the store yesterday.',
                    dimensions: [{ dimension: 'grammar', assessment: 'Past tense was missing.', evidence: 'go', suggestion: 'went' }],
                    sentences: [{ original: 'I go to store yesterday.', corrected: 'I went to the store yesterday.', category: 'verbTense', kind: 'error', explanation: 'Use past tense.', explanationPersian: '', example: '' }],
                } as never,
            ],
        })

        const [row] = historyFromWriting([submission])

        expect(row.learnerAnswer).toBe('I go to store yesterday.')
        expect(row.correctAnswer).toBe('I went to the store yesterday.')
        expect(row.feedback).toContain('Past tense was missing.')
        expect(row.result).toBe('incorrect')
        expect(row.skill).toBe('writing')
    })

    it('an unevaluated submission still appears, with no fabricated correct answer or feedback', () => {
        const [row] = historyFromWriting([writingSubmission({ evaluations: [] })])

        expect(row.correctAnswer).toBeNull()
        expect(row.feedback).toBeNull()
        expect(row.learnerAnswer).toBe('I go to store yesterday.')
    })

    it('assistance used before submission is never independent', () => {
        const [row] = historyFromWriting([writingSubmission({ assistanceUsed: true })])
        expect(row.independent).toBe(false)
    })
})

describe('buildLearningHistory', () => {
    it('merges ledger and writing rows in reverse-chronological order', () => {
        const items = { 'lex:mountain': item('lex:mountain', 'word', [entry(3000)]) }
        const submissions = [writingSubmission({ submittedAt: 1000 }), writingSubmission({ id: 'sub-2', submittedAt: 5000 })]

        const rows = buildLearningHistory(items, submissions)

        expect(rows.map(row => row.at)).toEqual([5000, 3000, 1000])
    })
})

describe('filterHistory', () => {
    const items = {
        'lex:mountain': item('lex:mountain', 'word', [entry(1, { ok: true, independent: true, skill: 'vocabulary' })]),
        'concept:api-design': item('concept:api-design', 'concept', [entry(2, { ok: false, independent: false, assistance: 'model' })]),
    }
    const rows = historyFromLedger(items)

    it('filters by bucket', () => {
        expect(filterHistory(rows, { bucket: 'professional' })).toHaveLength(1)
        expect(filterHistory(rows, { bucket: 'language' })).toHaveLength(1)
    })

    it('filters by independence', () => {
        expect(filterHistory(rows, { independent: true })).toHaveLength(1)
        expect(filterHistory(rows, { independent: false })).toHaveLength(1)
    })

    it('filters by result', () => {
        expect(filterHistory(rows, { result: 'incorrect' })).toHaveLength(1)
    })

    it('filters by date range', () => {
        expect(filterHistory(rows, { since: 2, until: 2 })).toHaveLength(1)
        expect(filterHistory(rows, { since: 10 })).toHaveLength(0)
    })
})

describe('repeatedMistakes', () => {
    it('only surfaces activities missed more than once, most recent first', () => {
        const items = {
            'lex:mountain': item('lex:mountain', 'word', [
                entry(1, { ok: false }),
                entry(2, { ok: false }),
            ]),
            'lex:river': item('lex:river', 'word', [entry(3, { ok: false })]),
        }
        const rows = historyFromLedger(items)
        const mistakes = repeatedMistakes(rows)

        expect(mistakes).toHaveLength(1)
        expect(mistakes[0].label).toBe('mountain')
        expect(mistakes[0].count).toBe(2)
    })

    it('a single miss is not a repeated mistake', () => {
        const items = { 'lex:river': item('lex:river', 'word', [entry(1, { ok: false })]) }
        expect(repeatedMistakes(historyFromLedger(items))).toHaveLength(0)
    })
})

describe('summarizeIndependence', () => {
    it('splits independent vs assisted attempts and their correct counts, excluding no-answers', () => {
        const items = {
            a: item('lex:a', 'word', [entry(1, { ok: true, independent: true })]),
            b: item('lex:b', 'word', [entry(2, { ok: true, independent: false, assistance: 'hint' })]),
            c: item('lex:c', 'word', [entry(3, { ok: false, independent: true })]),
            d: item('lex:d', 'word', [entry(4, { ok: false, q: 'no-answer' })]),
        }
        const rows = historyFromLedger(items)
        const summary = summarizeIndependence(rows)

        expect(summary.independentAttempts).toBe(2)
        expect(summary.assistedAttempts).toBe(1)
        expect(summary.independentCorrect).toBe(1)
        expect(summary.assistedCorrect).toBe(1)
    })

    it('a single assisted success is not reported as independent mastery', () => {
        const items = { a: item('lex:a', 'word', [entry(1, { ok: true, independent: false, assistance: 'model' })]) }
        const summary = summarizeIndependence(historyFromLedger(items))

        expect(summary.independentCorrect).toBe(0)
        expect(summary.assistedCorrect).toBe(1)
    })
})

describe('overallAccuracy', () => {
    it('counts correct vs total, excluding no-answers', () => {
        const items = {
            a: item('lex:a', 'word', [entry(1, { ok: true })]),
            b: item('lex:b', 'word', [entry(2, { ok: false })]),
            c: item('lex:c', 'word', [entry(3, { ok: false, q: 'no-answer' })]),
        }
        expect(overallAccuracy(historyFromLedger(items))).toEqual({ correct: 1, total: 2 })
    })

    it('scoped per bucket never blends language and professional evidence into one misleading score (Stage 8 §6)', () => {
        const items = {
            'lex:a': item('lex:a', 'word', [entry(1, { ok: true })]),
            'lex:b': item('lex:b', 'word', [entry(2, { ok: true })]),
            'concept:x': item('concept:x', 'concept', [entry(3, { ok: false })]),
            'objective:y': item('objective:y', 'objective', [entry(4, { ok: false })]),
        }
        const rows = historyFromLedger(items)

        const language = overallAccuracy(filterHistory(rows, { bucket: 'language' }))
        const professional = overallAccuracy(filterHistory(rows, { bucket: 'professional' }))
        const blended = overallAccuracy(rows)

        expect(language).toEqual({ correct: 2, total: 2 })
        expect(professional).toEqual({ correct: 0, total: 2 })
        /* A combined figure would read 50% and hide that one bucket is perfect and the other is failing entirely. */
        expect(blended).toEqual({ correct: 2, total: 4 })
        expect(language).not.toEqual(blended)
        expect(professional).not.toEqual(blended)
    })
})

describe('firstAttemptAccuracy', () => {
    it('only counts the earliest attempt per activity+context, ignoring retries', () => {
        const items = {
            a: item('lex:a', 'word', [
                entry(1, { ok: false, ctx: 'lesson-1' }),
                entry(2, { ok: true, ctx: 'lesson-1' }),
            ]),
        }
        const rows = historyFromLedger(items)
        expect(firstAttemptAccuracy(rows)).toEqual({ correct: 0, total: 1 })
    })

    it('treats the same word in a different context as a separate first attempt', () => {
        const items = {
            a: item('lex:a', 'word', [
                entry(1, { ok: true, ctx: 'lesson-1' }),
                entry(2, { ok: true, ctx: 'lesson-2' }),
            ]),
        }
        expect(firstAttemptAccuracy(historyFromLedger(items))).toEqual({ correct: 2, total: 2 })
    })
})
