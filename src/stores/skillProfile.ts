import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createVersionedRepository } from '../persistence/versionedStorage'
import { useToastStore } from './toast'
import { CEFR_LEVELS } from '../types/cefr'
import type { CefrLevel } from '../types/cefr'

import {
    LEARNING_CONTEXTS,
    SKILL_NAMES,
    createDefaultSkillProfile,
} from '../types/skillProfile'

import type {
    LearningContext,
    ObservedSkillEstimate,
    ProficiencyEstimate,
    ProficiencySource,
    SkillName,
    SkillProfile,
    SkillState,
    AssessedSkillEstimate,
    LearningStartSelection,
} from '../types/skillProfile'

const STORAGE_KEY = 'english-upgrade-skill-profile'

/** v2 adds observed / selfReported / learningStartBySkill (three-level model). */
const STORAGE_VERSION = 2

const SELF_REPORTED_CONFIDENCE = 0.3

const repository = createVersionedRepository<SkillProfile>({
    key: STORAGE_KEY,
    version: STORAGE_VERSION,
    defaultValue: () => createDefaultSkillProfile(),
    migrate: migrateStoredSkillProfile,
})

export const useSkillProfileStore = defineStore(
    'skillProfile',
    () => {
        const { value: initialProfile } = repository.load()

        const profile = ref<SkillProfile>(initialProfile)

        /**
         * The learner's own guess for one skill. Always recorded as
         * self-reported / low confidence — never promoted to "observed" or
         * "verified" automatically. Skills are independent: calling this for
         * "speaking" has no effect on any other skill's level.
         */
        function selfReportLevel(
            skill: SkillName,
            level: CefrLevel,
            options: { silent?: boolean; context?: LearningContext } = {}
        ) {
            recordEstimate(skill, level, 'self-reported', SELF_REPORTED_CONFIDENCE, undefined, options.context)

            if (!options.silent) useToastStore().push(`${skill} updated to ${level} (self-reported).`, 'success')
        }

        /**
         * Reserved for future adaptive-learning phases: record a level
         * inferred from observed exercise performance across multiple
         * activities (not a single answer). Not called anywhere yet since
         * no module currently produces this signal — exists so Phase 6+
         * (error tracking / adaptive difficulty) has a real entry point
         * instead of needing a model change later.
         */
        function recordObserved(
            skill: SkillName,
            level: CefrLevel,
            confidence: number,
            notes?: string,
            context?: LearningContext
        ) {
            recordEstimate(skill, level, 'observed', confidence, notes, context)
        }

        /**
         * Reserved for a future real assessment/placement module.
         */
        function recordVerified(
            skill: SkillName,
            level: CefrLevel,
            confidence: number,
            notes?: string,
            context?: LearningContext
        ) {
            recordEstimate(skill, level, 'verified', confidence, notes, context)
        }

        /** Records placement evidence without changing the learner's current observed skill. */
        function recordAssessed(skill: SkillName, estimate: AssessedSkillEstimate) {
            const state = profile.value.skills[skill]
            const now = Date.now()
            profile.value = {
                ...profile.value,
                skills: { ...profile.value.skills, [skill]: { ...state, assessed: estimate } },
                updatedAt: now,
            }
            save()
        }

        function setLearningStart(selection: LearningStartSelection) {
            profile.value = { ...profile.value, learningStart: selection, updatedAt: Date.now() }
            save()
        }

        function setLearningStartForSkill(skill: SkillName, selection: LearningStartSelection) {
            profile.value = {
                ...profile.value,
                learningStartBySkill: { ...profile.value.learningStartBySkill, [skill]: selection },
                updatedAt: Date.now(),
            }
            save()
        }

        /**
         * Persist the evidence-derived current levels produced by the pure
         * projection (services/currentSkillLevel.ts). Writes ONLY `observed`;
         * it never touches `assessed`, `selfReported`, history, or any other
         * store. `current` is refreshed from the observed estimate when the
         * projection actually resolved a level, so the evolving level wins
         * over a stale placement/self-report read — but a null projection
         * leaves the previous `current` untouched (absence of evidence is not
         * evidence of regression).
         */
        function applyObservedLevels(byskill: Partial<Record<SkillName, ObservedSkillEstimate>>) {
            const now = Date.now()
            const skills = { ...profile.value.skills }

            for (const [skill, observed] of Object.entries(byskill) as [SkillName, ObservedSkillEstimate][]) {
                if (!observed) continue
                const state = skills[skill]
                const current: ProficiencyEstimate | null = observed.level
                    ? { level: observed.level, source: 'observed', confidence: observed.confidence, recordedAt: observed.derivedAt }
                    : state.current
                skills[skill] = { ...state, observed, current }
            }

            profile.value = { ...profile.value, skills, updatedAt: now }
            save()
        }

        function recordAssessedOverall(estimate: AssessedSkillEstimate) {
            profile.value = { ...profile.value, assessedOverall: estimate, updatedAt: Date.now() }
            save()
        }

        /**
         * `context` omitted → writes the general (untracked) estimate, exactly
         * as before contexts existed. `context` given → writes ONLY that
         * track's estimate; `current` and the other track are untouched, so a
         * professional-context result never bleeds into the everyday read (or
         * vice versa).
         */
        function recordEstimate(
            skill: SkillName,
            level: CefrLevel,
            source: ProficiencySource,
            confidence: number,
            notes?: string,
            context?: LearningContext
        ) {
            const now = Date.now()

            const state = profile.value.skills[skill]
            const estimate: ProficiencyEstimate = { level, source, confidence, recordedAt: now }

            const historyEntry = {
                ...state,
                history: [
                    ...state.history,
                    { skill, level, source, confidence, recordedAt: now, notes, ...(context ? { context } : {}) },
                ],
            }

            let nextState: SkillState

            if (context) {
                /* Context-tagged estimate writes ONLY that track. */
                nextState = { ...historyEntry, contexts: { ...state.contexts, [context]: estimate } }
            } else if (source === 'self-reported') {
                /*
                 * A self-report is the learner's own guess. Keep it apart in
                 * `selfReported`, and let it fill `current` ONLY when nothing
                 * stronger is there — a verified placement result or an
                 * evidence-derived observed estimate must never be overwritten
                 * by a guess (the state-ownership conflict the audit flagged).
                 */
                const canFillCurrent = state.current === null || state.current.source === 'self-reported'
                nextState = {
                    ...historyEntry,
                    selfReported: estimate,
                    ...(canFillCurrent ? { current: estimate } : {}),
                }
            } else {
                /* Observed / verified estimates are evidence and own `current`. */
                nextState = { ...historyEntry, current: estimate }
            }

            profile.value = {
                ...profile.value,
                skills: { ...profile.value.skills, [skill]: nextState },
                updatedAt: now,
            }

            save()
        }

        function setStrengthsAndWeaknesses(
            skill: SkillName,
            strengths: string[],
            weaknesses: string[]
        ) {
            const state = profile.value.skills[skill]

            profile.value = {
                ...profile.value,
                skills: {
                    ...profile.value.skills,
                    [skill]: { ...state, strengths, weaknesses },
                },
                updatedAt: Date.now(),
            }

            save()
        }

        function clear() {
            profile.value = createDefaultSkillProfile()
            save()
        }

        function save() {
            repository.save(profile.value)
        }

        return {
            profile,
            selfReportLevel,
            recordObserved,
            recordVerified,
            recordAssessed,
            setLearningStart,
            setLearningStartForSkill,
            applyObservedLevels,
            recordAssessedOverall,
            setStrengthsAndWeaknesses,
            clear,
        }
    }
)

function migrateStoredSkillProfile(
    raw: unknown,
    _storedVersion: number | null
): SkillProfile {
    const fallback = createDefaultSkillProfile()

    if (!raw || typeof raw !== 'object') {
        return fallback
    }

    const value = raw as Partial<SkillProfile>

    if (!value.skills || typeof value.skills !== 'object') {
        return fallback
    }

    const skills = { ...fallback.skills }

    for (const skill of SKILL_NAMES) {
        const stored = (value.skills as Record<string, unknown>)[skill]

        const sanitized = sanitizeSkillState(skill, stored)

        if (sanitized) {
            skills[skill] = sanitized
        }
    }

    return {
        skills,
        learningStart: sanitizeLearningStart(value.learningStart),
        learningStartBySkill: sanitizeLearningStartBySkill(value.learningStartBySkill),
        assessedOverall: sanitizeAssessed(value.assessedOverall),
        createdAt:
            typeof value.createdAt === 'number' && Number.isFinite(value.createdAt)
                ? value.createdAt
                : fallback.createdAt,
        updatedAt:
            typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
                ? value.updatedAt
                : fallback.updatedAt,
    }
}

function sanitizeSkillState(skill: SkillName, raw: unknown): SkillState | null {
    if (!raw || typeof raw !== 'object') {
        return null
    }

    const value = raw as Partial<SkillState>

    const current = sanitizeEstimate(value.current)

    /*
     * v1 → v2 backfill: v1 kept only `current`. A v1 self-reported `current`
     * is the learner's guess, so surface it in the new `selfReported` field
     * too; `observed` stays null because v1 stored no evidence-derived level
     * and absence of evidence must not become A1.
     */
    const selfReported = sanitizeEstimate(value.selfReported)
        ?? (current && current.source === 'self-reported' ? current : null)

    return {
        skill,
        current,
        assessed: sanitizeAssessed(value.assessed),
        observed: sanitizeObserved(value.observed),
        selfReported,
        contexts: sanitizeContexts(value.contexts),
        history: Array.isArray(value.history)
            ? value.history
                .map(sanitizeAssessmentResult(skill))
                .filter((item): item is SkillState['history'][number] => item !== null)
            : [],
        strengths: Array.isArray(value.strengths)
            ? value.strengths.filter((item): item is string => typeof item === 'string')
            : [],
        weaknesses: Array.isArray(value.weaknesses)
            ? value.weaknesses.filter((item): item is string => typeof item === 'string')
            : [],
    }
}

function sanitizeAssessed(raw: unknown): AssessedSkillEstimate | null {
    if (!raw || typeof raw !== 'object') return null
    const value = raw as Record<string, unknown>
    const status = value.status === 'assessed' || value.status === 'provisional' || value.status === 'not_assessed' ? value.status : null
    const evidenceQuality = value.evidenceQuality === 'insufficient' || value.evidenceQuality === 'low' || value.evidenceQuality === 'moderate' || value.evidenceQuality === 'good' ? value.evidenceQuality : null
    if (!status || !evidenceQuality || !isCefrLevel(value.level) && value.level !== null || typeof value.assessmentId !== 'string') return null
    return {
        level: value.level,
        confidence: typeof value.confidence === 'number' ? Math.min(1, Math.max(0, value.confidence)) : 0,
        status,
        evidenceQuality,
        recordedAt: typeof value.recordedAt === 'number' ? value.recordedAt : Date.now(),
        assessmentId: value.assessmentId,
        notes: Array.isArray(value.notes) ? value.notes.filter((item): item is string => typeof item === 'string') : [],
    }
}

function sanitizeLearningStart(raw: unknown): LearningStartSelection | null {
    if (!raw || typeof raw !== 'object') return null
    const value = raw as Record<string, unknown>
    if (!isCefrLevel(value.level) || !['recommended', 'beginner', 'manual'].includes(String(value.mode))) return null
    return { level: value.level, mode: value.mode as LearningStartSelection['mode'], chosenAt: typeof value.chosenAt === 'number' ? value.chosenAt : Date.now() }
}

function sanitizeLearningStartBySkill(raw: unknown): Partial<Record<SkillName, LearningStartSelection>> {
    const result: Partial<Record<SkillName, LearningStartSelection>> = {}
    if (!raw || typeof raw !== 'object') return result
    const value = raw as Record<string, unknown>
    for (const skill of SKILL_NAMES) {
        const selection = sanitizeLearningStart(value[skill])
        if (selection) result[skill] = selection
    }
    return result
}

function sanitizeObserved(raw: unknown): ObservedSkillEstimate | null {
    if (!raw || typeof raw !== 'object') return null
    const value = raw as Record<string, unknown>
    const status = value.status === 'assessed' || value.status === 'provisional' || value.status === 'not_assessed' ? value.status : null
    if (!status) return null
    if (value.level !== null && !isCefrLevel(value.level)) return null
    return {
        level: isCefrLevel(value.level) ? value.level : null,
        confidence: typeof value.confidence === 'number' ? Math.min(1, Math.max(0, value.confidence)) : 0,
        status,
        observations: typeof value.observations === 'number' ? value.observations : 0,
        distinctDays: typeof value.distinctDays === 'number' ? value.distinctDays : 0,
        derivedAt: typeof value.derivedAt === 'number' ? value.derivedAt : Date.now(),
        reason: typeof value.reason === 'string' ? value.reason : '',
        basis: Array.isArray(value.basis)
            ? value.basis.filter((item): item is ObservedSkillEstimate['basis'][number] =>
                !!item && typeof item === 'object' && typeof (item as Record<string, unknown>).dimension === 'string')
            : [],
    }
}

function sanitizeEstimate(raw: unknown): SkillState['current'] {
    if (!raw || typeof raw !== 'object') {
        return null
    }

    const value = raw as Record<string, unknown>

    if (!isCefrLevel(value.level) || !isProficiencySource(value.source)) {
        return null
    }

    return {
        level: value.level,
        source: value.source,
        confidence: typeof value.confidence === 'number' ? value.confidence : SELF_REPORTED_CONFIDENCE,
        recordedAt: typeof value.recordedAt === 'number' ? value.recordedAt : Date.now(),
    }
}

function sanitizeAssessmentResult(skill: SkillName) {
    return (raw: unknown): SkillState['history'][number] | null => {
        if (!raw || typeof raw !== 'object') {
            return null
        }

        const value = raw as Record<string, unknown>

        if (!isCefrLevel(value.level) || !isProficiencySource(value.source)) {
            return null
        }

        return {
            skill,
            level: value.level,
            source: value.source,
            confidence: typeof value.confidence === 'number' ? value.confidence : SELF_REPORTED_CONFIDENCE,
            recordedAt: typeof value.recordedAt === 'number' ? value.recordedAt : Date.now(),
            notes: typeof value.notes === 'string' ? value.notes : undefined,
            ...(isLearningContext(value.context) ? { context: value.context } : {}),
        }
    }
}

/** Old profiles (pre-context) have no `contexts` field at all — that's not evidence of zero, it's absence of the field, so every track starts explicitly null. */
function sanitizeContexts(raw: unknown): Record<LearningContext, ProficiencyEstimate | null> {
    const result: Record<LearningContext, ProficiencyEstimate | null> = { everyday: null, professional: null }

    if (!raw || typeof raw !== 'object') return result

    const value = raw as Record<string, unknown>

    for (const context of LEARNING_CONTEXTS) {
        result[context] = sanitizeEstimate(value[context])
    }

    return result
}

function isLearningContext(value: unknown): value is LearningContext {
    return value === 'everyday' || value === 'professional'
}

function isCefrLevel(value: unknown): value is CefrLevel {
    return typeof value === 'string' && CEFR_LEVELS.includes(value as CefrLevel)
}

function isProficiencySource(value: unknown): value is ProficiencySource {
    return value === 'self-reported' || value === 'observed' || value === 'verified'
}
