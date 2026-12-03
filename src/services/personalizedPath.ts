import type { CefrLevel } from '../types/cefr'
import type { LearningStartSelection, SkillName } from '../types/skillProfile'

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

export interface PathCandidate {
    id: string
    skill: SkillName
    level: CefrLevel
    title: string
    route: string
    prerequisiteIds?: string[]
}

export interface PathSkillInput {
    skill: SkillName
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

function targetFor(input: PathSkillInput, start: CefrLevel): number {
    return Math.max(rank(start), rank(input.assessedLevel ?? start), rank(input.currentLevel ?? start))
}

/** Pure, explainable six-track path selection. It never mutates progress or assessment history. */
export function buildPersonalizedPath(input: PersonalizedPathInput): PersonalizedPath {
    const completed = new Set(input.completedIds)
    const mastered = new Set(input.masteredIds)
    const bySkill = empty()
    const skillInputs = new Map(input.skills.map(item => [item.skill, item]))

    for (const skill of Object.keys(bySkill) as SkillName[]) {
        const skillInput = skillInputs.get(skill) ?? { skill }
        const floor = rank(input.learningStart.level)
        const ceiling = targetFor(skillInput, input.learningStart.level)
        const candidates = input.candidates
            .filter(item => item.skill === skill && rank(item.level) >= floor && rank(item.level) <= ceiling)
            .sort((a, b) => rank(a.level) - rank(b.level) || a.id.localeCompare(b.id))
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
