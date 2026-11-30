import { describe, expect, it } from 'vitest'

import { buildReadingLessonPlan } from './readingCurriculum'

describe('reading curriculum', () => {
    it('teaches contextual vocabulary before a reading practice sequence', () => {
        const plan = buildReadingLessonPlan({
            id: 'remote-work', title: 'Remote Work', kind: 'article', cefrLevel: 'B1',
            learningObjectives: [{ id: 'vocab', text: 'Understand vocabulary in context' }], file: 'remote-work.json',
        }, [{ comprehensionKind: 'main-idea' }, { comprehensionKind: 'vocabulary-in-context' }])

        expect(plan.strategy).toBe('contextual-vocabulary')
        expect(plan.objectiveIds).toEqual(['vocab'])
        expect(plan.stages.indexOf('strategy')).toBeLessThan(plan.stages.indexOf('guided'))
    })

    it('uses detail as a safe fallback for a passage without specialised question kinds', () => {
        const plan = buildReadingLessonPlan({ id: 'message', title: 'Message', kind: 'passage', file: 'message.json' }, [])
        expect(plan.strategy).toBe('detail')
    })
})
