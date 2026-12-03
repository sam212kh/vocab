import { describe, expect, it } from 'vitest'

import { computeOverallPlacement } from './adaptivePlacement'
import type { AssessedSkillEstimate } from '../types/skillProfile'

const estimate = (level: AssessedSkillEstimate['level'], status: AssessedSkillEstimate['status'] = 'assessed'): AssessedSkillEstimate => ({
    level, status, confidence: 0.8, evidenceQuality: 'good', recordedAt: 1, assessmentId: 'a', notes: [],
})

describe('adaptive placement policy', () => {
    it('uses the weakest assessed skill instead of averaging', () => {
        const result = computeOverallPlacement({ vocabulary: estimate('B2'), grammar: estimate('A2'), reading: estimate('B1') })
        expect(result.level).toBe('A2')
        expect(result.status).toBe('provisional')
    })

    it('does not invent a level when no evidence exists', () => {
        expect(computeOverallPlacement({}).status).toBe('not_assessed')
        expect(computeOverallPlacement({}).level).toBeNull()
    })
})
