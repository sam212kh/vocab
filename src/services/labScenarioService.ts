import { AIClientError } from './aiClient'
import { describeAIError } from './aiErrorMessages'
import { stepTranscript } from './labSimulation'

import type { GatewayLabScenarioResponse, LabScenarioTurnRequest, LabScenarioTurnResult } from './aiClient'
import type { LabScenario, LabScenarioState, LabScenarioStep } from '../types/engineeringLab'

/**
 * Transport for one scenario turn. Never throws and never fabricates: a provider failure
 * returns 'unavailable' so the caller can keep the learner's words, show the real reason
 * and advance nothing.
 */

export interface LabScenarioSettings {
    provider: 'ollama' | 'cloud'
    model: string
    allowFallback: boolean
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    selfReportedLevel: string
}

export function buildScenarioTurnRequest(
    scenario: LabScenario,
    step: LabScenarioStep,
    state: LabScenarioState,
    settings: LabScenarioSettings,
): LabScenarioTurnRequest {
    const concept = step.conceptIds?.length ? scenario.concepts?.find(item => item.id === step.conceptIds?.[0]) : undefined

    return {
        scenario: { role: scenario.role, situation: scenario.situation, learnerRole: scenario.learnerRole },
        step: {
            objective: step.objective,
            ...(step.audience ? { audience: step.audience } : {}),
            ...(step.snippet ? { snippet: step.snippet } : {}),
            /* Only author-verified facts travel; without them the gateway cannot judge technically. */
            ...(concept?.facts.length ? { term: concept.term, facts: concept.facts } : {}),
        },
        transcript: stepTranscript(scenario, state).map(turn => ({ role: turn.role, text: turn.text })),
        explanationLanguage: settings.explanationLanguage,
        provider: settings.provider,
        model: settings.model || undefined,
        allowFallback: settings.allowFallback,
        learner: { selfReportedLevel: settings.selfReportedLevel },
    }
}

export function isScenarioTurn(value: unknown): value is LabScenarioTurnResult {
    if (!value || typeof value !== 'object') return false

    const candidate = value as Partial<LabScenarioTurnResult>

    return (
        candidate.schemaVersion === 'lab-scenario-v1' &&
        typeof candidate.reply === 'string' &&
        candidate.reply.length > 0 &&
        typeof candidate.stepStatus === 'string' &&
        !!candidate.technical &&
        Array.isArray(candidate.technical.wrong)
    )
}

export type ScenarioTurnResult =
    | { source: 'ai'; turn: LabScenarioTurnResult; provider: string; model: string; fallbackUsed: boolean }
    | { source: 'unavailable'; code: string; message: string }

export type ScenarioTurnSender = (request: LabScenarioTurnRequest) => Promise<GatewayLabScenarioResponse>

export async function requestScenarioTurn(send: ScenarioTurnSender, request: LabScenarioTurnRequest): Promise<ScenarioTurnResult> {
    try {
        const response = await send(request)

        if (!isScenarioTurn(response?.turn)) {
            return { source: 'unavailable', code: 'invalid-model-output', message: describeAIError(new AIClientError('invalid-model-output', '')) }
        }

        return {
            source: 'ai',
            turn: response.turn,
            provider: response.meta?.provider ?? 'unknown',
            model: response.meta?.model ?? 'unknown',
            fallbackUsed: response.meta?.fallbackUsed === true,
        }
    } catch (error) {
        return { source: 'unavailable', code: error instanceof AIClientError ? error.code : 'unknown', message: describeAIError(error) }
    }
}
