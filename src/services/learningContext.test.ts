import { describe, expect, it } from 'vitest'

import { contextFromDomainTags } from './learningContext'

describe('contextFromDomainTags', () => {
    it('classifies general/travel content as everyday', () => {
        expect(contextFromDomainTags(['general'])).toBe('everyday')
        expect(contextFromDomainTags(['travel'])).toBe('everyday')
    })

    it('classifies business/technical/academic content as professional', () => {
        expect(contextFromDomainTags(['business'])).toBe('professional')
        expect(contextFromDomainTags(['technical'])).toBe('professional')
        expect(contextFromDomainTags(['academic'])).toBe('professional')
    })

    it('never classifies professional merely because tags are present alongside general ones — mixed tags are unknown', () => {
        expect(contextFromDomainTags(['general', 'business', 'technical'])).toBeNull()
    })

    it('untagged or empty content is unknown, not defaulted to everyday', () => {
        expect(contextFromDomainTags(undefined)).toBeNull()
        expect(contextFromDomainTags([])).toBeNull()
    })
})
