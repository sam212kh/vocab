import type { RecordPerformanceInput } from '../stores/performance'
import type { InterviewAnswerEvaluation } from './aiClient'

export interface InterviewEvidenceInput {
    questionId: string
    answerMode: 'text' | 'voice'
    voiceConfidence: number | null
    evaluation: InterviewAnswerEvaluation
    /** Whether the model example answer was shown before this attempt. */
    assistance: 'independent' | 'model' | 'unknown'
}

/**
 * Which performance events one evaluated interview answer justifies.
 * Pure + unit-tested — same honesty contract as conversationEvidence:
 *
 * - Speaking evidence ONLY when the answer came from speech input. A typed
 *   answer never counts as speaking.
 * - Language correctness is graded from LANGUAGE issues only. Content
 *   weaknesses (structure, relevance, a short answer) are not language
 *   errors and never produce 'incorrect' language events.
 * - Model-assisted and unknown-assistance attempts produce no performance
 *   events at all — same "skip, don't tag" convention every other skill
 *   already uses for a hint-assisted answer (e.g. GrammarView's
 *   `if (result.hintUsed) return` before its own `performance.record`).
 *   An 'unknown' legacy record is never reinterpreted as independent.
 */
export function evidenceForInterviewAnswer(input: InterviewEvidenceInput): RecordPerformanceInput[] {
    if (input.assistance !== 'independent') return []

    const events: RecordPerformanceInput[] = []

    const activityId = `career-${input.questionId}`

    /* Every career-module question is professional-context content by definition — see docs/SKILL_PROFILE_CONTEXT_MODEL.md. */
    if (input.answerMode === 'voice') {
        events.push({
            skill: 'speaking',
            activityId,
            lessonId: input.questionId,
            result: 'correct',
            confidence: input.voiceConfidence,
            context: 'professional',
        })
    }

    const issues = input.evaluation.languageIssues

    events.push({
        skill: 'grammar',
        activityId,
        lessonId: input.questionId,
        result: issues.length ? 'incorrect' : 'correct',
        errorCategories: issues.length ? ['grammar'] : [],
        context: 'professional',
    })

    return events
}

/** True when at least one content (not language) improvement was suggested. */
export function hasContentWeakness(evaluation: InterviewAnswerEvaluation): boolean {
    return evaluation.contentSuggestions.length > 0 ||
        evaluation.dimensions.some(dim => dim.kind === 'content' && dim.suggestion.trim().length > 0)
}
