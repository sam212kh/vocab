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
    /** null means genuinely not yet assessed in any way — never invented. */
    current: ProficiencyEstimate | null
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
            contexts: emptyContexts(),
            history: [],
            strengths: [],
            weaknesses: [],
        }
    }

    return { skills, createdAt: now, updatedAt: now }
}
