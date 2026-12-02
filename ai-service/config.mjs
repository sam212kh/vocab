/**
 * Environment-based configuration with startup validation.
 * Mirrors tts-service conventions: loopback bind by default, everything
 * overridable via env, secrets never logged.
 */

function integer(value, fallback) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

/** Like integer() but allows 0 — port 0 means "pick an ephemeral port" (used by tests). */
function port(value, fallback) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback
}

import { FEATURES, FEATURE_CAPABILITY, validateRouting } from './models.mjs'

/**
 * The Tetra AI Gateway (https://ai.tetraflow.cloud/v1) is an OpenAI-compatible
 * chat-completions endpoint, which is exactly what the existing `cloud` adapter speaks.
 * So it is wired as configuration, not as a new provider: AI_GATEWAY_* are the preferred
 * names, and the older CLOUD_* names keep working for any existing deployment.
 *
 * The key is read ONLY here, server-side. It must never appear in a VITE_ variable —
 * Vite inlines those into the browser bundle. `loadConfig` refuses to start if one is set.
 */
const GATEWAY_MODEL_ALIASES = ['gemini-tutor', 'gemini-default']

function gatewaySettings(env) {
  const baseUrl = (env.AI_GATEWAY_URL ?? env.CLOUD_API_BASE_URL ?? '').replace(/\/$/, '')
  const apiKey = env.AI_GATEWAY_API_KEY ?? env.CLOUD_API_KEY ?? ''
  const configured = Boolean(baseUrl && apiKey)

  /* Only default the model once the gateway is actually configured: defaulting it
   * unconditionally would turn a missing URL or key into a confusing model error. */
  const model = env.AI_GATEWAY_MODEL ?? env.CLOUD_MODEL ?? (configured ? GATEWAY_MODEL_ALIASES[0] : '')
  const listed = env.AI_GATEWAY_MODELS ?? env.CLOUD_MODELS ?? ''

  const models = (listed || (configured && !env.AI_GATEWAY_MODEL && !env.CLOUD_MODEL ? GATEWAY_MODEL_ALIASES.join(',') : model))
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean)

  return { baseUrl, apiKey, model, models }
}

/**
 * Per-feature model routing, entirely from configuration. Each feature can set its own
 * primary, fallback, token cap and timeout:
 *
 *   AI_MODEL_CONVERSATION=gemini-tutor
 *   AI_MODEL_CONVERSATION_FALLBACK=gemini-default
 *   AI_MODEL_CONVERSATION_MAX_TOKENS=800
 *   AI_MODEL_CONVERSATION_TIMEOUT_MS=60000
 *
 * Model ids are NOT invented here. Anything unset falls back to the gateway's configured
 * default model for chat features, and to nothing at all for decision features — a
 * decision model has to be named deliberately, since there is no sensible default.
 */
function routingSettings(env, defaults) {
  const routing = {}

  for (const feature of FEATURES) {
    const key = feature.toUpperCase()
    const capability = FEATURE_CAPABILITY[feature]
    const fallbackDefault = capability === 'chat' ? defaults.chatModel : ''

    routing[feature] = {
      capability,
      primary: (env[`AI_MODEL_${key}`] ?? fallbackDefault ?? '').trim(),
      fallback: (env[`AI_MODEL_${key}_FALLBACK`] ?? '').trim(),
      /* null means "not configured for this feature" — the endpoint's own limit then
       * stands. Defaulting these to a global number would silently truncate the
       * endpoints that legitimately need a bigger budget. */
      maxTokens: env[`AI_MODEL_${key}_MAX_TOKENS`] ? integer(env[`AI_MODEL_${key}_MAX_TOKENS`], defaults.maxTokens) : null,
      timeoutMs: env[`AI_MODEL_${key}_TIMEOUT_MS`] ? integer(env[`AI_MODEL_${key}_TIMEOUT_MS`], defaults.timeoutMs) : null,
    }
  }

  return routing
}

export function loadConfig(env = process.env) {
  const gateway = gatewaySettings(env)

  const config = {
    host: env.AI_HOST ?? '127.0.0.1',
    port: port(env.AI_SERVICE_PORT, 8788),
    allowedOrigins: (env.AI_ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
      .split(',')
      .map(origin => origin.trim().replace(/\/$/, ''))
      .filter(Boolean),
    /** 'ollama' | 'cloud' — the default provider when a request does not specify one. */
    defaultProvider: env.AI_PROVIDER ?? 'ollama',
    /**
     * Explicit fallback: '' (disabled, default) or a provider id. Never
     * applied silently — responses carry fallbackUsed:true so the UI can
     * tell the learner their text went to the other provider.
     */
    fallbackProvider: env.AI_FALLBACK_PROVIDER ?? '',
    requestTimeoutMs: integer(env.AI_REQUEST_TIMEOUT_MS, 90000),
    rateLimitPerMinute: integer(env.AI_RATE_LIMIT_PER_MINUTE, 10),
    maxBodyBytes: integer(env.AI_MAX_BODY_BYTES, 65536),
    /** Hard cap on characters of learner text accepted for evaluation. */
    maxSubmissionChars: integer(env.AI_MAX_SUBMISSION_CHARS, 8000),
    /** Cap on raw model output we are willing to parse. */
    maxResponseChars: integer(env.AI_MAX_RESPONSE_CHARS, 60000),
    /** Bounded repair attempts when the model returns invalid JSON. */
    maxRepairAttempts: integer(env.AI_MAX_REPAIR_ATTEMPTS, 1),

    ollama: {
      baseUrl: (env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434').replace(/\/$/, ''),
      model: env.OLLAMA_MODEL ?? '',
      /** Comma-separated additional models the UI may offer. */
      models: (env.OLLAMA_MODELS ?? env.OLLAMA_MODEL ?? '').split(',').map(m => m.trim()).filter(Boolean),
      /** Whether the configured model supports format:"json" structured output. */
      jsonMode: env.OLLAMA_JSON_MODE !== '0',
    },

    /* Provider id stays 'cloud': renaming it would ripple through the client, the request
     * validators and their tests for no behavioural gain. The Gateway IS this provider. */
    cloud: {
      baseUrl: gateway.baseUrl,
      apiKey: gateway.apiKey,
      model: gateway.model,
      models: gateway.models,
      /** 'openai-chat' is the only wire format implemented; explicit so future formats are a config choice, not an assumption. */
      wireFormat: env.CLOUD_WIRE_FORMAT ?? 'openai-chat',
      jsonMode: env.CLOUD_JSON_MODE !== '0',
    },

    /**
     * Decisions API (JEV). A SEPARATE capability from Chat Completions, with its own base
     * URL and credential, because the two take incompatible request bodies.
     *
     * Defaults to the Gateway. As of 2026-12-02 the Gateway returns 404 for
     * POST /v1/decisions, so until it gains that route this must point at APInex directly
     * via AI_DECISIONS_URL. The credential is server-side only, as with every other key.
     */
    decisions: {
      baseUrl: (env.AI_DECISIONS_URL ?? gateway.baseUrl ?? '').replace(/\/$/, ''),
      apiKey: env.AI_DECISIONS_API_KEY ?? env.APINEX_API_KEY ?? gateway.apiKey ?? '',
      /** No default: a decision model id must be configured deliberately, never guessed.
       * AI_MODEL_ASSESSMENT is the preferred name; this is the transport-level alias. */
      model: (env.AI_DECISIONS_MODEL ?? env.AI_MODEL_ASSESSMENT ?? '').trim(),
    },

    /** How long a fetched model catalog is reused before GET /models is called again. */
    modelCatalogTtlMs: integer(env.AI_MODEL_CATALOG_TTL_MS, 300000),

    /** Opt-in budget decision: without it, a free primary never falls back to a paid model. */
    allowPaidFallback: env.AI_ALLOW_PAID_FALLBACK === '1',

    assessment: {
      stateDir: env.ASSESSMENT_STATE_DIR ?? new URL('./.assessment-state', import.meta.url).pathname,
      banksDir: env.ASSESSMENT_BANKS_DIR ?? new URL('./assessment/banks', import.meta.url).pathname,
      rateLimitPerMinute: integer(env.ASSESSMENT_RATE_LIMIT_PER_MINUTE, 60),
    },

    testMode: env.NODE_ENV === 'test',
  }

  config.routing = routingSettings(env, {
    chatModel: config.cloud.model || config.ollama.model,
    maxTokens: integer(env.AI_MODEL_MAX_TOKENS, 1500),
    timeoutMs: config.requestTimeoutMs,
  })

  const problems = [...validateRouting(config.routing)]

  /* A Gateway key in a VITE_ variable would be compiled into the browser bundle and served
   * to every visitor. Refuse to start rather than run with a key that is already public. */
  for (const name of Object.keys(env)) {
    if (name.startsWith('VITE_') && /API_KEY|SECRET|TOKEN|PASSWORD/i.test(name)) {
      problems.push(`${name} is a browser-visible variable and must not hold a secret. Move it to a server-side variable such as AI_GATEWAY_API_KEY.`)
    }
  }

  if (!['ollama', 'cloud'].includes(config.defaultProvider)) {
    problems.push(`AI_PROVIDER must be "ollama" or "cloud", got "${config.defaultProvider}"`)
  }

  if (config.fallbackProvider && !['ollama', 'cloud'].includes(config.fallbackProvider)) {
    problems.push(`AI_FALLBACK_PROVIDER must be "ollama", "cloud" or empty`)
  }

  if (config.fallbackProvider === config.defaultProvider) {
    config.fallbackProvider = ''
  }

  if (!config.testMode) {
    if (config.defaultProvider === 'ollama' && !config.ollama.model) {
      problems.push('OLLAMA_MODEL is required when AI_PROVIDER=ollama')
    }

    if (config.defaultProvider === 'cloud') {
      if (!config.cloud.baseUrl) problems.push('AI_GATEWAY_URL is required when AI_PROVIDER=cloud')
      if (!config.cloud.apiKey) problems.push('AI_GATEWAY_API_KEY is required when AI_PROVIDER=cloud')
      if (!config.cloud.model) problems.push('AI_GATEWAY_MODEL is required when AI_PROVIDER=cloud')
    }
  }

  return { config, problems }
}
