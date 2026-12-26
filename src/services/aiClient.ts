/**
 * Thin typed client for the AI gateway (ai-service/). The only place the
 * frontend talks to AI infrastructure — Vue components and evaluators never
 * see provider-specific request formats.
 */
import { SENTENCE_EVALUATION_SCHEMA } from '../types/sentenceEvaluation'
import type { SentenceEvaluation, SentenceEvaluationRequest } from '../types/sentenceEvaluation'

export interface AIProviderStatus {
    id: 'ollama' | 'cloud'
    configured: boolean
    available: boolean
    detail: string | null
    defaultModel: string | null
    models: string[]
    installedModels: string[] | null
}

export interface AIProvidersResponse {
    defaultProvider: string
    fallbackProvider: string | null
    providers: AIProviderStatus[]
}

export interface EvaluateWritingPayload {
    text: string
    task: string
    provider?: 'ollama' | 'cloud'
    model?: string
    detail: 'concise' | 'standard' | 'detailed'
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    allowFallback: boolean
    learner: {
        nativeLanguage: string
        selfReportedLevel: string
        levelSource: 'self-reported' | 'verified'
        recurringMistakes: string[]
    }
}

/** Raw gateway success shape; mapped into WritingEvaluation by the caller. */
export interface GatewayEvaluationResponse {
    evaluation: {
        overall: string
        correctedVersion: string
        naturalVersion: string
        dimensions: unknown[]
        sentences: unknown[]
        vocabulary: unknown[]
        priorities: string[]
        followUpExercises: unknown[]
    }
    meta: {
        provider: string
        model: string
        promptVersion: string
        durationMs: number
        fallbackUsed: boolean
        warnings: string[]
        usage?: {
            promptTokens: number | null
            completionTokens: number | null
            totalTokens: number | null
        }
    }
}

export type AIClientErrorCode =
    | 'unreachable'
    | 'timeout'
    | 'model-unavailable'
    | 'auth'
    | 'rate-limited'
    | 'provider-error'
    | 'empty-response'
    | 'invalid-model-output'
    | 'not-configured'
    | 'gateway-unavailable'
    | 'model-not-configured'
    | 'bad-request'
    | 'gateway-unreachable'

export class AIClientError extends Error {
    code: AIClientErrorCode
    provider: string | null

    constructor(code: AIClientErrorCode, message: string, provider: string | null = null) {
        super(message)
        this.code = code
        this.provider = provider
    }
}

/**
 * Absolute origin of the AI service when it runs on its own hostname
 * (e.g. https://ais.tetraflow.cloud). Empty — the default — keeps relative
 * paths, so the Vite dev proxy and a same-origin nginx `/api/ai` location
 * both keep working untouched.
 */
const API_ORIGIN = (import.meta.env.VITE_AI_API_BASE_URL ?? '').replace(/\/+$/, '')

const BASE_URL = `${API_ORIGIN}/api/ai`

/** Generous — local models are slow; the gateway enforces its own timeout too. */
const CLIENT_TIMEOUT_MS = 150000

async function request(path: string, init?: RequestInit, timeoutMs = CLIENT_TIMEOUT_MS): Promise<Response> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    try {
        return await fetch(`${BASE_URL}${path}`, { ...init, signal: controller.signal })
    } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
            throw new AIClientError('timeout', 'The AI request timed out.')
        }

        throw new AIClientError('gateway-unreachable', 'The AI service is not reachable. Is it running?')
    } finally {
        clearTimeout(timer)
    }
}

export async function fetchAIProviders(): Promise<AIProvidersResponse> {
    const response = await request('/providers', undefined, 15000)

    if (!response.ok) {
        throw new AIClientError('gateway-unreachable', `AI service returned HTTP ${response.status}`)
    }

    return (await response.json()) as AIProvidersResponse
}

export async function checkAIHealth(): Promise<boolean> {
    try {
        const response = await request('/health', undefined, 5000)
        return response.ok
    } catch {
        return false
    }
}

export interface ChatPayloadMessage {
    role: 'learner' | 'tutor'
    text: string
}

export interface ChatPayload {
    messages: ChatPayloadMessage[]
    mode: string
    scenario?: {
        title: string
        aiRole: string
        learnerRole: string
        objective: string
        context: string
        vocabulary?: string[]
    } | null
    difficulty: string
    feedbackMode: 'natural' | 'gentle' | 'teacher'
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    provider?: 'ollama' | 'cloud'
    model?: string
    allowFallback: boolean
    learner: {
        nativeLanguage: string
        interests: string[]
        goals: string[]
        recurringMistakes: string[]
    }
}

export interface GatewayChatResponse {
    reply: string
    corrections: unknown[]
    meta: GatewayEvaluationResponse['meta']
}

export interface GatewaySummaryResponse {
    summary: {
        overall: string
        strengths: string[]
        improvements: string[]
        corrections: unknown[]
        usefulExpressions: unknown[]
        suggestedNextActivity: string
    }
    meta: GatewayEvaluationResponse['meta']
}

async function postJson<T>(path: string, payload: unknown, requiredKey: keyof T): Promise<T> {
    const response = await request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    })

    const body = (await response.json().catch(() => null)) as
        | (Partial<T> & { error?: string; code?: string; provider?: string })
        | null

    if (!response.ok || !body) {
        const code = (body?.code as AIClientErrorCode) ??
            (response.status === 400 ? 'bad-request' : 'provider-error')

        throw new AIClientError(
            code,
            body?.error ?? `AI request failed (HTTP ${response.status})`,
            body?.provider ?? null
        )
    }

    if (body[requiredKey] === undefined || body[requiredKey] === null) {
        throw new AIClientError('invalid-model-output', 'The AI service returned an incomplete response.')
    }

    return body as T
}

export function sendConversationTurn(payload: ChatPayload): Promise<GatewayChatResponse> {
    return postJson<GatewayChatResponse>('/chat', payload, 'reply')
}

export function summarizeConversation(
    payload: Omit<ChatPayload, 'feedbackMode'>
): Promise<GatewaySummaryResponse> {
    return postJson<GatewaySummaryResponse>('/conversation-summary', payload, 'summary')
}

/** Prior turns of a coach conversation, so a follow-up is answered in context. */
export interface CoachHistoryMessage {
    role: 'learner' | 'coach'
    text: string
}

export function assistWithMessage(payload: {
    kind: 'translate' | 'explain' | 'simplify' | 'correct' | 'coach' | 'word-in-context'
    text: string
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    learnerContext?: string
    /** word-in-context only: the sentence the word/phrase in `text` was selected from. */
    sentence?: string
    /** Coach only: the recent turns before `text`. */
    history?: CoachHistoryMessage[]
    provider?: 'ollama' | 'cloud'
    model?: string
    allowFallback: boolean
}): Promise<{ reply: string }> {
    return postJson<{ reply: string }>('/assist', payload, 'reply')
}

export interface InterviewAnswerEvaluation {
    overall: string
    correctedAnswer: string
    professionalVersion: string
    dimensions: {
        dimension: string
        /** language = grammar/vocab/tone; content = relevance/structure. Kept separate on purpose. */
        kind: 'language' | 'content'
        assessment: string
        suggestion: string
    }[]
    languageIssues: {
        original: string
        corrected: string
        category: string
        explanation: string
        explanationPersian: string
    }[]
    alternativeExpressions: { insteadOf: string; try: string }[]
    contentSuggestions: string[]
    followUpPractice: string[]
}

export function evaluateInterviewAnswer(payload: {
    question: string
    answer: string
    answerMode: 'text' | 'voice'
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    provider?: 'ollama' | 'cloud'
    model?: string
    allowFallback: boolean
    learner: { selfReportedLevel: string }
}): Promise<{ evaluation: InterviewAnswerEvaluation; meta: GatewayEvaluationResponse['meta'] }> {
    return postJson('/interview-answer', payload, 'evaluation')
}

export interface GatewayExpressResponse {
    expression: {
        literal: string
        natural: string
        naturalPersian: string
        advanced: string
        advancedPersian: string
        vocabulary: { english: string; persian: string }[]
        relatedExamples: { english: string; persian: string }[]
        followUpExercises: {
            type: 'grammar-correction' | 'fill-blank' | 'short-answer'
            prompt: string
            acceptedAnswers: string[]
            explanation: string
        }[]
    }
    meta: GatewayEvaluationResponse['meta']
}

/** "My Real Life": express an everyday intent in natural English. */
export function expressInEnglish(payload: {
    input: string
    provider?: 'ollama' | 'cloud'
    model?: string
    allowFallback: boolean
    learner: { selfReportedLevel: string }
}): Promise<GatewayExpressResponse> {
    return postJson<GatewayExpressResponse>('/express', payload, 'expression')
}

export interface GatewaySentenceEvaluationResponse {
    evaluation: SentenceEvaluation
    meta: GatewayEvaluationResponse['meta']
}

/** Sentence production evaluator (grammar / meaning / naturalness … evaluated separately). */
export async function evaluateSentence(
    payload: SentenceEvaluationRequest
): Promise<GatewaySentenceEvaluationResponse> {
    const result = await postJson<GatewaySentenceEvaluationResponse>('/evaluate-sentence', payload, 'evaluation')

    if (result.evaluation.schemaVersion !== SENTENCE_EVALUATION_SCHEMA) {
        throw new AIClientError('invalid-model-output', 'The AI service returned an unsupported evaluation format.')
    }

    return result
}

export async function evaluateWriting(
    payload: EvaluateWritingPayload
): Promise<GatewayEvaluationResponse> {
    const response = await request('/evaluate-writing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    })

    const body = (await response.json().catch(() => null)) as
        | (Partial<GatewayEvaluationResponse> & { error?: string; code?: string; provider?: string })
        | null

    if (!response.ok || !body) {
        const code = (body?.code as AIClientErrorCode) ??
            (response.status === 400 ? 'bad-request' : 'provider-error')

        throw new AIClientError(
            code,
            body?.error ?? `AI evaluation failed (HTTP ${response.status})`,
            body?.provider ?? null
        )
    }

    if (!body.evaluation || !body.meta) {
        throw new AIClientError('invalid-model-output', 'The AI service returned an incomplete response.')
    }

    return body as GatewayEvaluationResponse
}

/* ---------------- Engineering Lab: three-axis answer evaluation ---------------- */

export type LabStatus = 'ok' | 'minor' | 'problem'

export interface LabAnswerEvaluation {
    schemaVersion: 'lab-answer-v1'
    /** Technical accuracy. Judged ONLY against author-verified facts; 'cannot-judge' when unanchored. */
    technical: {
        verdict: 'correct' | 'partly' | 'incorrect' | 'cannot-judge'
        accurate: string[]
        wrong: { claim: string; why: string; whyPersian: string }[]
        missing: string[]
        confidence: number
        /** The UI must say the judgement is a model's opinion when this is set. */
        needsHumanCheck: boolean
    }
    /** English quality. Never influenced by whether the content was right. */
    language: {
        grammar: LabStatus
        vocabulary: LabStatus
        naturalness: LabStatus
        tone: LabStatus
        issues: { original: string; corrected: string; category: string; explanation: string; explanationPersian: string }[]
        correct: boolean
    }
    /** How the point was made. */
    communication: {
        structure: LabStatus
        completeness: LabStatus
        tradeoffs: LabStatus | 'not-applicable'
        notes: string[]
        met: boolean
    }
    naturalVersion: string
    naturalVersionPersian: string
    alternatives: { insteadOf: string; try: string }[]
    followUp: string
    /**
     * Answer-review additions (prompt v2). Optional so evaluations recorded
     * before they existed — and gateways that never send them — still validate.
     */
    /** ONE complete, technically correct, natural-English answer to the task as asked. '' = the model could not ground one. */
    completeAnswer?: string
    /** Clear Persian explanation of the correct answer: concept, why it works, trade-offs, example. */
    technicalExplanation?: string
    /** Technical vocabulary worth learning from this answer, with Persian meanings. */
    vocabulary?: LabAnswerTerm[]
}

/** One technical vocabulary entry in a lab answer evaluation. */
export interface LabAnswerTerm {
    term: string
    meaningPersian: string
    contextPersian?: string
    example?: string
}

export interface LabAnswerRequest {
    task: string
    answer: string
    /** Author-verified facts. Without them the gateway returns 'cannot-judge' — never a guess. */
    concept?: { id: string; term: string; facts: string[] } | null
    answerMode: 'text' | 'voice'
    /** Who the explanation is aimed at, when the task names one (tone and detail are judged against it). */
    audience?: string
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    provider?: 'ollama' | 'cloud'
    model?: string
    allowFallback: boolean
    learner: { selfReportedLevel: string }
}

export interface GatewayLabAnswerResponse {
    evaluation: LabAnswerEvaluation
    meta: GatewayEvaluationResponse['meta']
}

export function evaluateLabAnswer(payload: LabAnswerRequest): Promise<GatewayLabAnswerResponse> {
    return postJson<GatewayLabAnswerResponse>('/lab-evaluate-answer', payload, 'evaluation')
}

/* ---------------- Engineering Lab: in-character scenario turn ---------------- */

export interface LabScenarioTurnResult {
    schemaVersion: 'lab-scenario-v1'
    reply: string
    /** How the AI judged the learner's latest turn against the step objective. */
    stepStatus: 'objective-met' | 'continue' | 'needs-prompt'
    technical: {
        verdict: 'correct' | 'partly' | 'incorrect' | 'cannot-judge'
        wrong: { claim: string; why: string; whyPersian: string }[]
    }
}

export interface LabScenarioTurnRequest {
    scenario: { role: string; situation: string; learnerRole: string }
    /** `facts` are author-verified; without them the gateway returns 'cannot-judge'. */
    step: { objective: string; audience?: string; snippet?: string; term?: string; facts?: string[] }
    transcript: { role: 'learner' | 'ai'; text: string }[]
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    provider?: 'ollama' | 'cloud'
    model?: string
    allowFallback: boolean
    learner: { selfReportedLevel: string }
}

export interface GatewayLabScenarioResponse {
    turn: LabScenarioTurnResult
    meta: GatewayEvaluationResponse['meta']
}

export function sendLabScenarioTurn(payload: LabScenarioTurnRequest): Promise<GatewayLabScenarioResponse> {
    return postJson<GatewayLabScenarioResponse>('/lab-scenario-turn', payload, 'turn')
}

/* ---------------- Prompt Engineering Workshop ---------------- */

export interface PromptEvaluationResult {
    schemaVersion: 'prompt-eval-v1'
    dimensions: {
        id: string
        verdict: 'met' | 'partly' | 'missing' | 'cannot-judge'
        /** Exact words from the learner's prompt. Empty unless the verdict is met/partly. */
        quote: string
        why: string
        whyPersian: string
    }[]
    improved: string
    nextStep: string
    nextStepPersian: string
    needsHumanCheck: boolean
}

export interface PromptEvaluationRequest {
    challenge: { brief: string; context: string[] }
    learnerPrompt: string
    /** Only these dimensions are judged; the challenge decides which apply. */
    dimensions: string[]
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    provider?: 'ollama' | 'cloud'
    model?: string
    allowFallback: boolean
}

export interface GatewayPromptEvaluationResponse {
    evaluation: PromptEvaluationResult
    meta: GatewayEvaluationResponse['meta']
}

export function sendPromptEvaluation(payload: PromptEvaluationRequest): Promise<GatewayPromptEvaluationResponse> {
    return postJson<GatewayPromptEvaluationResponse>('/evaluate-prompt', payload, 'evaluation')
}

/* ---------------- model catalog + routing (read-only) ---------------- */

export interface AIModelEntry {
    id: string
    /** Grouping only — the app never routes by family. */
    family: string
    free: boolean
    capabilities: ('chat' | 'decision')[]
}

export interface AIFeatureRoute {
    feature: string
    capability: 'chat' | 'decision' | null
    /** Resolved server-side. The client never chooses, and never hardcodes, a model id. */
    model: string | null
    family?: string
    fallback?: string | null
    fallbackBlockedReason?: string | null
    maxTokens?: number
    timeoutMs?: number
    inCatalog?: boolean | null
    error?: string
}

export interface AIModelsResponse {
    catalogAvailable: boolean
    detail: string | null
    models: AIModelEntry[]
    routing: AIFeatureRoute[]
    decisions: { configured: boolean; model: string | null }
}

export async function fetchAIModels(): Promise<AIModelsResponse> {
    const response = await request('/models', undefined, 15000)

    if (!response.ok) {
        let detail = `AI service returned HTTP ${response.status}`
        try {
            const body = await response.json() as { error?: string; code?: AIClientErrorCode }
            detail = body.error ?? detail
            throw new AIClientError(body.code ?? 'gateway-unreachable', detail)
        } catch (error) {
            if (error instanceof AIClientError) throw error
            throw new AIClientError('gateway-unreachable', detail)
        }
    }

    return (await response.json()) as AIModelsResponse
}

/* ---------------- decisions (JEV) ---------------- */

export type DecisionQuestionType = 'noul' | 'choice' | 'number' | 'text'

export interface DecisionQuestion {
    type: DecisionQuestionType
    instructions: string
    /** Required for `choice`: the only answers that will be accepted. */
    criteria?: Record<string, string>
}

export interface DecisionRequest {
    /** What the learner did, as plain text. Never a prompt — this API is not conversational. */
    state: string
    questions: Record<string, DecisionQuestion>
}

export interface DecisionAnswer {
    /**
     * For a `noul` question this is which side of 0.5 the probability fell on — read
     * `probability` and `confidence` before acting on it. A 0.51 answer is a coin toss,
     * and `confidence` (|2p - 1|) is what tells you so.
     */
    value: string | number | boolean | null
    /** 0..1, how far from a coin toss. Null when the model stated none. */
    confidence: number | null
    /** `noul` only: the raw probability the model returned. */
    probability?: number | null
    /** `choice` only: the model's distribution over the offered options. */
    probabilities?: Record<string, number> | null
}

export interface DecisionResult {
    answers: Record<string, DecisionAnswer>
    /** Questions the model did not answer. Never filled in with a default. */
    missing: string[]
    complete: boolean
}

export interface GatewayDecisionResponse {
    decision: DecisionResult
    meta: { model: string; capability: 'decision'; durationMs: number }
}

/**
 * Structured classification via the decision model. Separate from every chat call in this
 * file: the request body is not interchangeable, and a failure here returns no answers
 * rather than prose that would be mistaken for one.
 */
export function sendDecision(payload: DecisionRequest): Promise<GatewayDecisionResponse> {
    return postJson<GatewayDecisionResponse>('/decision', payload, 'decision')
}

/* ---------------- Guided help: "I don't know" / hint / example ---------------- */

/** A complete, level-appropriate model answer with its Persian meaning and the language it uses. */
export interface ModelAnswerHelp {
    schemaVersion: 'model-answer-v1'
    modelAnswer: string
    modelAnswerPersian: string
    /** A small nudge — never the complete answer. '' when the model produced none usable. */
    hint: string
    hintPersian: string
    /** The first few words of a natural answer — enough to start. */
    opening: string
    openingPersian: string
    vocabulary: { english: string; persian: string; why: string; whyPersian: string }[]
    patterns: { pattern: string; persian: string; example: string; examplePersian: string }[]
    grammarNote: string
    grammarNotePersian: string
}

export interface ModelAnswerRequest {
    task: { promptEnglish: string; promptPersian: string; situation?: string; targetExpressions?: string[] }
    /** The last few turns, so a conversational reply fits what was just said. */
    context?: { kind: 'conversation' | 'scenario'; turns: { role: 'learner' | 'partner'; text: string }[] } | null
    explanationLanguage: 'english' | 'persian' | 'bilingual'
    provider?: 'ollama' | 'cloud'
    model?: string
    allowFallback: boolean
    learner: { selfReportedLevel: string }
}

export interface GatewayModelAnswerResponse {
    help: ModelAnswerHelp
    meta: GatewayEvaluationResponse['meta']
}

/** One source of help for every activity where the learner must produce English. */
export function requestModelAnswer(payload: ModelAnswerRequest): Promise<GatewayModelAnswerResponse> {
    return postJson<GatewayModelAnswerResponse>('/model-answer', payload, 'help')
}
