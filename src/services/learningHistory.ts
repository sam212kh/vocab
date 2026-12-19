import { NO_ANSWER } from '../types/evidence'
import type { EvidenceAssistance, EvidenceMode, ItemEvidence, ItemKind } from '../types/evidence'
import type { SkillName } from '../types/skillProfile'
import type { WritingSubmission } from '../types/writing'

/**
 * A read-only presentation model over the existing evidence ledger and writing
 * history. Builds a flat, chronological row per learner attempt. Creates no
 * storage of its own and never derives a new mastery judgement — every row is
 * exactly what the source store already recorded.
 */

/** 'professional' mirrors the ledger kinds Engineering Lab writes (technical concepts, communication objectives) and PerformanceEvent's own 'professional' context. Everything else is ordinary language learning. */
export type HistoryBucket = 'language' | 'professional'

export type HistoryResult = 'correct' | 'incorrect' | 'no-answer'

export interface HistoryEntry {
    id: string
    at: number
    bucket: HistoryBucket
    kind: ItemKind | 'writing'
    skill: SkillName | null
    mode: EvidenceMode | null
    activityLabel: string
    ctx: string | null
    result: HistoryResult
    independent: boolean
    verified: boolean
    assistance: EvidenceAssistance | null
    /** Only populated where the source store kept the real text — never reconstructed. */
    originalContent: string | null
    learnerAnswer: string | null
    correctAnswer: string | null
    feedback: string | null
}

const PROFESSIONAL_KINDS = new Set<ItemKind>(['concept', 'objective'])

/** Turns a ledger key like `grammar:there-is-there-are` or `objective:lab/standup#greet` into a readable label. The key IS the original identifier — this never invents text, only reformats it. */
export function humanizeLedgerKey(key: string): string {
    const withoutPrefix = key.includes(':') ? key.slice(key.indexOf(':') + 1) : key
    const last = withoutPrefix.includes('#') ? withoutPrefix.split('#').pop()! : withoutPrefix
    return last.replace(/[-_/]+/g, ' ').trim()
}

function resultOf(entry: ItemEvidence['entries'][number]): HistoryResult {
    if (entry.q === NO_ANSWER) return 'no-answer'
    return entry.ok ? 'correct' : 'incorrect'
}

/**
 * Flattens the evidence ledger into chronological rows. `view`-mode entries are
 * exposure only (the learner saw the item, nothing was attempted) and are
 * excluded — they have no result to report.
 */
export function historyFromLedger(items: Record<string, ItemEvidence>): HistoryEntry[] {
    const rows: HistoryEntry[] = []

    for (const item of Object.values(items)) {
        for (const entry of item.entries) {
            if (entry.mode === 'view' || entry.ok === null) continue

            rows.push({
                id: `${item.key}-${entry.t}-${rows.length}`,
                at: entry.t,
                bucket: PROFESSIONAL_KINDS.has(item.kind) ? 'professional' : 'language',
                kind: item.kind,
                skill: entry.skill ?? null,
                mode: entry.mode,
                activityLabel: humanizeLedgerKey(item.key),
                ctx: entry.ctx ?? null,
                result: resultOf(entry),
                independent: entry.independent,
                verified: entry.verified,
                assistance: entry.assistance ?? null,
                originalContent: null,
                learnerAnswer: null,
                correctAnswer: null,
                feedback: null,
            })
        }
    }

    return rows
}

/**
 * Writing submissions keep the learner's real text, the corrected version and
 * real feedback — unlike the ledger, nothing here is a placeholder. One row
 * per evaluation (a retry appends an evaluation, not a new submission).
 */
export function historyFromWriting(submissions: WritingSubmission[], promptTitles: Record<string, string> = {}): HistoryEntry[] {
    const rows: HistoryEntry[] = []

    for (const submission of submissions) {
        const label = promptTitles[submission.promptId] ?? humanizeLedgerKey(submission.promptId)

        if (submission.evaluations.length === 0) {
            rows.push({
                id: `${submission.id}-pending`,
                at: submission.submittedAt,
                bucket: 'language',
                kind: 'writing',
                skill: 'writing',
                mode: null,
                activityLabel: label,
                ctx: submission.promptId,
                result: submission.constraintsPassed ? 'correct' : 'incorrect',
                independent: !submission.assistanceUsed,
                verified: false,
                assistance: submission.assistanceUsed ? 'hint' : null,
                originalContent: label,
                learnerAnswer: submission.text,
                correctAnswer: null,
                feedback: null,
            })
            continue
        }

        for (const [index, evaluation] of submission.evaluations.entries()) {
            const mistakeCount = evaluation.sentences.length

            rows.push({
                id: `${submission.id}-eval-${index}`,
                at: submission.submittedAt,
                bucket: 'language',
                kind: 'writing',
                skill: 'writing',
                mode: 'production',
                activityLabel: label,
                ctx: submission.promptId,
                result: mistakeCount === 0 ? 'correct' : 'incorrect',
                independent: !submission.assistanceUsed,
                verified: true,
                assistance: submission.assistanceUsed ? 'hint' : null,
                originalContent: label,
                learnerAnswer: submission.text,
                correctAnswer: evaluation.correctedVersion || evaluation.naturalVersion || null,
                feedback: evaluation.dimensions.map(dimension => dimension.assessment).filter(Boolean).join(' '),
            })
        }
    }

    return rows
}

export function buildLearningHistory(
    items: Record<string, ItemEvidence>,
    writingSubmissions: WritingSubmission[],
    promptTitles?: Record<string, string>
): HistoryEntry[] {
    return [...historyFromLedger(items), ...historyFromWriting(writingSubmissions, promptTitles)].sort((a, b) => b.at - a.at)
}

export interface HistoryFilters {
    bucket?: HistoryBucket
    skill?: SkillName
    independent?: boolean
    result?: HistoryResult
    since?: number
    until?: number
}

export function filterHistory(rows: HistoryEntry[], filters: HistoryFilters): HistoryEntry[] {
    return rows.filter(row => {
        if (filters.bucket && row.bucket !== filters.bucket) return false
        if (filters.skill && row.skill !== filters.skill) return false
        if (filters.independent !== undefined && row.independent !== filters.independent) return false
        if (filters.result && row.result !== filters.result) return false
        if (filters.since !== undefined && row.at < filters.since) return false
        if (filters.until !== undefined && row.at > filters.until) return false
        return true
    })
}

export interface RepeatedMistake {
    key: string
    label: string
    count: number
    lastAt: number
}

/** Items missed more than once, most-recent first — the same "worth re-teaching" signal performance.ts computes per skill, applied across the whole ledger for the history view's own filter. */
export function repeatedMistakes(rows: HistoryEntry[], minCount = 2): RepeatedMistake[] {
    const byActivity = new Map<string, { count: number; lastAt: number }>()

    for (const row of rows) {
        if (row.result !== 'incorrect') continue
        const key = `${row.kind}:${row.activityLabel}`
        const existing = byActivity.get(key)
        byActivity.set(key, { count: (existing?.count ?? 0) + 1, lastAt: Math.max(existing?.lastAt ?? 0, row.at) })
    }

    return Array.from(byActivity.entries())
        .filter(([, value]) => value.count >= minCount)
        .map(([key, value]) => ({ key, label: key.slice(key.indexOf(':') + 1), count: value.count, lastAt: value.lastAt }))
        .sort((a, b) => b.lastAt - a.lastAt)
}

export interface IndependenceSummary {
    independentAttempts: number
    assistedAttempts: number
    independentCorrect: number
    assistedCorrect: number
}

export function summarizeIndependence(rows: HistoryEntry[]): IndependenceSummary {
    const graded = rows.filter(row => row.result !== 'no-answer')

    return {
        independentAttempts: graded.filter(row => row.independent).length,
        assistedAttempts: graded.filter(row => !row.independent).length,
        independentCorrect: graded.filter(row => row.independent && row.result === 'correct').length,
        assistedCorrect: graded.filter(row => !row.independent && row.result === 'correct').length,
    }
}

export interface AccuracySummary {
    correct: number
    total: number
}

/** Overall correct-vs-incorrect across graded rows (no-answers excluded — they are a failed retrieval, not a wrong answer, and would understate accuracy unfairly). */
export function overallAccuracy(rows: HistoryEntry[]): AccuracySummary {
    const graded = rows.filter(row => row.result !== 'no-answer')
    return { correct: graded.filter(row => row.result === 'correct').length, total: graded.length }
}

/**
 * Accuracy on the FIRST recorded attempt at each distinct activity+context —
 * later retries on the same item are excluded, so repeated practice cannot
 * inflate this number. Grouped by (kind, activity, context) since the same
 * word can be re-attempted across different lessons/contexts.
 */
export function firstAttemptAccuracy(rows: HistoryEntry[]): AccuracySummary {
    const graded = rows.filter(row => row.result !== 'no-answer')
    const firstByGroup = new Map<string, HistoryEntry>()

    for (const row of graded) {
        const groupKey = `${row.kind}:${row.activityLabel}:${row.ctx ?? ''}`
        const existing = firstByGroup.get(groupKey)
        if (!existing || row.at < existing.at) firstByGroup.set(groupKey, row)
    }

    const firstAttempts = Array.from(firstByGroup.values())
    return { correct: firstAttempts.filter(row => row.result === 'correct').length, total: firstAttempts.length }
}
