import { AIClientError, requestModelAnswer } from './aiClient'
import { describeAIError } from './aiErrorMessages'

import type { ModelAnswerHelp, ModelAnswerRequest } from './aiClient'
import type { EvidenceAssistance } from '../types/evidence'

/**
 * Guided help — "I don't know", "Give me a hint", "Show an example".
 *
 * PURE orchestration: builds the request, NEVER throws into the UI, and NEVER fabricates
 * help. When the provider is unavailable the result says so, so the learner keeps their
 * place and nothing is recorded as if they had been taught.
 *
 * The honesty contract (see services/evidenceEngine.ts): help is a REQUEST FOR TEACHING,
 * not an answer. It is never recorded as mastery, and whatever the learner writes after
 * seeing it is recorded as assisted practice.
 */

/** The three help controls. Each maps to one evidence classification. */
export type HelpKind = 'dont-know' | 'hint' | 'example'

/**
 * How the answer that follows a help request must be classified. "I don't know" and
 * "show an example" both reveal the model answer → 'model'. A hint only nudges → 'hint'.
 */
export function assistanceFor(kind: HelpKind): EvidenceAssistance {
    return kind === 'hint' ? 'hint' : 'model'
}

export interface HelpTask {
    promptEnglish: string
    promptPersian: string
    situation?: string
    targetExpressions?: string[]
}

export interface HelpContext {
    kind: 'conversation' | 'scenario'
    turns: { role: 'learner' | 'partner'; text: string }[]
}

export interface HelpSettings {
    provider: 'ollama' | 'cloud'
    model: string
    allowFallback: boolean
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    selfReportedLevel: string
}

export type HelpResult =
    | { source: 'help'; help: ModelAnswerHelp; provider: string; model: string; fallbackUsed: boolean }
    | { source: 'unavailable'; message: string }

export type HelpRequester = (payload: ModelAnswerRequest) => Promise<{ help: ModelAnswerHelp; meta: { provider?: string; model?: string; fallbackUsed?: boolean } }>

export function buildHelpRequest(task: HelpTask, settings: HelpSettings, context: HelpContext | null = null): ModelAnswerRequest {
    return {
        task: {
            promptEnglish: task.promptEnglish,
            promptPersian: task.promptPersian,
            ...(task.situation ? { situation: task.situation } : {}),
            ...(task.targetExpressions?.length ? { targetExpressions: task.targetExpressions } : {}),
        },
        context,
        explanationLanguage: settings.explanationLanguage,
        provider: settings.provider,
        model: settings.model || undefined,
        allowFallback: settings.allowFallback,
        learner: { selfReportedLevel: settings.selfReportedLevel },
    }
}

/* ---------- guarded shape check (defence in depth against a mismatched gateway) ---------- */

export function isModelAnswerHelp(value: unknown): value is ModelAnswerHelp {
    if (!value || typeof value !== 'object') return false

    const candidate = value as Partial<ModelAnswerHelp>

    return (
        candidate.schemaVersion === 'model-answer-v1' &&
        typeof candidate.modelAnswer === 'string' && candidate.modelAnswer.trim().length > 0 &&
        typeof candidate.modelAnswerPersian === 'string' && candidate.modelAnswerPersian.trim().length > 0 &&
        Array.isArray(candidate.vocabulary) &&
        Array.isArray(candidate.patterns)
    )
}

export async function requestHelp(
    request: HelpRequester,
    payload: ModelAnswerRequest,
): Promise<HelpResult> {
    try {
        const response = await request(payload)

        if (!isModelAnswerHelp(response?.help)) {
            return { source: 'unavailable', message: describeAIError(new AIClientError('invalid-model-output', '')) }
        }

        return {
            source: 'help',
            help: response.help,
            provider: response.meta?.provider ?? 'unknown',
            model: response.meta?.model ?? 'unknown',
            fallbackUsed: response.meta?.fallbackUsed === true,
        }
    } catch (err) {
        return {
            source: 'unavailable',
            message: describeAIError(err),
        }
    }
}

/* ---------- what to show for each control (pure) ---------- */

export interface HelpView {
    /** The complete model answer — shown for 'dont-know' and 'example'. */
    showModel: boolean
    /** A manageable nudge / opening. For 'hint' this is all that is shown. */
    hint: string
    hintPersian: string
    opening: string
    openingPersian: string
}

/**
 * What one help request reveals. A hint never reveals the complete answer; the learner
 * still has to do the thinking. "I don't know" and "show an example" teach the full answer
 * and then hand the turn back (see help.tryNote).
 */
export function helpView(kind: HelpKind, help: ModelAnswerHelp): HelpView {
    const showModel = kind !== 'hint'

    return {
        showModel,
        hint: help.hint,
        hintPersian: help.hintPersian,
        /* The opening is a hint-tier reveal: it is only meaningful when the whole answer is not shown. */
        opening: showModel ? '' : help.opening,
        openingPersian: showModel ? '' : help.openingPersian,
    }
}
