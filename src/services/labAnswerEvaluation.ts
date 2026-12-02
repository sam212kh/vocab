import { AIClientError } from './aiClient'
import { describeAIError } from './aiErrorMessages'

import type { GatewayLabAnswerResponse, LabAnswerEvaluation, LabAnswerRequest } from './aiClient'
import type { LabAnswerOutcome, LabConcept, LabTask } from '../types/engineeringLab'

/**
 * Orchestration for Engineering Lab answer feedback. Never throws and never fabricates:
 * a provider failure returns 'unavailable' so the caller can keep the learner's text,
 * show the real reason and record nothing.
 */

export interface LabAnswerSettings {
    provider: 'ollama' | 'cloud'
    model: string
    allowFallback: boolean
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    selfReportedLevel: string
}

export function buildLabAnswerRequest(
    task: Pick<LabTask, 'prompt'> & { audience?: string },
    concept: LabConcept | null,
    answer: string,
    answerMode: 'text' | 'voice',
    settings: LabAnswerSettings,
): LabAnswerRequest {
    return {
        task: task.prompt,
        answer: answer.trim(),
        /* Only an author-verified concept travels: facts are the technical rubric. */
        concept: concept && concept.facts.length ? { id: concept.id, term: concept.term, facts: concept.facts } : null,
        answerMode,
        ...(task.audience ? { audience: task.audience } : {}),
        explanationLanguage: settings.explanationLanguage,
        provider: settings.provider,
        model: settings.model || undefined,
        allowFallback: settings.allowFallback,
        learner: { selfReportedLevel: settings.selfReportedLevel },
    }
}

/** Defence in depth against a mismatched gateway: the shape is checked before anything is shown or recorded. */
export function isLabAnswerEvaluation(value: unknown): value is LabAnswerEvaluation {
    if (!value || typeof value !== 'object') return false

    const candidate = value as Partial<LabAnswerEvaluation>

    return (
        candidate.schemaVersion === 'lab-answer-v1' &&
        !!candidate.technical &&
        typeof candidate.technical.verdict === 'string' &&
        Array.isArray(candidate.technical.wrong) &&
        !!candidate.language &&
        Array.isArray(candidate.language.issues) &&
        !!candidate.communication &&
        typeof candidate.naturalVersion === 'string'
    )
}

export type LabAnswerResult =
    | { source: 'ai'; evaluation: LabAnswerEvaluation; provider: string; model: string; fallbackUsed: boolean }
    | { source: 'unavailable'; code: string; message: string }
    | { source: 'rejected'; reason: 'empty' }

export type LabAnswerEvaluator = (request: LabAnswerRequest) => Promise<GatewayLabAnswerResponse>

export async function requestLabAnswerEvaluation(
    evaluate: LabAnswerEvaluator,
    request: LabAnswerRequest,
): Promise<LabAnswerResult> {
    if (!request.answer.trim()) return { source: 'rejected', reason: 'empty' }

    try {
        const response = await evaluate(request)

        if (!isLabAnswerEvaluation(response?.evaluation)) {
            return { source: 'unavailable', code: 'invalid-model-output', message: describeAIError(new AIClientError('invalid-model-output', '')) }
        }

        return {
            source: 'ai',
            evaluation: response.evaluation,
            provider: response.meta?.provider ?? 'unknown',
            model: response.meta?.model ?? 'unknown',
            fallbackUsed: response.meta?.fallbackUsed === true,
        }
    } catch (error) {
        return { source: 'unavailable', code: error instanceof AIClientError ? error.code : 'unknown', message: describeAIError(error) }
    }
}

/**
 * The evidence-relevant facts of one evaluation. PURE.
 * Each axis is read on its own: a technical verdict never reflects language issues and vice versa.
 */
export function outcomeFromEvaluation(evaluation: LabAnswerEvaluation, conceptId?: string): LabAnswerOutcome {
    return {
        ...(conceptId ? { conceptId } : {}),
        technical: evaluation.technical.verdict,
        languageIssues: evaluation.language.issues.length,
        /* Communication is only claimed when the model actually assessed it. */
        communicationMet: evaluation.communication.met,
    }
}
