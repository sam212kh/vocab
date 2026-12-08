import { EVIDENCE_STAGES } from '../types/evidence'
import type { EvidenceMode, ItemSummary } from '../types/evidence'
import type { SkillName } from '../types/skillProfile'

/**
 * Unified weakness-recovery projection (Phase 23 Stage 4).
 *
 * This is a PURE, deterministic read over the existing Learning Evidence
 * ledger (via ItemSummary) plus the SRS due set — it introduces NO new
 * evidence store and NO second SRS. A "weakness" and its recovery lifecycle
 * are DERIVED from the same facts every other read uses, so a mistake made in
 * /session, Practice, the Daily Journey, reading, listening, writing or
 * speaking all feed one queue the moment the activity records evidence.
 *
 * Recovery lifecycle (never skipped, always evidence-backed):
 *   identified → taught → practiced → independently_retrieved
 *              → scheduled_review → mastered
 *
 * Rules (mirroring the product constraints):
 *  - A blank or wrong answer is unsuccessful retrieval → keeps/flags a weakness.
 *  - An ASSISTED success (hint, shown answer, copied, AI-written) never counts
 *    as mastery — only independent, verified successes advance the ladder
 *    (already enforced upstream in evidenceEngine; respected here).
 *  - Repeated recent failures raise priority.
 *  - A mastered item LEAVES the active recovery queue.
 *  - Recovery practice should vary the task type — `suggestedMode` points at a
 *    mode the learner has NOT yet passed independently, so recovery is transfer,
 *    not a replay of the exact question that was missed.
 */

export type RecoveryStatus =
    | 'identified'
    | 'taught'
    | 'practiced'
    | 'independently_retrieved'
    | 'scheduled_review'
    | 'mastered'

export interface WeaknessItem {
    key: string
    kind: ItemSummary['kind']
    skill: SkillName | null
    status: RecoveryStatus
    /** Higher = more urgent. Deterministic from failures, recency and due state. */
    priority: number
    independentSuccesses: number
    assistedSuccesses: number
    recentFailures: number
    lastObservedAt: number | null
    due: boolean
    /** The next task type to practise — a mode not yet passed independently. */
    suggestedMode: EvidenceMode
    reason: string
    /** "I don't know" responses so far — a distinct signal from wrong answers. */
    noAnswers: number
    /** How much help to offer next. Falls as independent evidence accumulates; never below 'none' by guesswork. */
    assistance: AssistanceLevel
}

/**
 * The ladder of help offered for a weak item, most to least. A learner who keeps needing
 * help is met with the most support; as independent correct answers accumulate the help is
 * withdrawn one step at a time, so the item is never "solved" by revealing the answer.
 */
export type AssistanceLevel = 'model' | 'hint' | 'none'

export interface RecoveryQueueInput {
    summaries: ItemSummary[]
    /** Keys currently due for spaced review (from the existing SRS; never duplicated here). */
    dueKeys?: Set<string>
    now: number
    /** Only surface weaknesses observed within this window (ms). 0 = no window. */
    windowMs?: number
}

export interface RecoveryQueue {
    active: WeaknessItem[]
    counts: Record<RecoveryStatus, number>
}

/** Mastery and "independently retrieved" both require recall-level evidence, not mere recognition. */
const RECALLED_INDEX = EVIDENCE_STAGES.indexOf('recalled')

/** The order recovery should push a learner through — recall/production over recognition. */
const MODE_LADDER: EvidenceMode[] = ['recognition', 'recall', 'production', 'application']

function skillOf(summary: ItemSummary): SkillName | null {
    for (let i = summary.history.length - 1; i >= 0; i--) {
        const skill = summary.history[i].skill
        if (skill) return skill
    }
    if (summary.kind === 'grammar' || summary.kind === 'pattern') return 'grammar'
    if (summary.kind === 'word' || summary.kind === 'expression') return 'vocabulary'
    return null
}

/** True mastery: an established strength reached through independent recall-level evidence, not contradicted. */
function isMastered(summary: ItemSummary): boolean {
    const stageIndex = summary.ladderStage ? EVIDENCE_STAGES.indexOf(summary.ladderStage) : -1
    return summary.strength === 'established' && stageIndex >= RECALLED_INDEX && !summary.contradicted
}

/** The first mode the learner has not yet passed independently — what recovery should target next. */
function suggestedMode(summary: ItemSummary): EvidenceMode {
    const passed = new Set(
        summary.history
            .filter(entry => entry.independent && entry.verified && entry.ok === true)
            .map(entry => entry.mode),
    )
    return MODE_LADDER.find(mode => !passed.has(mode)) ?? 'application'
}

/**
 * How much help to offer for an item next time. PURE.
 *
 *  - Two or more independent correct answers: no help is pushed (it stays available on request).
 *  - One independent correct answer: a hint only — enough to prompt, not to reveal.
 *  - No independent success yet: the full model answer, UNLESS the learner has already been
 *    shown it, in which case only a hint. Repeatedly revealing a complete answer teaches
 *    recognition, not production, so the help is withdrawn one step once it has been taught.
 */
export function nextAssistance(summary: Pick<ItemSummary, 'independentSuccesses' | 'help'>): AssistanceLevel {
    if (summary.independentSuccesses >= 2) return 'none'
    if (summary.independentSuccesses === 1) return 'hint'

    return summary.help.modelAssisted > 0 ? 'hint' : 'model'
}

function statusFor(summary: ItemSummary, due: boolean): RecoveryStatus {
    if (isMastered(summary)) return 'mastered'
    if (due) return 'scheduled_review'

    const stageIndex = summary.ladderStage ? EVIDENCE_STAGES.indexOf(summary.ladderStage) : -1
    if (summary.independentSuccesses > 0 && stageIndex >= RECALLED_INDEX) return 'independently_retrieved'

    const graded = summary.recent.attempts + summary.historical.attempts
    if (graded > 0) return 'practiced'
    if (summary.assistedSuccesses > 0 || (summary.firstSeenAt && summary.evidenceCount > 0)) return 'taught'
    return 'identified'
}

function priorityFor(summary: ItemSummary, due: boolean, now: number): number {
    const recentFailures = Math.max(0, summary.recent.attempts - summary.recent.successes)
    const historicalFailures = Math.max(0, summary.historical.attempts - summary.historical.successes)

    let priority = recentFailures * 10 + historicalFailures * 3
    if (due) priority += 8
    if (summary.contradicted) priority += 6
    if (summary.assistedSuccesses > 0 && summary.independentSuccesses === 0) priority += 4
    /* A blank is a stronger signal than a near-miss: nothing came to mind at all. */
    priority += summary.help.noAnswer * 2

    /* Decay by staleness so a long-untouched item does not dominate forever. */
    if (summary.lastObservedAt) {
        const days = (now - summary.lastObservedAt) / (24 * 60 * 60 * 1000)
        if (days > 14) priority = Math.max(1, priority - Math.floor(days / 14))
    }

    return priority
}

/** Is this item an ACTIVE weakness worth recovering (not yet mastered, with a real deficit)? */
function isActiveWeakness(summary: ItemSummary, due: boolean): boolean {
    if (isMastered(summary)) return false
    const recentFailures = summary.recent.attempts - summary.recent.successes
    const historicalFailures = summary.historical.attempts - summary.historical.successes
    return (
        due ||
        recentFailures > 0 ||
        historicalFailures > 0 ||
        summary.contradicted ||
        (summary.assistedSuccesses > 0 && summary.independentSuccesses === 0)
    )
}

export function deriveRecoveryQueue(input: RecoveryQueueInput): RecoveryQueue {
    const dueKeys = input.dueKeys ?? new Set<string>()
    const counts: Record<RecoveryStatus, number> = {
        identified: 0, taught: 0, practiced: 0, independently_retrieved: 0, scheduled_review: 0, mastered: 0,
    }

    const active: WeaknessItem[] = []

    for (const summary of input.summaries) {
        if (input.windowMs && input.windowMs > 0 && summary.lastObservedAt !== null) {
            if (input.now - summary.lastObservedAt > input.windowMs) continue
        }

        const due = dueKeys.has(summary.key)
        const status = statusFor(summary, due)
        counts[status]++

        if (!isActiveWeakness(summary, due)) continue

        const recentFailures = Math.max(0, summary.recent.attempts - summary.recent.successes)

        active.push({
            key: summary.key,
            kind: summary.kind,
            skill: skillOf(summary),
            status,
            priority: priorityFor(summary, due, input.now),
            independentSuccesses: summary.independentSuccesses,
            assistedSuccesses: summary.assistedSuccesses,
            recentFailures,
            lastObservedAt: summary.lastObservedAt,
            due,
            suggestedMode: suggestedMode(summary),
            reason: reasonFor(status, recentFailures, due, summary),
            noAnswers: summary.help.noAnswer,
            assistance: nextAssistance(summary),
        })
    }

    active.sort((a, b) => b.priority - a.priority || (b.lastObservedAt ?? 0) - (a.lastObservedAt ?? 0) || a.key.localeCompare(b.key))

    return { active, counts }
}

function reasonFor(status: RecoveryStatus, recentFailures: number, due: boolean, summary: ItemSummary): string {
    if (due) return 'Due for spaced review.'
    if (summary.help.noAnswer > 0 && summary.independentSuccesses === 0) return 'You said “I don’t know” here — you’ll be shown how to say it, then asked to try yourself.'
    if (recentFailures > 0) return `${recentFailures} recent miss${recentFailures === 1 ? '' : 'es'}; needs independent retrieval in a new context.`
    if (summary.contradicted) return 'Recent attempts contradict earlier success; re-practise to reconfirm.'
    if (summary.assistedSuccesses > 0 && summary.independentSuccesses === 0) return 'Only succeeded with help so far; practise unaided.'
    if (status === 'identified') return 'Seen but not yet practised.'
    return 'Still building toward independent mastery.'
}

export { isMastered }
