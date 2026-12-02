import { conceptKey, lexKey } from './evidenceBridge'

import { LAB_UNDERSTANDING_LEVELS } from '../types/engineeringLab'

import type { EvidenceEntry, ItemSummary } from '../types/evidence'
import type { LabDimensionId, LabDimensionStatus, LabDimensionSummary, LabUnderstanding } from '../types/engineeringLab'

/**
 * Derived read-model (nothing stored, nothing hardcoded): the learner's nine Lab dimensions and
 * the five-level understanding of each technical concept, computed from ledger summaries.
 * A dimension with no independent, verified evidence is `unknown` — never assumed.
 */

type SummaryLookup = (key: string) => ItemSummary | null

const qualifying = (entry: EvidenceEntry, mode: EvidenceEntry['mode']) =>
    entry.mode === mode && entry.ok === true && entry.independent && entry.verified

/** Exact match. The concept ladder needs this: each level must be evidenced on its own. */
const hasQualifying = (summary: ItemSummary | null, mode: EvidenceEntry['mode']) =>
    !!summary?.history.some(entry => qualifying(entry, mode))

/**
 * Difficulty order of the evidence modes. A dimension asks "has the learner demonstrated at
 * least this much?", so work at a HARDER mode counts: defending a decision under challenge
 * (application) is not a failure to explain something unprompted (production).
 *
 * The concept ladder deliberately does NOT use this — there, a higher level must never
 * back-fill a lower one, because the lower one was never actually observed.
 */
const MODE_RANK: Record<EvidenceEntry['mode'], number> = {
    view: 0,
    recognition: 1,
    recall: 2,
    production: 3,
    application: 4,
}

const meetsTarget = (summary: ItemSummary | null, target: EvidenceEntry['mode']) =>
    !!summary?.history.some(
        entry => entry.ok === true && entry.independent && entry.verified && MODE_RANK[entry.mode] >= MODE_RANK[target],
    )

/** Per-concept ladder. Each level requires its OWN evidence. */
export function conceptUnderstanding(conceptId: string, terms: string[], summaryFor: SummaryLookup): LabUnderstanding {
    const concept = summaryFor(conceptKey(conceptId))
    const lexes = terms.map(term => summaryFor(lexKey(term)))

    const assisted = !!concept?.history.some(entry => entry.mode === 'production' && entry.ok === true && !entry.independent && entry.verified)

    return {
        understands: hasQualifying(concept, 'recognition') || hasQualifying(concept, 'recall'),
        'recognizes-terminology': lexes.some(summary => hasQualifying(summary, 'recognition')),
        'explains-with-help': assisted,
        'explains-independently': hasQualifying(concept, 'production'),
        'defends-decision': hasQualifying(concept, 'application'),
    }
}

export function highestUnderstandingLevel(understanding: LabUnderstanding) {
    let highest: (typeof LAB_UNDERSTANDING_LEVELS)[number] | null = null

    for (const level of LAB_UNDERSTANDING_LEVELS) if (understanding[level]) highest = level

    return highest
}

export interface DimensionInput {
    id: LabDimensionId
    /** Ledger keys of the items that belong to this dimension. */
    keys: string[]
    /** MINIMUM evidence mode that counts as "demonstrated". Harder modes count too. */
    target: EvidenceEntry['mode']
}

export function summarizeDimension(input: DimensionInput, summaryFor: SummaryLookup): LabDimensionSummary {
    let touched = 0
    let demonstrated = 0

    for (const key of input.keys) {
        const summary = summaryFor(key)

        if (!summary || summary.evidenceCount === 0) continue

        touched++
        if (meetsTarget(summary, input.target)) demonstrated++
    }

    return { id: input.id, status: statusFor(demonstrated, touched), demonstrated, touched }
}

/** Established needs repeated demonstrations; one lucky success is only emerging. */
function statusFor(demonstrated: number, touched: number): LabDimensionStatus {
    if (demonstrated === 0) return 'unknown'

    return demonstrated >= 3 && demonstrated / Math.max(touched, 1) >= 0.5 ? 'established' : 'emerging'
}
