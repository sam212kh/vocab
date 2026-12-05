import type { CefrLevel } from '../types/cefr'
import type { LearningStartSelection, SkillName } from '../types/skillProfile'

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

/** 'unknown' = content whose CEFR level is not classified. NEVER treated as A1. */
export type CandidateLevel = CefrLevel | 'unknown'

export interface PathCandidate {
    id: string
    skill: SkillName
    level: CandidateLevel
    title: string
    route: string
    prerequisiteIds?: string[]
    /** Marks a candidate that should appear regardless of band (due review, weakness, prerequisite). */
    alwaysEligible?: boolean
}

/**
 * How many CEFR bands above the learning-start level the path may reach. The
 * ceiling is derived from the learner's CHOSEN start plus this look-ahead —
 * never from the assessed level — so choosing A1 genuinely yields an A1 path
 * even for a learner assessed at B2 (the P0-4 fix). One band of gentle
 * challenge above the start is intentional (gradual difficulty progression).
 */
const CEILING_LOOKAHEAD = 1

export interface PathSkillInput {
    skill: SkillName
    /** Retained for reason text / future ordering only — it NEVER expands the ceiling. */
    assessedLevel?: CefrLevel | null
    currentLevel?: CefrLevel | null
    weaknesses?: string[]
}

export interface PersonalizedPathInput {
    skills: PathSkillInput[]
    learningStart: LearningStartSelection
    candidates: PathCandidate[]
    completedIds: string[]
    masteredIds: string[]
}

export interface PersonalizedPathItem extends PathCandidate {
    reason: string
    status: 'next' | 'completed' | 'locked'
}

export interface PersonalizedPath {
    bySkill: Record<SkillName, PersonalizedPathItem[]>
    next: PersonalizedPathItem[]
}

const empty = (): Record<SkillName, PersonalizedPathItem[]> => ({
    vocabulary: [], grammar: [], reading: [], listening: [], speaking: [], writing: [],
})

function rank(level: CefrLevel): number { return LEVELS.indexOf(level) }

/** Within-band eligibility, driven ONLY by the learner's chosen start. */
function inBand(level: CandidateLevel, floor: number, ceiling: number): boolean {
    if (level === 'unknown') return false
    const r = rank(level)
    return r >= floor && r <= ceiling
}

/** Unknown-level candidates sort after leveled ones; leveled sort by band then id. */
function sortRank(level: CandidateLevel): number {
    return level === 'unknown' ? LEVELS.length : rank(level)
}

/** Pure, explainable six-track path selection. It never mutates progress or assessment history. */
export function buildPersonalizedPath(input: PersonalizedPathInput): PersonalizedPath {
    const completed = new Set(input.completedIds)
    const mastered = new Set(input.masteredIds)
    const bySkill = empty()
    const skillInputs = new Map(input.skills.map(item => [item.skill, item]))

    const floor = rank(input.learningStart.level)
    const ceiling = Math.min(LEVELS.length - 1, floor + CEILING_LOOKAHEAD)

    for (const skill of Object.keys(bySkill) as SkillName[]) {
        const skillInput = skillInputs.get(skill) ?? { skill }
        /*
         * A candidate is selected when it sits within the chosen start band
         * (floor..ceiling), OR it is explicitly alwaysEligible (a due review,
         * a confirmed weakness, or a prerequisite — never excluded just for a
         * lower CEFR label), OR its level is unknown/unclassified (included so
         * the track is never silently empty, but NEVER treated as A1 and
         * always ordered last). The assessed level does not enter here.
         */
        const candidates = input.candidates
            .filter(item => item.skill === skill &&
                (item.alwaysEligible || item.level === 'unknown' || inBand(item.level, floor, ceiling)))
            .sort((a, b) => sortRank(a.level) - sortRank(b.level) || a.id.localeCompare(b.id))
        const available = new Set<string>()
        let nextAssigned = false

        for (const candidate of candidates) {
            const isDone = completed.has(candidate.id) || mastered.has(candidate.id)
            const prerequisites = candidate.prerequisiteIds ?? []
            const unlocked = prerequisites.every(id => completed.has(id) || mastered.has(id) || available.has(id))
            const item: PersonalizedPathItem = {
                ...candidate,
                reason: skillInput.weaknesses?.length
                    ? `Targets ${skillInput.weaknesses[0]} in your ${skill} evidence.`
                    : candidate.level === 'unknown'
                        ? `Builds ${skill}; this content isn't CEFR-classified yet, so it's offered after leveled work.`
                        : `Builds ${skill} from ${candidate.level} content while respecting prerequisites.`,
                status: isDone ? 'completed' : unlocked && !nextAssigned ? 'next' : unlocked ? 'locked' : 'locked',
            }
            bySkill[skill].push(item)
            if (isDone || unlocked) available.add(candidate.id)
            if (!isDone && unlocked && !nextAssigned) nextAssigned = true
        }
    }

    const next = (Object.values(bySkill).flat() as PersonalizedPathItem[]).filter(item => item.status === 'next')
    return { bySkill, next }
}

export { LEVELS }
