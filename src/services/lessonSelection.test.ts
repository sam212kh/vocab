import { describe, expect, it } from 'vitest'

import { selectInitialLesson } from './lessonSelection'
import { createDefaultSkillProfile } from '../types/skillProfile'

import type { SkillProfile } from '../types/skillProfile'
import type { LearningPosition } from '../stores/learningPosition'

function profileWith(overrides: Partial<SkillProfile['skills']['vocabulary']['current']>): SkillProfile {
    const profile = createDefaultSkillProfile()

    if (overrides) {
        profile.skills.vocabulary = {
            ...profile.skills.vocabulary,
            current: overrides as SkillProfile['skills']['vocabulary']['current'],
        }
    }

    return profile
}

const BOOKMARK: LearningPosition = {
    courseId: 'oxford-intermediate',
    lessonId: 'oxford-intermediate-07',
    title: 'Unit 7',
    index: 3,
    total: 10,
    updatedAt: Date.now(),
}

describe('selectInitialLesson', () => {
    it('an existing bookmark always wins, regardless of profile state', () => {
        const decision = selectInitialLesson({
            lastPosition: BOOKMARK,
            skillProfile: createDefaultSkillProfile(),
            selfReportedLevel: null,
        })

        expect(decision.kind).toBe('resume')
        expect(decision.route).toBe('/courses/oxford-intermediate/lessons/oxford-intermediate-07?w=4')
        expect(decision.confidence).toBe('verified')
    })

    it('a verified placement result picks the matching course band and is disclosed as verified', () => {
        const decision = selectInitialLesson({
            lastPosition: null,
            skillProfile: profileWith({ level: 'B2', source: 'verified', confidence: 0.7, recordedAt: Date.now() }),
            selfReportedLevel: null,
        })

        expect(decision.kind).toBe('placement-verified')
        expect(decision.route).toBe('/courses/oxford-intermediate')
        expect(decision.confidence).toBe('verified')
        expect(decision.reason).toContain('placement test verified')
    })

    it('a self-reported-only level still picks a course, but is disclosed as an estimate, not a fact', () => {
        const decision = selectInitialLesson({
            lastPosition: null,
            skillProfile: createDefaultSkillProfile(),
            selfReportedLevel: 'A1',
        })

        expect(decision.kind).toBe('self-reported-estimate')
        expect(decision.route).toBe('/courses/oxford-elementary')
        expect(decision.confidence).toBe('estimated')
        expect(decision.reason).toContain('not verified')
    })

    it('self-reported-only NEVER overrides an available verified estimate', () => {
        const decision = selectInitialLesson({
            lastPosition: null,
            skillProfile: profileWith({ level: 'C1', source: 'verified', confidence: 0.8, recordedAt: Date.now() }),
            selfReportedLevel: 'A1',
        })

        expect(decision.kind).toBe('placement-verified')
        expect(decision.route).toBe('/courses/oxford-upper-advanced')
    })

    it('an observed (not verified, not self-reported) estimate is NOT treated as verified placement', () => {
        const decision = selectInitialLesson({
            lastPosition: null,
            skillProfile: profileWith({ level: 'C1', source: 'observed', confidence: 0.6, recordedAt: Date.now() }),
            selfReportedLevel: 'A1',
        })

        expect(decision.kind).toBe('self-reported-estimate')
        expect(decision.route).toBe('/courses/oxford-elementary')
    })

    it('no bookmark, no verified estimate, and an explicit "I\'m not sure" (null) gets a choice, never a guess', () => {
        const decision = selectInitialLesson({
            lastPosition: null,
            skillProfile: createDefaultSkillProfile(),
            selfReportedLevel: null,
        })

        expect(decision.kind).toBe('choice-needed')
        expect(decision.route).toBe('/lessons')
        expect(decision.confidence).toBe('unknown')
    })

    it('never silently resolves to the old hardcoded oxford-elementary-01 unit-1 route', () => {
        const scenarios = [
            { lastPosition: null, skillProfile: createDefaultSkillProfile(), selfReportedLevel: null },
            { lastPosition: null, skillProfile: createDefaultSkillProfile(), selfReportedLevel: 'C2' as const },
            { lastPosition: null, skillProfile: profileWith({ level: 'A1', source: 'verified', confidence: 0.9, recordedAt: Date.now() }), selfReportedLevel: 'C2' as const },
        ]

        for (const scenario of scenarios) {
            expect(selectInitialLesson(scenario).route).not.toBe('/courses/oxford-elementary/lessons/oxford-elementary-01')
        }
    })
})
