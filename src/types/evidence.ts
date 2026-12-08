import type { SkillName } from './skillProfile'

/**
 * Learning Evidence Engine — types.
 *
 * Evidence is recorded per ITEM (a word, an expression, a grammar topic, a
 * sentence pattern) as compact entries. Everything a learner "knows" is
 * DERIVED from those entries by pure functions (services/evidenceEngine.ts);
 * nothing here stores a mastery verdict.
 */

/** What the learner actually did (not what they know). */
export type EvidenceMode = 'view' | 'recognition' | 'recall' | 'production' | 'application'

/** The ladder, lowest to highest. 'retained' is added on top when delayed evidence exists. */
export type EvidenceStage = 'exposed' | 'recognized' | 'recalled' | 'produced' | 'applied'

export type DerivedStage = EvidenceStage | 'retained'

export const EVIDENCE_STAGES: EvidenceStage[] = ['exposed', 'recognized', 'recalled', 'produced', 'applied']

export type ItemKind = 'word' | 'expression' | 'grammar' | 'pattern' | 'exercise' | 'objective' | 'concept'

export interface EvidenceEntry {
    /** Timestamp (ms). */
    t: number
    mode: EvidenceMode
    /** null for a pure view. */
    ok: boolean | null
    /**
     * true only when the learner worked unaided: no hint, no shown correction,
     * no copied answer, no AI-written text. Assisted successes are recorded
     * but never count toward a stage or toward confidence.
     */
    independent: boolean
    /**
     * false when success was judged only by a shallow deterministic check
     * (length / keyword). Unverified successes never count toward a stage.
     */
    verified: boolean
    /** Where it happened: lesson id, scenario id, transfer-context id. Distinct contexts matter for production/application. */
    ctx?: string
    /** Skill the activity exercised, when known. */
    skill?: SkillName
    /**
     * Outcome label. `q: 'no-answer'` marks an "I don't know": the learner could not
     * produce anything unaided. It is a failed retrieval (never mastery), but is tallied
     * apart from a wrong answer so help can be scheduled rather than a correction shown.
     */
    q?: string
    /**
     * What help the learner used before answering. Absent = none. Kept on the entry so
     * hint-assisted and model-answer-assisted responses stay distinguishable (both are
     * non-independent; they are scheduled differently).
     */
    assistance?: EvidenceAssistance
}

/** The kind of help used for an answer. Only 'none' is independent. */
export type EvidenceAssistance = 'hint' | 'model'

/** Outcome label for an "I don't know" response. */
export const NO_ANSWER = 'no-answer'

/** True when the entry is an explicit "I don't know" rather than a wrong answer. */
export function isNoAnswer(entry: Pick<EvidenceEntry, 'q'>): boolean {
    return entry.q === NO_ANSWER
}

/** The five help-evidence categories, tracked separately. */
export type HelpEvidenceCategory = 'independent-correct' | 'incorrect' | 'hint-assisted' | 'model-assisted' | 'no-answer'

export interface ModeCounts {
    attempts: number
    independentSuccess: number
    assistedSuccess: number
    failures: number
    /** Subset of failures where the learner gave no answer ("I don't know"). */
    noAnswer: number
}

export interface ItemEvidence {
    key: string
    kind: ItemKind
    firstSeenAt: number
    lastAt: number
    /** Lifetime totals — survive the entry cap, so counts stay honest. */
    counts: Record<EvidenceMode, ModeCounts>
    /** Lifetime help-evidence split. Absent on items stored before it existed (derived from entries then). */
    help?: HelpEvidenceTally
    exposures: number
    /** Most recent entries, newest last (capped). */
    entries: EvidenceEntry[]
    /** Optional note for items migrated from legacy counters (not classified evidence). */
    legacy?: { correct: number; wrong: number }
}

export type EvidenceStrength = 'none' | 'insufficient' | 'emerging' | 'established'

export interface StageEvidence {
    satisfied: boolean
    /** Independent, verified successes that count toward this stage. */
    qualifyingSuccesses: number
    distinctDays: number
    distinctContexts: number
    /** What is still missing, in plain words (empty when satisfied). */
    missing: string[]
}

export interface ItemSummary {
    key: string
    kind: ItemKind
    /** Highest stage reached through an unbroken, contradiction-free ladder; null = nothing yet. */
    ladderStage: EvidenceStage | null
    /** ladderStage, upgraded to 'retained' when delayed independent evidence exists. */
    stage: DerivedStage | null
    stages: Record<EvidenceStage, StageEvidence>
    evidenceCount: number
    lastObservedAt: number | null
    firstSeenAt: number | null
    independentSuccesses: number
    assistedSuccesses: number
    unverifiedSuccesses: number
    /** Per-mode split of how attempts were produced — the five help-evidence categories. */
    help: HelpEvidenceTally
    /** 0..1, lower bound of a recency-weighted success estimate; 0 without independent evidence. */
    confidence: number
    strength: EvidenceStrength
    conflicting: boolean
    /** The ladder was lowered because recent independent attempts contradict it. */
    contradicted: boolean
    recent: { attempts: number; successes: number }
    historical: { attempts: number; successes: number }
    /** Longest gap (days) between the first independent recall-level success and a later independent success; null if none. */
    longestRetainedDays: number | null
    history: EvidenceEntry[]
}

export interface EvidenceInput {
    key: string
    kind: ItemKind
    mode: EvidenceMode
    ok: boolean | null
    independent?: boolean
    verified?: boolean
    ctx?: string
    skill?: SkillName
    q?: string
    assistance?: EvidenceAssistance
    at?: number
}

/** Lifetime counts of the five help-evidence categories (see HelpEvidenceCategory). */
export interface HelpEvidenceTally {
    independentCorrect: number
    incorrect: number
    hintAssisted: number
    modelAssisted: number
    noAnswer: number
}

/** Tallied per category; the tally is keyed by the camelCase form of each category. */
export type HelpTallyKey = 'independentCorrect' | 'incorrect' | 'hintAssisted' | 'modelAssisted' | 'noAnswer'

export const HELP_CATEGORY_KEY: Record<HelpEvidenceCategory, HelpTallyKey> = {
    'independent-correct': 'independentCorrect',
    incorrect: 'incorrect',
    'hint-assisted': 'hintAssisted',
    'model-assisted': 'modelAssisted',
    'no-answer': 'noAnswer',
}
