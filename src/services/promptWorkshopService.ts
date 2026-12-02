import { AIClientError } from './aiClient'
import { describeAIError } from './aiErrorMessages'
import { dimensionsFor } from './promptWorkshop'

import type { GatewayPromptEvaluationResponse, PromptEvaluationRequest, PromptEvaluationResult } from './aiClient'
import type { PromptChallenge } from '../types/promptWorkshop'

/**
 * Transport for one prompt evaluation. Never throws: a provider failure returns
 * 'unavailable', so the learner keeps their draft and sees the real reason rather
 * than an invented verdict.
 */

export interface PromptEvaluationSettings {
    provider: 'ollama' | 'cloud'
    model: string
    allowFallback: boolean
    explanationLanguage: 'english' | 'persian' | 'bilingual'
}

export function buildPromptEvaluationRequest(
    challenge: PromptChallenge,
    learnerPrompt: string,
    settings: PromptEvaluationSettings,
): PromptEvaluationRequest {
    return {
        /* Only the brief and the author-supplied context travel: the reference prompt never does,
         * so the model cannot grade the learner against a hidden model answer. */
        challenge: { brief: challenge.brief, context: challenge.context },
        learnerPrompt: learnerPrompt.trim(),
        dimensions: dimensionsFor(challenge),
        explanationLanguage: settings.explanationLanguage,
        provider: settings.provider,
        model: settings.model || undefined,
        allowFallback: settings.allowFallback,
    }
}

export function isPromptEvaluation(value: unknown): value is PromptEvaluationResult {
    if (!value || typeof value !== 'object') return false

    const candidate = value as Partial<PromptEvaluationResult>

    return (
        candidate.schemaVersion === 'prompt-eval-v1' &&
        Array.isArray(candidate.dimensions) &&
        candidate.dimensions.length > 0 &&
        typeof candidate.improved === 'string'
    )
}

export type PromptEvaluationOutcome =
    | { source: 'ai'; evaluation: PromptEvaluationResult; provider: string; model: string; fallbackUsed: boolean }
    | { source: 'unavailable'; code: string; message: string }

export type PromptEvaluationSender = (request: PromptEvaluationRequest) => Promise<GatewayPromptEvaluationResponse>

export async function requestPromptEvaluation(
    send: PromptEvaluationSender,
    request: PromptEvaluationRequest,
): Promise<PromptEvaluationOutcome> {
    try {
        const response = await send(request)

        if (!isPromptEvaluation(response?.evaluation)) {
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
