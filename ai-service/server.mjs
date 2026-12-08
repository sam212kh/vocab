import { createServer } from 'node:http'

import { loadConfig } from './config.mjs'
import { AIProviderError, createRegistry } from './providers.mjs'
import {
  WRITING_EVALUATOR_PROMPT_VERSION,
  buildAssistPrompt,
  buildConversationPrompt,
  buildExpressPrompt,
  buildInterviewAnswerPrompt,
  buildLabAnswerPrompt,
  buildLabScenarioPrompt,
  buildModelAnswerPrompt,
  buildPromptEvaluationPrompt,
  buildRepairPrompt,
  buildSentenceEvaluationPrompt,
  buildSummaryPrompt,
  buildWritingEvaluationPrompt,
} from './prompts.mjs'
import {
  extractJson,
  validateAssistRequest,
  validateAssistResponse,
  validateChatRequest,
  validateChatResponse,
  validateEvaluateRequest,
  validateEvaluation,
  validateExpressRequest,
  validateExpressResponse,
  validateInterviewAnswerRequest,
  validateInterviewAnswerResponse,
  validateLabAnswerRequest,
  validateLabAnswerResponse,
  validateLabScenarioRequest,
  validateLabScenarioResponse,
  validateModelAnswerRequest,
  validateModelAnswerResponse,
  validatePromptEvaluationRequest,
  validatePromptEvaluationResponse,
  validateSentenceEvaluationRequest,
  validateSentenceEvaluationResponse,
  validateSummaryResponse,
} from './validation.mjs'
import { createDecisionClient, validateDecisionRequest } from './decisions.mjs'
import { createModelCatalog, familyOf, fallbackFor, resolveFeature, FEATURES } from './models.mjs'
import { createAssessmentModule } from './assessment/routes.mjs'
import { createAuthModule } from './auth/routes.mjs'

const { config, problems } = loadConfig()

if (problems.length) {
  for (const problem of problems) {
    process.stderr.write(`[ai-service] configuration error: ${problem}\n`)
  }

  if (!config.testMode) process.exit(1)
}

const registry = createRegistry(config)

const assessment = createAssessmentModule({
  stateDir: config.assessment.stateDir,
  banksDir: config.assessment.banksDir,
  rateLimitPerMinute: config.assessment.rateLimitPerMinute,
  log: (event, fields) => log(event, fields),
})

const auth = createAuthModule({
  stateDir: config.assessment.stateDir,
  log: (event, fields) => log(event, fields),
})

const limits = new Map()
let shuttingDown = false

/* Log metadata only — never full learner submissions, never credentials. */
function log(event, fields = {}) {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), event, ...fields })}\n`)
}

function reply(res, status, body) {
  if (body && body.error && !body.code) {
    const codeByStatus = { 400: 'bad-request', 403: 'origin-not-allowed', 404: 'not-found', 413: 'request-too-large', 429: 'rate-limited' }
    body = { ...body, code: codeByStatus[status] ?? (status >= 500 ? 'internal-error' : 'request-failed') }
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(JSON.stringify(body))
}

function replyError(res, status, code, message, extra = {}) {
  return reply(res, status, { error: message, code, ...extra })
}

function normalizeUsage(usage) {
  const promptTokens = Number.isFinite(usage?.promptTokens) ? usage.promptTokens : null
  const completionTokens = Number.isFinite(usage?.completionTokens) ? usage.completionTokens : null
  const totalTokens = Number.isFinite(usage?.totalTokens)
    ? usage.totalTokens
    : promptTokens !== null && completionTokens !== null ? promptTokens + completionTokens : null

  return { promptTokens, completionTokens, totalTokens }
}

function allowedOrigin(req, res) {
  const origin = req.headers.origin
  if (!origin) return true

  const wildcard = config.allowedOrigins.includes('*')
  if (!wildcard && !config.allowedOrigins.includes(origin)) return false

  res.setHeader('Access-Control-Allow-Origin', wildcard ? '*' : origin)
  if (!wildcard) res.setHeader('Vary', 'Origin')
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  return true
}

function withinRateLimit(req) {
  const now = Date.now()
  const ip = req.headers['x-real-ip'] ?? req.socket.remoteAddress ?? 'unknown'
  const entry = limits.get(ip) ?? { count: 0, reset: now + 60000 }

  if (entry.reset <= now) {
    entry.count = 0
    entry.reset = now + 60000
  }

  entry.count++
  limits.set(ip, entry)

  if (limits.size > 5000) {
    for (const [key, value] of limits) if (value.reset < now) limits.delete(key)
  }

  return entry.count <= config.rateLimitPerMinute
}

async function readBody(req, res) {
  let raw = ''

  for await (const chunk of req) {
    raw += chunk

    if (Buffer.byteLength(raw) > config.maxBodyBytes) {
      replyError(res, 413, 'request-too-large', 'Request body is too large')
      return null
    }
  }

  try {
    return JSON.parse(raw)
  } catch {
    replyError(res, 400, 'invalid-json', 'Invalid JSON body')
    return null
  }
}

function providerErrorResponse(res, error, providerId) {
  const map = {
    unreachable: [503, `The ${providerId} provider is not reachable`],
    timeout: [504, 'The AI provider timed out'],
    'model-unavailable': [503, 'The selected AI model is unavailable'],
    auth: [503, 'Cloud API credentials were rejected — check the server configuration'],
    'rate-limited': [429, 'The AI provider rate limit was reached — try again shortly'],
    'provider-error': [502, 'The AI provider returned an error'],
    'empty-response': [502, 'The AI provider returned an empty response'],
  }

  const [status, message] = map[error.code] ?? [502, 'The AI provider failed']

  log('ai.provider.error', { provider: providerId, code: error.code, status })
  reply(res, status, { error: message, code: error.code, provider: providerId })
}

/**
 * Shared generation pipeline used by every AI endpoint:
 * provider resolution + model allowlist + explicit fallback + bounded
 * repair + response validation. Replies with the error itself and returns
 * null on failure; returns { provider, response, value, warnings,
 * fallbackUsed, attempt } on success.
 */
async function runGeneration(res, { body, requestedProvider, requestedModel, prompt, validate, maxTokens = 4000, temperature = 0.4, feature }) {
  let provider = registry.resolve(requestedProvider)
  let fallbackUsed = false
  if (!provider || !provider.configured()) {
    replyError(res, 503, 'not-configured', 'The selected AI provider is not configured on this server')
    return null
  }

  let catalog = null
  if (provider.id === 'cloud') {
    try {
      catalog = await modelCatalog.get()
    } catch {
      log('ai.models.unavailable', { feature, code: 'gateway-unavailable' })
      replyError(res, 503, 'gateway-unavailable', 'The AI Gateway is unavailable. Try again later.')
      return null
    }
  }

  /**
   * Per-feature routing. `feature` names a job ("grammar", "vocabulary", ...), and the
   * model behind it is configuration — no component ever names a model id. A feature with
   * no configured model falls back to the provider's default, which is the behaviour every
   * endpoint had before routing existed.
   *
   * A chat endpoint can only ever resolve a chat route: FEATURE_CAPABILITY makes a
   * decision feature throw here rather than have its request built for the wrong API.
   */
  let route = null

  if (feature) {
    try {
      route = resolveFeature(feature, config.routing, catalog)

      if (route.capability !== 'chat') {
        log('ai.routing.rejected', { feature, capability: route.capability })
        replyError(res, 500, 'routing-error', 'The configured AI capability cannot serve this request')
        return null
      }
    } catch (error) {
      log('ai.routing.failed', { feature, code: error.code ?? 'routing-error' })
      replyError(res, 503, error.code === 'not-in-catalog' ? 'model-unavailable' : error.code ?? 'routing-error',
        error.code === 'not-configured' ? 'This AI feature is not configured on the server' : 'This AI feature is not currently available')
      return null
    }
  }

  let model = requestedModel ?? route?.model ?? registry.modelFor(provider.id)
  const effectiveMaxTokens = route?.maxTokens ?? maxTokens
  const effectiveTimeoutMs = route?.timeoutMs ?? config.requestTimeoutMs

  const allowedModels = registry.modelsFor(provider.id)
  if (requestedModel && allowedModels.length && !allowedModels.includes(requestedModel)) {
    replyError(res, 400, 'model-not-configured', `Model "${requestedModel}" is not configured for provider "${provider.id}"`)
    return null
  }

  if (provider.id === 'cloud' && !catalog.some(entry => entry.id === model)) {
    replyError(res, 503, 'model-unavailable', 'The selected AI model is not available in the Gateway catalog')
    return null
  }

  const generationOptions = () => ({
    system: prompt.system,
    user: prompt.user,
    model,
    temperature,
    maxTokens: effectiveMaxTokens,
    timeoutMs: effectiveTimeoutMs,
    json: true,
  })

  let response

  try {
    response = await provider.generate(generationOptions())
  } catch (error) {
    if (!(error instanceof AIProviderError)) {
      log('ai.unexpected.error', { code: 'internal-error' })
      reply(res, 500, { error: 'Internal evaluation error' })
      return null
    }

    /* A configured model-level fallback is tried first, within the same provider: a
     * different model is a smaller change than a different provider. Only allowed when it
     * shares the primary's capability and does not cross from a free model to a paid one. */
    if (route && config.routing[feature]) {
      const modelFallback = fallbackFor(config.routing[feature], catalog, { allowPaidFallback: config.allowPaidFallback })

      if (modelFallback.allowed) {
        log('ai.model.fallback', { feature, from: model, to: modelFallback.model, code: error.code })
        model = modelFallback.model
        fallbackUsed = true

        try {
          response = await provider.generate(generationOptions())
        } catch (modelFallbackError) {
          if (!(modelFallbackError instanceof AIProviderError)) {
            log('ai.unexpected.error', { code: 'internal-error' })
            reply(res, 500, { error: 'Internal evaluation error' })
            return null
          }

          providerErrorResponse(res, modelFallbackError, provider.id)
          return null
        }
      } else if (modelFallback.reason !== 'no-fallback') {
        log('ai.model.fallback.blocked', { feature, reason: modelFallback.reason })
      }
    }

    /* Only if no model-level fallback already produced a response. */
    if (!response) {
    /* Explicit, configured fallback only — never silent. */
    const fallback = config.fallbackProvider && body.allowFallback === true
      ? registry.get(config.fallbackProvider)
      : null

    if (!fallback || fallback.id === provider.id) {
      providerErrorResponse(res, error, provider.id)
      return null
    }

    log('ai.fallback', { from: provider.id, to: fallback.id, code: error.code })
    provider = fallback
    model = registry.modelFor(fallback.id)
    fallbackUsed = true

    try {
      response = await provider.generate(generationOptions())
    } catch (fallbackError) {
      if (fallbackError instanceof AIProviderError) {
        providerErrorResponse(res, fallbackError, provider.id)
      } else {
        log('ai.unexpected.error', { code: 'internal-error' })
        reply(res, 500, { error: 'Internal evaluation error' })
      }
      return null
    }
    }
  }

  let attempt = 0
  let result

  for (;;) {
    if (response.content.length > config.maxResponseChars) {
      result = { ok: false, errors: ['model response exceeds the size limit'] }
    } else {
      const parsed = extractJson(response.content)
      result = parsed === null
        ? { ok: false, errors: ['response is not valid JSON'] }
        : validate(parsed)
    }

    if (result.ok || attempt >= config.maxRepairAttempts) break

    attempt++
    log('ai.repair.attempt', { provider: provider.id, attempt, errors: result.errors.slice(0, 3) })

    try {
      response = await provider.generate({
        ...generationOptions(),
        user: buildRepairPrompt(prompt.user, result.errors),
        temperature: 0.2,
      })
    } catch (error) {
      if (error instanceof AIProviderError) {
        providerErrorResponse(res, error, provider.id)
      } else {
        reply(res, 500, { error: 'Internal evaluation error' })
      }
      return null
    }
  }

  if (!result.ok) {
    log('ai.validation.failed', { provider: provider.id, model, errors: result.errors.slice(0, 5) })
    reply(res, 502, {
      error: 'The AI response could not be validated. Your text was not lost — try again or switch provider.',
      code: 'invalid-model-output',
      provider: provider.id,
    })
    return null
  }

  return {
    provider,
    response,
    value: result.value ?? result.evaluation,
    warnings: result.errors,
    fallbackUsed,
    attempt,
    modelAlias: model,
    feature,
  }
}

function meta(outcome, promptVersion, started) {
  return {
    provider: outcome.provider.id,
    model: outcome.modelAlias,
    promptVersion,
    durationMs: Date.now() - started,
    fallbackUsed: outcome.fallbackUsed,
    warnings: outcome.warnings,
    usage: normalizeUsage(outcome.response.usage),
  }
}

async function handleEvaluateWriting(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validateEvaluateRequest(body, config)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value

  const prompt = buildWritingEvaluationPrompt({
    text: request.text,
    task: request.task,
    learner: request.learner,
    detail: request.detail,
    explanationLanguage: request.explanationLanguage,
  })

  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'writing',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    temperature: 0.3,
    validate: parsed => validateEvaluation(parsed, request.text),
  })

  if (!outcome) return

  log('ai.evaluation.ok', {
    provider: outcome.provider.id,
    model: outcome.modelAlias,
    durationMs: Date.now() - started,
    textChars: request.text.length,
    sentences: outcome.value.sentences.length,
    repairAttempts: outcome.attempt,
    fallbackUsed: outcome.fallbackUsed,
    warnings: outcome.warnings,
  })

  reply(res, 200, {
    evaluation: outcome.value,
    meta: meta(outcome, WRITING_EVALUATOR_PROMPT_VERSION, started),
  })
}

async function handleChat(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validateChatRequest(body, config)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value

  const prompt = buildConversationPrompt(request)

  const lastLearnerMessage = request.messages[request.messages.length - 1].text

  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'conversation',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    temperature: 0.6,
    validate: parsed => validateChatResponse(parsed, lastLearnerMessage, request.feedbackMode),
  })

  if (!outcome) return

  log('ai.chat.ok', {
    provider: outcome.provider.id,
    model: outcome.modelAlias,
    mode: request.mode,
    feedbackMode: request.feedbackMode,
    durationMs: Date.now() - started,
    messages: request.messages.length,
    corrections: outcome.value.corrections.length,
    fallbackUsed: outcome.fallbackUsed,
  })

  reply(res, 200, {
    reply: outcome.value.reply,
    corrections: outcome.value.corrections,
    meta: meta(outcome, prompt.promptVersion, started),
  })
}

async function handleSummary(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  /* Summary reuses the chat request validation for transcript + learner. */
  const validation = validateChatRequest({ ...body, feedbackMode: 'teacher' }, config)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value

  const prompt = buildSummaryPrompt({
    messages: request.messages,
    mode: request.mode,
    scenarioTitle: request.scenario?.title,
    explanationLanguage: request.explanationLanguage,
    learner: request.learner,
  })

  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'reading_analysis',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    temperature: 0.3,
    validate: validateSummaryResponse,
  })

  if (!outcome) return

  log('ai.summary.ok', {
    provider: outcome.provider.id,
    durationMs: Date.now() - started,
    messages: request.messages.length,
    fallbackUsed: outcome.fallbackUsed,
  })

  reply(res, 200, {
    summary: outcome.value,
    meta: meta(outcome, prompt.promptVersion, started),
  })
}

async function handleAssist(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validateAssistRequest(body)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value

  const prompt = buildAssistPrompt(request)

  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'vocabulary',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    maxTokens: 1000,
    temperature: 0.3,
    validate: validateAssistResponse,
  })

  if (!outcome) return

  log('ai.assist.ok', { provider: outcome.provider.id, kind: request.kind, durationMs: Date.now() - started })

  reply(res, 200, {
    reply: outcome.value.reply,
    meta: meta(outcome, prompt.promptVersion, started),
  })
}

/**
 * Model catalog, straight from the Gateway's GET /v1/models. Cached, so opening AI Settings
 * does not re-poll the Gateway, and never required to serve a learner: if this fails, every
 * feature still runs on its configured model.
 */
const modelCatalog = createModelCatalog({
  ttlMs: config.modelCatalogTtlMs,
  fetchCatalog: async () => {
    const provider = registry.get('cloud')

    if (!provider?.configured()) throw new Error('gateway not configured')

    const health = await provider.healthCheck()

    if (!health.available) throw new Error(health.detail ?? 'gateway unavailable')

    const { parseCatalog } = await import('./models.mjs')

    return parseCatalog({ data: (health.models ?? []).map(id => (typeof id === 'string' ? { id } : id)) })
  },
})

const decisionClient = createDecisionClient(config)

async function handleModels(_req, res) {
  let catalog = null
  let detail = null

  try {
    catalog = await modelCatalog.get()
  } catch (error) {
    detail = 'The model catalog could not be fetched from the gateway'
      log('ai.models.unavailable', { code: 'gateway-unavailable' })
  }

  /* What each feature is actually routed to, so an operator can see the mapping without
   * reading the environment, and the UI never needs a hardcoded model id. */
  const routing = FEATURES.map(feature => {
    try {
      const featureCatalog = config.routing[feature]?.capability === 'chat' ? catalog : null
      const resolved = resolveFeature(feature, config.routing, featureCatalog)
      const fallback = fallbackFor(config.routing[feature], catalog, { allowPaidFallback: config.allowPaidFallback })

      return {
        feature,
        capability: resolved.capability,
        model: resolved.capability === 'chat' ? resolved.model : null,
        family: resolved.capability === 'chat' ? familyOf(resolved.model) : null,
        fallback: resolved.capability === 'chat' && fallback.allowed ? fallback.model : null,
        fallbackBlockedReason: fallback.allowed ? null : fallback.reason,
        maxTokens: resolved.maxTokens,
        timeoutMs: resolved.timeoutMs,
        /* GET /v1/models is the CHAT catalog — confirmed 2026-12-03: it lists no decision
         * model, and /decisions/models does not exist. So a decision model cannot be
         * checked against it, and reporting false would be wrong, not merely unhelpful. */
        inCatalog: resolved.capability !== 'chat' ? null : catalog ? catalog.some(entry => entry.id === resolved.model) : null,
      }
    } catch (error) {
      /* Same shape as the success case, so a consumer never has to special-case it.
       * `error: 'not-configured'` is the normal state for a decision feature with no
       * model set — it is a gap in configuration, not a failure. */
      return {
        feature,
        capability: config.routing[feature]?.capability ?? null,
        model: null,
        family: null,
        fallback: null,
        fallbackBlockedReason: null,
        maxTokens: config.routing[feature]?.maxTokens ?? null,
        timeoutMs: config.routing[feature]?.timeoutMs ?? null,
        inCatalog: null,
        error: error.code ?? 'unresolved',
      }
    }
  })

  reply(res, 200, {
    catalogAvailable: catalog !== null,
    detail,
    models: (catalog ?? [])
      .filter(entry => config.cloud.models.includes(entry.id))
      .map(entry => ({ id: entry.id, family: familyOf(entry.id), free: entry.free, capabilities: entry.capabilities.filter(capability => capability === 'chat') })),
    routing,
    decisions: { configured: decisionClient.configured(), model: null },
  })
}

/**
 * Server-side proxy for the Decisions API (JEV). The browser posts a state plus typed
 * questions here; the credential never leaves this process. Kept strictly apart from chat:
 * this route cannot reach Chat Completions, and no chat route can reach Decisions.
 */
async function handleDecision(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validateDecisionRequest(body)

  if (!validation.ok) return reply(res, 400, { error: validation.errors.join('; ') })

  if (!decisionClient.configured()) {
    return reply(res, 503, { error: 'The decisions API is not configured on this server', code: 'not-configured' })
  }

  const route = config.routing.assessment
  const model = route?.primary || config.decisions.model

  if (!model) return reply(res, 503, { error: 'No decision model is configured', code: 'not-configured' })

  const started = Date.now()

  try {
    const outcome = await decisionClient.decide({
      model,
      state: validation.value.state,
      questions: validation.value.questions,
      timeoutMs: route?.timeoutMs ?? config.requestTimeoutMs,
    })

    log('ai.decision.ok', {
      model: 'configured-decision-model',
      durationMs: Date.now() - started,
      questions: Object.keys(validation.value.questions).length,
      complete: outcome.complete,
    })

    return reply(res, 200, {
      decision: { answers: outcome.answers, missing: outcome.missing, complete: outcome.complete },
      meta: { model: 'configured-decision-model', capability: 'decision', durationMs: outcome.durationMs },
    })
  } catch (error) {
    const code = error?.code ?? 'provider-error'

    log('ai.decision.failed', { code, durationMs: Date.now() - started })

    /* No silent fallback to a chat model: the two APIs are not interchangeable, and a
     * prose answer dressed up as a classification would be acted on as if it were one. */
    return reply(res, code === 'auth' ? 502 : code === 'rate-limited' ? 429 : code === 'timeout' ? 504 : 502, {
      error: 'The decision model could not be reached. Nothing was classified.',
      code,
    })
  }
}

async function handleProviders(_req, res) {
  const results = []

  for (const id of registry.ids()) {
    const provider = registry.get(id)
    const configured = provider.configured()
    const health = configured ? await provider.healthCheck() : { available: false, detail: 'Not configured on the server' }

    results.push({
      id,
      configured,
      available: Boolean(health.available),
      detail: health.detail ?? null,
      defaultModel: registry.modelFor(id) || null,
      models: registry.modelsFor(id),
      /* Provider-resolved ids are internal implementation details. The Gateway catalog
       * is exposed separately as logical aliases through /models. */
      installedModels: id === 'cloud' ? null : health.models ?? null,
    })
  }

  reply(res, 200, { defaultProvider: config.defaultProvider, fallbackProvider: config.fallbackProvider || null, providers: results })
}

async function handleExpress(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validateExpressRequest(body)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value

  const prompt = buildExpressPrompt(request)

  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'conversation',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    maxTokens: 1500,
    temperature: 0.4,
    validate: validateExpressResponse,
  })

  if (!outcome) return

  log('ai.express.ok', { provider: outcome.provider.id, durationMs: Date.now() - started, inputChars: request.input.length })

  reply(res, 200, {
    expression: outcome.value,
    meta: meta(outcome, prompt.promptVersion, started),
  })
}

async function handleInterviewAnswer(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validateInterviewAnswerRequest(body, config)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value

  const prompt = buildInterviewAnswerPrompt(request)

  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'conversation',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    temperature: 0.3,
    validate: validateInterviewAnswerResponse,
  })

  if (!outcome) return

  log('ai.interview-answer.ok', {
    provider: outcome.provider.id,
    durationMs: Date.now() - started,
    answerChars: request.answer.length,
    answerMode: request.answerMode,
    issues: outcome.value.languageIssues.length,
  })

  reply(res, 200, {
    evaluation: outcome.value,
    meta: meta(outcome, prompt.promptVersion, started),
  })
}

async function handleLabAnswer(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validateLabAnswerRequest(body, config)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value
  const prompt = buildLabAnswerPrompt(request)
  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'exercise_generation',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    temperature: 0.2,
    validate: raw => validateLabAnswerResponse(raw, { answer: request.answer, hasFacts: !!request.concept }),
  })

  if (!outcome) return

  log('ai.lab-answer.ok', {
    provider: outcome.provider.id,
    durationMs: Date.now() - started,
    answerChars: request.answer.length,
    answerMode: request.answerMode,
    hasFacts: !!request.concept,
    verdict: outcome.value.technical.verdict,
    issues: outcome.value.language.issues.length,
  })

  reply(res, 200, {
    evaluation: outcome.value,
    meta: meta(outcome, prompt.promptVersion, started),
  })
}

async function handleLabScenarioTurn(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validateLabScenarioRequest(body, config)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value
  const hasFacts = request.step.facts.length > 0
  const prompt = buildLabScenarioPrompt(request)
  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'conversation',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    /* A little warmth so the character does not sound identical every turn. */
    temperature: 0.6,
    validate: raw => validateLabScenarioResponse(raw, { lastLearnerText: request.lastLearnerText, hasFacts }),
  })

  if (!outcome) return

  log('ai.lab-scenario.ok', {
    provider: outcome.provider.id,
    durationMs: Date.now() - started,
    turns: request.transcript.length,
    hasFacts,
    stepStatus: outcome.value.stepStatus,
    verdict: outcome.value.technical.verdict,
  })

  reply(res, 200, {
    turn: outcome.value,
    meta: meta(outcome, prompt.promptVersion, started),
  })
}

async function handlePromptEvaluation(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validatePromptEvaluationRequest(body, config)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value
  const prompt = buildPromptEvaluationPrompt(request)
  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'writing',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    maxTokens: 2500,
    /* Evaluation, not conversation: keep it repeatable. */
    temperature: 0.2,
    validate: raw => validatePromptEvaluationResponse(raw, { learnerPrompt: request.learnerPrompt, dimensions: request.dimensions }),
  })

  if (!outcome) return

  log('ai.evaluate-prompt.ok', {
    provider: outcome.provider.id,
    durationMs: Date.now() - started,
    promptChars: request.learnerPrompt.length,
    asked: request.dimensions.length,
    judged: outcome.value.dimensions.filter(item => item.verdict !== 'cannot-judge').length,
    needsHumanCheck: outcome.value.needsHumanCheck,
  })

  reply(res, 200, {
    evaluation: outcome.value,
    meta: meta(outcome, prompt.promptVersion, started),
  })
}

async function handleEvaluateSentence(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validateSentenceEvaluationRequest(body, config)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value
  const prompt = buildSentenceEvaluationPrompt(request)
  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'grammar',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    maxTokens: 1500,
    temperature: 0.2,
    validate: raw => validateSentenceEvaluationResponse(raw, request),
  })

  if (!outcome) return

  log('ai.evaluate-sentence.ok', {
    provider: outcome.provider.id,
    durationMs: Date.now() - started,
    sentenceChars: request.learnerSentence.length,
    outcome: outcome.value.outcome,
    errors: outcome.value.errors.length,
  })

  reply(res, 200, {
    evaluation: outcome.value,
    meta: meta(outcome, prompt.promptVersion, started),
  })
}

async function handleModelAnswer(req, res) {
  const body = await readBody(req, res)
  if (body === null) return

  const validation = validateModelAnswerRequest(body)

  if (!validation.ok) {
    return reply(res, 400, { error: validation.errors.join('; ') })
  }

  const request = validation.value
  const prompt = buildModelAnswerPrompt(request)
  const started = Date.now()

  const outcome = await runGeneration(res, {
    feature: 'conversation',
    body,
    requestedProvider: request.provider,
    requestedModel: request.model,
    prompt,
    maxTokens: 1200,
    temperature: 0.5,
    validate: validateModelAnswerResponse,
  })

  if (!outcome) return

  log('ai.model-answer.ok', { provider: outcome.provider.id, durationMs: Date.now() - started, inConversation: !!request.context })

  reply(res, 200, {
    help: outcome.value,
    meta: meta(outcome, prompt.promptVersion, started),
  })
}

const POST_ROUTES = new Map([
  ['/api/ai/interview-answer', handleInterviewAnswer],
  ['/api/ai/evaluate-writing', handleEvaluateWriting],
  ['/api/ai/chat', handleChat],
  ['/api/ai/conversation-summary', handleSummary],
  ['/api/ai/assist', handleAssist],
  ['/api/ai/express', handleExpress],
  ['/api/ai/evaluate-sentence', handleEvaluateSentence],
  ['/api/ai/model-answer', handleModelAnswer],
  ['/api/ai/lab-evaluate-answer', handleLabAnswer],
  ['/api/ai/lab-scenario-turn', handleLabScenarioTurn],
  ['/api/ai/evaluate-prompt', handlePromptEvaluation],
  ['/api/ai/decision', handleDecision],
])

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')

  if (!allowedOrigin(req, res)) return reply(res, 403, { error: 'Origin is not allowed' })
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }

  if (req.method === 'GET' && url.pathname === '/api/ai/health') {
    return reply(res, 200, {
      status: shuttingDown ? 'shutting-down' : 'ok',
      defaultProvider: config.defaultProvider,
      fallbackConfigured: Boolean(config.fallbackProvider),
    })
  }

  if (req.method === 'GET' && url.pathname === '/api/ai/providers') {
    return handleProviders(req, res)
  }

  if (req.method === 'GET' && url.pathname === '/api/ai/models') {
    return handleModels(req, res)
  }

  if (url.pathname.startsWith('/api/assessment/')) {
    try {
      const handled = await assessment.handle(req, res, url, { reply, readBody })
      if (handled) return
    } catch (error) {
      log('assessment.unhandled.error', { code: 'internal-error' })
      if (!res.headersSent) reply(res, 500, { error: 'Internal assessment error' })
      return
    }
  }

  if (url.pathname.startsWith('/api/auth/')) {
    try {
      const handled = await auth.handle(req, res, url, { reply, readBody })
      if (handled) return
    } catch (error) {
      log('auth.unhandled.error', { code: 'internal-error' })
      if (!res.headersSent) reply(res, 500, { error: 'Internal auth error' })
      return
    }
  }

  const handler = req.method === 'POST' ? POST_ROUTES.get(url.pathname) : undefined

  if (handler) {
    if (!withinRateLimit(req)) {
      res.setHeader('Retry-After', '60')
      return reply(res, 429, { error: 'Rate limit exceeded — try again in a minute' })
    }

    try {
      return await handler(req, res)
    } catch (error) {
      log('ai.unhandled.error', { code: 'internal-error' })
      if (!res.headersSent) reply(res, 500, { error: 'Internal evaluation error' })
      return
    }
  }

  reply(res, 404, { error: 'Not found' })
})

server.headersTimeout = 10000
server.requestTimeout = config.requestTimeoutMs + 30000

server.listen(config.port, config.host, () =>
  log('server.started', {
    host: config.host,
    port: config.port,
    defaultProvider: config.defaultProvider,
    fallbackProvider: config.fallbackProvider || null,
  })
)

function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 10000).unref()
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

export { server, config }
