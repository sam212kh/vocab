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

    describe('learningStart', () => {
        it('starts unset — no path is forced to A1 by default', () => {
            const store = useSkillProfileStore()

            expect(store.profile.learningStart).toBeNull()
        })

        it('setLearningStart persists the chosen level, mode and timestamp', () => {
            const store = useSkillProfileStore()

            store.setLearningStart({ level: 'B2', mode: 'recommended', chosenAt: 1000 })

            expect(store.profile.learningStart).toEqual({ level: 'B2', mode: 'recommended', chosenAt: 1000 })
        })

        it('persists across store instances', () => {
            const first = useSkillProfileStore()
            first.setLearningStart({ level: 'B1', mode: 'manual', chosenAt: 2000 })

            setActivePinia(createPinia())
            const second = useSkillProfileStore()

            expect(second.profile.learningStart).toEqual({ level: 'B1', mode: 'manual', chosenAt: 2000 })
        })

        it('a later call overwrites the previous choice (last write wins — the view decides when to call it)', () => {
            const store = useSkillProfileStore()

            store.setLearningStart({ level: 'A2', mode: 'recommended', chosenAt: 1000 })
            store.setLearningStart({ level: 'B1', mode: 'manual', chosenAt: 2000 })

            expect(store.profile.learningStart).toEqual({ level: 'B1', mode: 'manual', chosenAt: 2000 })
        })

        it('setLearningStartForSkill tracks a per-skill override independent of the overall start', () => {
            const store = useSkillProfileStore()

            store.setLearningStart({ level: 'A2', mode: 'recommended', chosenAt: 1000 })
            store.setLearningStartForSkill('grammar', { level: 'B2', mode: 'manual', chosenAt: 3000 })

            expect(store.profile.learningStart?.level).toBe('A2')
            expect(store.profile.learningStartBySkill.grammar).toEqual({ level: 'B2', mode: 'manual', chosenAt: 3000 })
        })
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

        it('a self-report never overwrites a verified placement level in `current`', () => {
            const store = useSkillProfileStore()

            // Placement writes a verified current (as PlacementView does today).
            store.recordVerified('vocabulary', 'B2', 0.7, 'placement')
            expect(store.profile.skills.vocabulary.current?.source).toBe('verified')

            // A later self-report must NOT clobber the verified level...
            store.selfReportLevel('vocabulary', 'A1', { silent: true })
            expect(store.profile.skills.vocabulary.current?.level).toBe('B2')
            expect(store.profile.skills.vocabulary.current?.source).toBe('verified')

            // ...but it is still recorded, apart, as the learner's own guess.
            expect(store.profile.skills.vocabulary.selfReported?.level).toBe('A1')
            expect(store.profile.skills.vocabulary.selfReported?.source).toBe('self-reported')
        })

        it('applyObservedLevels writes `observed` and refreshes `current`, touching nothing else', () => {
            const store = useSkillProfileStore()
            store.recordAssessed('reading', {
                level: 'B1', confidence: 0.6, status: 'assessed', evidenceQuality: 'moderate',
                recordedAt: 1, assessmentId: 's1', notes: [],
            })

            store.applyObservedLevels({
                reading: {
                    level: 'A2', confidence: 0.5, status: 'provisional', observations: 10,
                    distinctDays: 3, derivedAt: 2, reason: 'weakness in reading', basis: [],
                },
            })

            expect(store.profile.skills.reading.observed?.level).toBe('A2')
            expect(store.profile.skills.reading.current?.level).toBe('A2')
            expect(store.profile.skills.reading.current?.source).toBe('observed')
            // assessed snapshot is untouched — the three concepts stay independent.
            expect(store.profile.skills.reading.assessed?.level).toBe('B1')
        })

        it('a null observed projection leaves the previous `current` untouched', () => {
            const store = useSkillProfileStore()
            store.recordVerified('grammar', 'B1', 0.6, 'placement')

            store.applyObservedLevels({
                grammar: {
                    level: null, confidence: 0, status: 'not_assessed', observations: 0,
                    distinctDays: 0, derivedAt: 2, reason: 'no evidence', basis: [],
                },
            })

            expect(store.profile.skills.grammar.observed?.level).toBeNull()
            expect(store.profile.skills.grammar.current?.level).toBe('B1')
        })

        it('migrates a v1 profile: verified current preserved, self-reported backfilled to selfReported, observed stays null', () => {
            localStorage.setItem(
                'english-upgrade-skill-profile',
                JSON.stringify({
                    __version: 1,
                    data: {
                        skills: {
                            vocabulary: {
                                skill: 'vocabulary',
                                current: { level: 'B2', source: 'verified', confidence: 0.7, recordedAt: 1 },
                                history: [],
                                strengths: [],
                                weaknesses: [],
                            },
                            speaking: {
                                skill: 'speaking',
                                current: { level: 'A2', source: 'self-reported', confidence: 0.3, recordedAt: 1 },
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

            expect(store.profile.skills.vocabulary.current?.level).toBe('B2')
            expect(store.profile.skills.vocabulary.observed).toBeNull()
            expect(store.profile.skills.vocabulary.selfReported).toBeNull()

            expect(store.profile.skills.speaking.current?.level).toBe('A2')
            expect(store.profile.skills.speaking.selfReported?.level).toBe('A2')
            expect(store.profile.skills.speaking.observed).toBeNull()

            expect(store.profile.learningStartBySkill).toEqual({})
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
