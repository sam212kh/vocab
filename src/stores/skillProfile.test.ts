import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useSkillProfileStore } from './skillProfile'
import { SKILL_NAMES } from '../types/skillProfile'

beforeEach(() => {
    setActivePinia(createPinia())
})

describe('skillProfile store', () => {
    it('starts with every skill unassessed — no invented scores', () => {
        const store = useSkillProfileStore()

        for (const skill of SKILL_NAMES) {
            expect(store.profile.skills[skill].current).toBeNull()
            expect(store.profile.skills[skill].history).toEqual([])
        }
    })

    it('self-reporting one skill does not change any other skill', () => {
        const store = useSkillProfileStore()

        store.selfReportLevel('speaking', 'B2')

        expect(store.profile.skills.speaking.current?.level).toBe('B2')
        expect(store.profile.skills.speaking.current?.source).toBe('self-reported')

        for (const skill of SKILL_NAMES) {
            if (skill === 'speaking') continue
            expect(store.profile.skills[skill].current).toBeNull()
        }
    })

    it('skills can independently hold different CEFR levels', () => {
        const store = useSkillProfileStore()

        store.selfReportLevel('vocabulary', 'B2')
        store.selfReportLevel('speaking', 'A2')
        store.selfReportLevel('writing', 'C1')

        expect(store.profile.skills.vocabulary.current?.level).toBe('B2')
        expect(store.profile.skills.speaking.current?.level).toBe('A2')
        expect(store.profile.skills.writing.current?.level).toBe('C1')
    })

    it('records every self-report in that skill\'s history', () => {
        const store = useSkillProfileStore()

        store.selfReportLevel('listening', 'A2')
        store.selfReportLevel('listening', 'B1')

        expect(store.profile.skills.listening.history).toHaveLength(2)
        expect(store.profile.skills.listening.current?.level).toBe('B1')
    })

    it('persists across store instances', () => {
        const first = useSkillProfileStore()
        first.selfReportLevel('reading', 'B2')

        setActivePinia(createPinia())
        const second = useSkillProfileStore()

        expect(second.profile.skills.reading.current?.level).toBe('B2')
    })

    describe('contextual (everyday/professional) proficiency', () => {
        it('starts with both tracks explicitly unassessed — never invented from the general estimate', () => {
            const store = useSkillProfileStore()

            expect(store.profile.skills.speaking.contexts.everyday).toBeNull()
            expect(store.profile.skills.speaking.contexts.professional).toBeNull()
        })

        it('a context-tagged estimate writes ONLY that track, leaving `current` and the other track untouched', () => {
            const store = useSkillProfileStore()

            store.recordVerified('speaking', 'B2', 0.7, 'strong technical vocabulary', 'professional')

            expect(store.profile.skills.speaking.contexts.professional?.level).toBe('B2')
            expect(store.profile.skills.speaking.contexts.professional?.source).toBe('verified')
            expect(store.profile.skills.speaking.contexts.everyday).toBeNull()
            expect(store.profile.skills.speaking.current).toBeNull()
        })

        it('strong professional speaking does not imply strong everyday speaking, or vice versa', () => {
            const store = useSkillProfileStore()

            store.recordVerified('speaking', 'C1', 0.8, undefined, 'professional')
            store.recordVerified('speaking', 'A2', 0.5, undefined, 'everyday')

            expect(store.profile.skills.speaking.contexts.professional?.level).toBe('C1')
            expect(store.profile.skills.speaking.contexts.everyday?.level).toBe('A2')
        })

        it('calling without a context keeps writing the general estimate exactly as before contexts existed', () => {
            const store = useSkillProfileStore()

            store.selfReportLevel('vocabulary', 'B1')

            expect(store.profile.skills.vocabulary.current?.level).toBe('B1')
            expect(store.profile.skills.vocabulary.contexts.everyday).toBeNull()
            expect(store.profile.skills.vocabulary.contexts.professional).toBeNull()
        })

        it('migrates a legacy stored profile (no contexts field at all) to explicit nulls, not zeros', () => {
            localStorage.setItem(
                'english-upgrade-skill-profile',
                JSON.stringify({
                    __version: 1,
                    data: {
                        skills: {
                            speaking: {
                                skill: 'speaking',
                                current: { level: 'B1', source: 'self-reported', confidence: 0.3, recordedAt: 1 },
                                history: [],
                                strengths: [],
                                weaknesses: [],
                            },
                        },
                        createdAt: 1,
                        updatedAt: 1,
                    },
                })
            )

            const store = useSkillProfileStore()

            expect(store.profile.skills.speaking.current?.level).toBe('B1')
            expect(store.profile.skills.speaking.contexts.everyday).toBeNull()
            expect(store.profile.skills.speaking.contexts.professional).toBeNull()
            expect(store.profile.skills.vocabulary.contexts.everyday).toBeNull()
        })
    })
})
