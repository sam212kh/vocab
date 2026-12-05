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

    it('beginner start yields a genuine A1 path even when assessed at B2 (P0-4): the assessed level never expands the ceiling', () => {
        const path = buildPersonalizedPath({
            learningStart: start,
            skills: [{ skill: 'grammar', assessedLevel: 'B2' }],
            candidates: [
                { id: 'g-a1', skill: 'grammar', level: 'A1', title: 'A1', route: '/grammar' },
                { id: 'g-a2', skill: 'grammar', level: 'A2', title: 'A2', route: '/grammar', prerequisiteIds: ['g-a1'] },
                { id: 'g-b2', skill: 'grammar', level: 'B2', title: 'B2', route: '/grammar', prerequisiteIds: ['g-a1'] },
            ], completedIds: [], masteredIds: [],
        })
        // A1 start + one band of look-ahead → A1 and A2 only; B2 is NOT surfaced.
        expect(path.bySkill.grammar.map(item => item.level)).toEqual(['A1', 'A2'])
        expect(path.bySkill.grammar[0].status).toBe('next')
    })

    it('includes unknown-level (unclassified) content, ordered last, and never treats it as A1', () => {
        const path = buildPersonalizedPath({
            learningStart: { level: 'B1' as const, mode: 'manual' as const, chosenAt: 1 },
            skills: [{ skill: 'vocabulary' }],
            candidates: [
                { id: 'v-b1', skill: 'vocabulary', level: 'B1', title: 'B1', route: '/practice' },
                { id: 'v-unknown', skill: 'vocabulary', level: 'unknown', title: 'U', route: '/practice' },
                { id: 'v-a1', skill: 'vocabulary', level: 'A1', title: 'A1', route: '/practice' },
            ], completedIds: [], masteredIds: [],
        })
        const ids = path.bySkill.vocabulary.map(item => item.id)
        // A1 is below the B1 start and not alwaysEligible → excluded (not promoted).
        // unknown is included but ordered after the leveled B1 item.
        expect(ids).toEqual(['v-b1', 'v-unknown'])
    })

    it('a lower-level item marked alwaysEligible (due review / weakness) is not excluded by band', () => {
        const path = buildPersonalizedPath({
            learningStart: { level: 'B1' as const, mode: 'manual' as const, chosenAt: 1 },
            skills: [{ skill: 'vocabulary' }],
            candidates: [
                { id: 'v-a1-due', skill: 'vocabulary', level: 'A1', title: 'due', route: '/practice', alwaysEligible: true },
            ], completedIds: [], masteredIds: [],
        })
        expect(path.bySkill.vocabulary.map(item => item.id)).toEqual(['v-a1-due'])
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
