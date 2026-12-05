import type { CefrLevel } from './cefr'

export type SkillName =
    | 'vocabulary'
    | 'grammar'
    | 'listening'
    | 'speaking'
    | 'reading'
    | 'writing'

export const SKILL_NAMES: SkillName[] = [
    'vocabulary',
    'grammar',
    'listening',
    'speaking',
    'reading',
    'writing',
]

/**
 * Distinguishes HOW a proficiency estimate was produced, since these carry
 * very different weight:
 * - self-reported: the learner's own guess. Low confidence by convention.
 * - observed: inferred from exercise performance over multiple activities
 *   (not a single quiz). Still not a certified result.
 * - verified: produced by an actual placement/skill assessment module.
 *   None exists yet in this phase — reserved for later.
 */
export type ProficiencySource = 'self-reported' | 'observed' | 'verified'

export type AssessmentStatus = 'not_assessed' | 'provisional' | 'assessed'

/** Immutable snapshot from a placement/skill-check attempt. */
export interface AssessedSkillEstimate {
    level: CefrLevel | null
    confidence: number
    status: AssessmentStatus
    evidenceQuality: 'insufficient' | 'low' | 'moderate' | 'good'
    recordedAt: number
    assessmentId: string
    notes: string[]
}

export interface LearningStartSelection {
    level: CefrLevel
    mode: 'recommended' | 'beginner' | 'manual'
    chosenAt: number
}

/**
 * Evidence-derived CURRENT skill level — the third independent concept of the
 * three-level model (assessed / learning-start / current). Produced ONLY by
 * the pure projection in services/currentSkillLevel.ts from the learning
 * evidence ledger + skill-gap report. It is anchored on the assessed level
 * (the only absolute CEFR signal) and may be confirmed or lowered by
 * independent evidence, but a self-report or a lesson completion can never
 * raise it. `level: null` means genuinely not derivable yet — never A1 by
 * default.
 */
export interface ObservedSkillEstimate {
    level: CefrLevel | null
    /** 0..1, capped; reported independently of the level. */
    confidence: number
    status: AssessmentStatus
    /** Independent, verified observations behind this estimate. */
    observations: number
    distinctDays: number
    derivedAt: number
    /** Plain-language reason — always states the evidence it rests on. */
    reason: string
    /** The gap dimensions that produced it (provenance, not prose). */
    basis: { dimension: string; estimate: number | null; observations: number }[]
}

/**
 * The two learning tracks (Sprint 1 of the dual-track plan). This is a
 * SEPARATE axis from skill (vocabulary/speaking/etc) — a learner can be
 * strong at everyday speaking and have unknown professional speaking, or
 * vice versa. Assigned to content/evidence by what the SOURCE material is
 * about (domain tags), never by the learner's stated goal — wanting a
 * professional-English outcome doesn't make generic practice "professional".
 */
export type LearningContext = 'everyday' | 'professional'

export const LEARNING_CONTEXTS: LearningContext[] = ['everyday', 'professional']

export interface ProficiencyEstimate {
    level: CefrLevel
    source: ProficiencySource
    /** 0-1. Self-reported estimates are always low confidence by convention. */
    confidence: number
    recordedAt: number
}

export interface AssessmentResult {
    skill: SkillName
    level: CefrLevel
    source: ProficiencySource
    confidence: number
    recordedAt: number
    notes?: string
    /** Which track this estimate belongs to; absent = the general (untracked) estimate. */
    context?: LearningContext
}

export interface SkillState {
    skill: SkillName
    /**
     * Derived "best available" read, kept for existing consumers. Precedence:
     * a verified placement result or an evidence-derived observed estimate is
     * never overwritten by a self-report (enforced in the store). Prefer the
     * explicit `assessed` / `observed` / `selfReported` fields for new code.
     * null means genuinely not yet known in any way — never invented.
     */
    current: ProficiencyEstimate | null
    /** Latest placement estimate. This is never overwritten by learning progress. */
    assessed: AssessedSkillEstimate | null
    /** Evidence-derived current level (three-level model). null until derivable. */
    observed: ObservedSkillEstimate | null
    /** The learner's own guess. Kept apart so it can never masquerade as evidence. */
    selfReported: ProficiencyEstimate | null
    /**
     * Per-track estimates. null means genuinely not yet assessed FOR THAT
     * TRACK — never inherited from `current` or from the other track, and
     * never invented from the learner's goals. A learner with strong
     * `current`/vocabulary but `contexts.professional === null` must still
     * be read as "professional vocabulary unknown", not "assumed strong".
     */
    contexts: Record<LearningContext, ProficiencyEstimate | null>
    history: AssessmentResult[]
    strengths: string[]
    weaknesses: string[]
}

export interface SkillProfile {
    skills: Record<SkillName, SkillState>
    /** Independent learner-selected starting point for path generation. */
    learningStart: LearningStartSelection | null
    /** Optional per-skill override of the global learning start (empty by default). */
    learningStartBySkill: Partial<Record<SkillName, LearningStartSelection>>
    /** Overall placement summary; individual skill snapshots remain authoritative. */
    assessedOverall: AssessedSkillEstimate | null
    createdAt: number
    updatedAt: number
}

function emptyContexts(): Record<LearningContext, ProficiencyEstimate | null> {
    return { everyday: null, professional: null }
}

export function createDefaultSkillProfile(now = Date.now()): SkillProfile {
    const skills = {} as Record<SkillName, SkillState>

    for (const skill of SKILL_NAMES) {
        skills[skill] = {
            skill,
            current: null,
            assessed: null,
            observed: null,
            selfReported: null,
            contexts: emptyContexts(),
            history: [],
            strengths: [],
            weaknesses: [],
        }
    }

    return {
        skills,
        learningStart: null,
        learningStartBySkill: {},
        assessedOverall: null,
        createdAt: now,
        updatedAt: now,
    }
}
