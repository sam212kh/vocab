import { describe, expect, it } from 'vitest'

import { buildPersonalizedPath } from './personalizedPath'

const start = { level: 'A1' as const, mode: 'beginner' as const, chosenAt: 1 }

describe('personalized path', () => {
    it('keeps six skill levels independent', () => {
        const path = buildPersonalizedPath({
            learningStart: { ...start, level: 'A2' },
            skills: [
                { skill: 'vocabulary', assessedLevel: 'B1' },
                { skill: 'grammar', assessedLevel: 'A2' },
                { skill: 'speaking', assessedLevel: 'A1' },
            ],
            candidates: [
                { id: 'v-b1', skill: 'vocabulary', level: 'B1', title: 'V', route: '/practice' },
                { id: 'g-a2', skill: 'grammar', level: 'A2', title: 'G', route: '/grammar' },
                { id: 's-a1', skill: 'speaking', level: 'A1', title: 'S', route: '/guided-speaking' },
            ], completedIds: [], masteredIds: [],
        })
        expect(path.bySkill.vocabulary[0].level).toBe('B1')
        expect(path.bySkill.grammar[0].level).toBe('A2')
        expect(path.bySkill.speaking).toHaveLength(0) // below the selected A2 start is not silently unlocked
    })

    it('supports beginner start despite a higher assessed level', () => {
        const path = buildPersonalizedPath({
            learningStart: start,
            skills: [{ skill: 'grammar', assessedLevel: 'B2' }],
            candidates: [
                { id: 'g-a1', skill: 'grammar', level: 'A1', title: 'A1', route: '/grammar' },
                { id: 'g-b2', skill: 'grammar', level: 'B2', title: 'B2', route: '/grammar', prerequisiteIds: ['g-a1'] },
            ], completedIds: [], masteredIds: [],
        })
        expect(path.bySkill.grammar.map(item => item.level)).toEqual(['A1', 'B2'])
        expect(path.bySkill.grammar[0].status).toBe('next')
        expect(path.bySkill.grammar[1].status).toBe('locked')
    })

    it('does not requeue completed prerequisites', () => {
        const path = buildPersonalizedPath({
            learningStart: start,
            skills: [{ skill: 'grammar', assessedLevel: 'A2' }],
            candidates: [
                { id: 'g-a1', skill: 'grammar', level: 'A1', title: 'A1', route: '/grammar' },
                { id: 'g-a2', skill: 'grammar', level: 'A2', title: 'A2', route: '/grammar', prerequisiteIds: ['g-a1'] },
            ], completedIds: ['g-a1'], masteredIds: [],
        })
        expect(path.next.map(item => item.id)).toEqual(['g-a2'])
    })
})
