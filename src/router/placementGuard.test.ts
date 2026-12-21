import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { hasValidPlacement } from './placementGuard'
import { useSkillProfileStore } from '../stores/skillProfile'

beforeEach(() => {
    setActivePinia(createPinia())
})

describe('hasValidPlacement (mandatory placement route guard)', () => {
    it('is false for a fresh learner with no assessment at all', async () => {
        expect(await hasValidPlacement()).toBe(false)
    })

    it('is false for the pre-fix trap state: overall assessed but level null and status not_assessed', async () => {
        useSkillProfileStore().recordAssessedOverall({
            level: null,
            confidence: 0.2,
            status: 'not_assessed',
            evidenceQuality: 'insufficient',
            recordedAt: Date.now(),
            assessmentId: 'session-1',
            notes: [],
        })

        expect(await hasValidPlacement()).toBe(false)
    })

    it('is true once a real level is placed, even with provisional status (the CEFR-engine fix path)', async () => {
        useSkillProfileStore().recordAssessedOverall({
            level: 'A1',
            confidence: 0.2,
            status: 'provisional',
            evidenceQuality: 'low',
            recordedAt: Date.now(),
            assessmentId: 'session-1',
            notes: [],
        })

        expect(await hasValidPlacement()).toBe(true)
    })

    it('is true once every placement skill is independently assessed', async () => {
        useSkillProfileStore().recordAssessedOverall({
            level: 'B1',
            confidence: 0.7,
            status: 'assessed',
            evidenceQuality: 'good',
            recordedAt: Date.now(),
            assessmentId: 'session-1',
            notes: [],
        })

        expect(await hasValidPlacement()).toBe(true)
    })
})
