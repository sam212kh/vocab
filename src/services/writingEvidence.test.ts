import { describe, expect, it } from 'vitest'

import { writingEvidenceInput } from './writingEvidence'

describe('writing evidence mapping', () => {
    it('records a guided attempt as assisted and unverified', () => {
        expect(writingEvidenceInput('email-1', true, ['structure'], 'deterministic', 10)).toMatchObject({
            key: 'exercise:email-1', mode: 'production', independent: false, verified: false, skill: 'writing', at: 10,
        })
    })

    it('records an unaided AI-evaluated response as independently verified', () => {
        expect(writingEvidenceInput('email-1', true, [], 'ai-verified', 20)).toMatchObject({
            key: 'exercise:email-1', independent: true, verified: true, q: 'correct', at: 20,
        })
    })
})
