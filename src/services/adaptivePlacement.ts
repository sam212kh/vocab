import type { CefrLevel } from '../types/cefr'
import type { AssessedSkillEstimate, SkillName } from '../types/skillProfile'

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

export interface OverallPlacement {
    level: CefrLevel | null
    confidence: number
    status: 'not_assessed' | 'provisional' | 'assessed'
    notes: string[]
}

/**
 * Overall placement policy: never average skills. The overall level is bounded
 * by the weakest sufficiently assessed skill, while missing skills keep the
 * result provisional instead of being silently treated as strong.
 */
export function computeOverallPlacement(
    estimates: Partial<Record<SkillName, AssessedSkillEstimate | null>>,
): OverallPlacement {
    const values = Object.values(estimates).filter((value): value is AssessedSkillEstimate => value !== null && value !== undefined)
    const usable = values.filter(value => value.level && value.status !== 'not_assessed')
    const missing = 6 - usable.length
    if (!usable.length) return { level: null, confidence: 0.2, status: 'not_assessed', notes: ['No skill has sufficient placement evidence yet.'] }

    const weakest = usable.reduce((lowest, value) => LEVELS.indexOf(value.level!) < LEVELS.indexOf(lowest.level!) ? value : lowest)
    const confidence = Math.min(...usable.map(value => value.confidence))
    const status = missing > 0 || usable.some(value => value.status === 'provisional') ? 'provisional' : 'assessed'
    const notes = missing > 0 ? [`${missing} skill${missing === 1 ? '' : 's'} still need independent placement evidence.`] : []
    notes.push('Overall level is bounded by the weakest sufficiently assessed skill; it is not an arithmetic average or certification.')
    return { level: weakest.level, confidence: Number(confidence.toFixed(2)), status, notes }
}

export { LEVELS }
