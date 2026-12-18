import type { CefrLevel } from '../types/cefr'
import { CEFR_LEVELS } from '../types/cefr'
import type { LearningContext, SkillProfile } from '../types/skillProfile'
import type { LearningPosition } from '../stores/learningPosition'

/**
 * Deterministic initial-lesson selection — replaces the old
 * "no bookmark → hardcoded Unit 1" fallback in DashboardView.vue.
 *
 * Priority (each step is the fallback for the one above):
 *  1. An existing bookmark always resumes exactly where the learner left off.
 *  2. A VERIFIED vocabulary estimate (from the placement test) picks a
 *     course by CEFR band — real evidence, so it's presented as confirmed.
 *  3. A self-reported level (always present by default — see
 *     createDefaultLearnerProfile) picks the same way, but is disclosed as
 *     an unverified estimate, not a fact.
 *  4. If the learner explicitly said "I'm not sure" (selfReportedLevel ===
 *     null) and never earned a verified estimate, there is no reliable
 *     signal at all — route to the course picker instead of guessing.
 *
 * Pure and synchronous: it never fetches the manifest. It returns a COURSE,
 * not a specific lesson — CourseView's own (evidence-aware) unlock logic
 * decides which lesson within that course is actually next, so this module
 * does not duplicate that decision.
 */

export type InitialLessonDecisionKind =
    | 'resume'
    | 'placement-verified'
    | 'self-reported-estimate'
    | 'choice-needed'

export type SelectionConfidence = 'verified' | 'estimated' | 'unknown'

export interface InitialLessonDecision {
    kind: InitialLessonDecisionKind
    route: string
    reason: string
    /** Locale message key for the reason; DashboardView prefers it over `reason` for Persian output. */
    reasonKey?: string
    reasonParams?: Record<string, string>
    confidence: SelectionConfidence
    /**
     * The Oxford series (and every course this function can currently route
     * into) is domain-tagged 'general' — everyday content. There is no
     * professional-track course to route into yet (career content is a flat
     * set of interview topics, not a leveled starting curriculum), so this
     * is always 'everyday' today — see docs/ADAPTIVE_LESSON_SELECTION.md.
     */
    track: LearningContext
    skillFocus: 'vocabulary'
    /** Signals actually consulted, in the order checked — for the learner-facing "why". */
    evidence: string[]
    freshness: 'new'
}

export interface InitialLessonSelectionInput {
    lastPosition: LearningPosition | null
    skillProfile: SkillProfile
    selfReportedLevel: CefrLevel | null
}

/**
 * Curriculum-equivalence table: which existing course corresponds to which
 * CEFR band. The Oxford Word Skills series is the only vocabulary content
 * explicitly leveled by name (Elementary / Intermediate / Upper-Intermediate
 * & Advanced); the manifest itself carries no machine-readable CEFR field
 * today, so this mapping is a deliberate, documented judgment call — see
 * docs/ADAPTIVE_LESSON_SELECTION.md — not an invented assessment result.
 */
const LEVEL_BAND_COURSE: { levels: CefrLevel[]; courseId: string }[] = [
    { levels: ['A1', 'A2'], courseId: 'oxford-elementary' },
    { levels: ['B1', 'B2'], courseId: 'oxford-intermediate' },
    { levels: ['C1', 'C2'], courseId: 'oxford-upper-advanced' },
]

function courseIdForLevel(level: CefrLevel): string {
    return LEVEL_BAND_COURSE.find(band => band.levels.includes(level))?.courseId ?? 'oxford-elementary'
}

function isCefrLevel(value: unknown): value is CefrLevel {
    return typeof value === 'string' && CEFR_LEVELS.includes(value as CefrLevel)
}

export function selectInitialLesson(input: InitialLessonSelectionInput): InitialLessonDecision {
    if (input.lastPosition) {
        const { courseId, lessonId, index } = input.lastPosition

        return {
            kind: 'resume',
            route: `/courses/${courseId}/lessons/${lessonId}?w=${index + 1}`,
            reason: 'Continuing where you left off.',
            reasonKey: 'lessonSelection.resume',
            confidence: 'verified',
            track: 'everyday',
            skillFocus: 'vocabulary',
            evidence: ['learningPosition bookmark'],
            freshness: 'new',
        }
    }

    const verifiedVocabulary = input.skillProfile.skills.vocabulary.current

    if (verifiedVocabulary && verifiedVocabulary.source === 'verified' && isCefrLevel(verifiedVocabulary.level)) {
        const courseId = courseIdForLevel(verifiedVocabulary.level)

        return {
            kind: 'placement-verified',
            route: `/courses/${courseId}`,
            reason: `Your placement test verified ${verifiedVocabulary.level} vocabulary — starting there.`,
            reasonKey: 'lessonSelection.verified',
            reasonParams: { level: verifiedVocabulary.level },
            confidence: 'verified',
            track: 'everyday',
            skillFocus: 'vocabulary',
            evidence: [`skillProfile.vocabulary verified=${verifiedVocabulary.level}`],
            freshness: 'new',
        }
    }

    if (isCefrLevel(input.selfReportedLevel)) {
        const courseId = courseIdForLevel(input.selfReportedLevel)

        return {
            kind: 'self-reported-estimate',
            route: `/courses/${courseId}`,
            reason: `Based on your own ${input.selfReportedLevel} estimate (not verified) — take the placement test for a confirmed starting point.`,
            reasonKey: 'lessonSelection.selfReported',
            reasonParams: { level: input.selfReportedLevel ?? '' },
            confidence: 'estimated',
            track: 'everyday',
            skillFocus: 'vocabulary',
            evidence: [`learnerProfile.selfReportedLevel=${input.selfReportedLevel}`],
            freshness: 'new',
        }
    }

    return {
        kind: 'choice-needed',
        route: '/lessons',
        reason: "We don't have enough information yet to recommend a starting point — choose a course, or take the placement test.",
        reasonKey: 'lessonSelection.noInfo',
        confidence: 'unknown',
        track: 'everyday',
        skillFocus: 'vocabulary',
        evidence: [],
        freshness: 'new',
    }
}
