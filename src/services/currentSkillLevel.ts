import { CEFR_LEVELS } from '../types/cefr'
import type { CefrLevel } from '../types/cefr'
import { SKILL_NAMES } from '../types/skillProfile'
import type { ObservedSkillEstimate, SkillName } from '../types/skillProfile'
import type { GapDimension, SkillGapReport } from '../types/skillGap'

/**
 * The evidence → current-skill-level projection (three-level model, part C).
 *
 * PURE and deterministic: given the already-computed skill-gap report and the
 * assessed levels, it returns one evidence-derived level per skill. It owns no
 * store and reads no clock beyond the `now` passed in, so the same input always
 * yields the same output and it is trivially testable.
 *
 * Honesty rules (these are the whole point):
 *  - The assessed level is the ONLY absolute CEFR signal we have. Independent
 *    evidence can CONFIRM it or LOWER it (a weakness / regression), but nothing
 *    here can raise a level above what was assessed, and a self-report or a
 *    lesson completion contributes nothing.
 *  - With no assessed anchor and no sufficient evidence → level null,
 *    not_assessed. With evidence but no anchor → level null, provisional, with
 *    a reason — we refuse to invent an absolute CEFR band out of accuracy alone.
 *  - `level: null` is a first-class outcome. A1 is NEVER a default.
 *  - Confidence is bounded [0.2, 0.8] and reported independently of the level.
 */

const SKILL_DIMENSIONS: Record<SkillName, GapDimension[]> = {
    vocabulary: ['vocabRecognition', 'vocabRecall'],
    grammar: ['grammarAccuracy', 'sentenceConstruction'],
    reading: ['reading'],
    listening: ['listening'],
    writing: ['writing', 'naturalExpression'],
    speaking: ['speakingFluency', 'naturalExpression'],
}

const MAX_CONFIDENCE = 0.8
const MIN_CONFIDENCE = 0.2

export interface CurrentLevelInput {
    gaps: SkillGapReport
    /** Latest assessed level per skill; null when a skill was not placed. */
    assessed: Partial<Record<SkillName, CefrLevel | null>>
    now: number
}

function rank(level: CefrLevel): number {
    return CEFR_LEVELS.indexOf(level)
}

function lowerBand(level: CefrLevel): CefrLevel {
    return CEFR_LEVELS[Math.max(0, rank(level) - 1)]
}

/** Bounded confidence from observation volume and spread — independent of the band. */
function confidenceFor(observations: number, distinctDays: number, lowered: boolean): number {
    let confidence = 0.4
    if (observations >= 12) confidence += 0.15
    if (observations >= 24) confidence += 0.1
    if (distinctDays >= 3) confidence += 0.1
    if (lowered) confidence -= 0.1
    return Math.min(MAX_CONFIDENCE, Math.max(MIN_CONFIDENCE, Number(confidence.toFixed(2))))
}

export function deriveSkillLevel(
    skill: SkillName,
    input: CurrentLevelInput,
): ObservedSkillEstimate {
    const dimensions = SKILL_DIMENSIONS[skill]
    const rows = input.gaps.dimensions.filter(row => dimensions.includes(row.dimension))

    const observations = rows.reduce((sum, row) => sum + row.observations, 0)
    const distinctDays = rows.reduce((max, row) => Math.max(max, row.distinctDays), 0)
    const basis = dimensions.map(dimension => {
        const row = rows.find(entry => entry.dimension === dimension)
        return { dimension, estimate: row?.estimate ?? null, observations: row?.observations ?? 0 }
    })

    const sufficientRows = rows.filter(row => row.classification !== 'insufficient')
    const sufficient = sufficientRows.length > 0
    const anchor = input.assessed[skill] ?? null

    const base = { observations, distinctDays, derivedAt: input.now, basis }

    if (!anchor) {
        if (!sufficient) {
            return {
                ...base,
                level: null,
                confidence: 0,
                status: 'not_assessed',
                reason: `No independent evidence yet for ${skill}; take the placement test or practice to build a profile.`,
            }
        }
        return {
            ...base,
            level: null,
            confidence: MIN_CONFIDENCE,
            status: 'provisional',
            reason: `${skill}: evidence is accumulating, but without a placement anchor a CEFR level can't be set honestly. Take the placement test.`,
        }
    }

    if (!sufficient) {
        return {
            ...base,
            level: anchor,
            confidence: Math.min(MAX_CONFIDENCE, Math.max(MIN_CONFIDENCE, 0.3)),
            status: 'provisional',
            reason: `Starting from your assessed ${anchor}; not enough independent ${skill} practice yet to confirm it.`,
        }
    }

    const weakRow = sufficientRows.find(row => row.classification === 'weakness')
    const allStrength = sufficientRows.every(row => row.classification === 'strength')

    if (weakRow) {
        const level = lowerBand(anchor)
        return {
            ...base,
            level,
            confidence: confidenceFor(observations, distinctDays, true),
            status: 'provisional',
            reason: `Independent evidence shows weakness in ${weakRow.dimension}, so current ${skill} reads below the assessed ${anchor}.`,
        }
    }

    if (allStrength) {
        return {
            ...base,
            level: anchor,
            confidence: confidenceFor(observations, distinctDays, false),
            status: 'assessed',
            reason: `Independent practice confirms ${skill} at ${anchor}.`,
        }
    }

    return {
        ...base,
        level: anchor,
        confidence: confidenceFor(observations, distinctDays, false),
        status: 'provisional',
        reason: `${skill} practice so far is consistent with the assessed ${anchor}.`,
    }
}

export function deriveCurrentSkillLevels(
    input: CurrentLevelInput,
): Record<SkillName, ObservedSkillEstimate> {
    const result = {} as Record<SkillName, ObservedSkillEstimate>
    for (const skill of SKILL_NAMES) result[skill] = deriveSkillLevel(skill, input)
    return result
}
