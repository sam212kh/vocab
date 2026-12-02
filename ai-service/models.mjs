/**
 * Backend model registry + feature routing.
 *
 * Two ideas, kept apart on purpose:
 *
 *   CATALOG   what the Gateway actually offers right now, from GET /v1/models.
 *             Fetched, cached briefly, never assumed. Model ids are not invented here:
 *             if an id is not in the catalog, we say so rather than guessing.
 *
 *   ROUTING   which model each FEATURE uses, by logical alias ("conversation",
 *             "grammar", ...). Pure server-side configuration, so model choice can
 *             change without touching a single Vue component.
 *
 * Capability is a hard boundary. A `chat` feature can only ever be routed to the
 * Chat Completions API, and a `decision` feature only to the Decisions API. A fallback
 * that does not share the capability of its primary is rejected at config time, not at
 * request time, because the two APIs take incompatible request bodies.
 */

export class ModelRoutingError extends Error {
  /** @param {'unknown-feature'|'capability-mismatch'|'not-in-catalog'|'not-configured'|'paid-fallback-blocked'} code */
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

/** The API a model is reachable through. Never inferred from a model's name. */
export const CAPABILITIES = ['chat', 'decision']

/**
 * Logical feature aliases. Each names a job the app does, not a vendor. Adding a feature
 * here and in config is all it takes to route it somewhere else.
 */
export const FEATURES = [
  'conversation',
  'grammar',
  'writing',
  'exercise_generation',
  'reading_analysis',
  'vocabulary',
  'assessment',
]

/** Which API each feature must use. Assessment is a classification job, so it is a decision. */
export const FEATURE_CAPABILITY = {
  conversation: 'chat',
  grammar: 'chat',
  writing: 'chat',
  exercise_generation: 'chat',
  reading_analysis: 'chat',
  vocabulary: 'chat',
  assessment: 'decision',
}

/**
 * A model is treated as free when the provider says so. APInex marks free models with a
 * `free/` id prefix (e.g. `free/jev-1.13`); a catalog entry may also carry pricing. We
 * never guess the other way: an unknown price is treated as PAID, so a fallback cannot
 * quietly start spending money.
 */
export function isFreeModel(id, catalogEntry) {
  if (catalogEntry && typeof catalogEntry.free === 'boolean') return catalogEntry.free
  if (catalogEntry && typeof catalogEntry.pricing === 'object' && catalogEntry.pricing !== null) {
    const values = Object.values(catalogEntry.pricing).filter(value => typeof value === 'number')

    if (values.length) return values.every(value => value === 0)
  }

  return typeof id === 'string' && id.startsWith('free/')
}

/**
 * Normalises one entry of a GET /v1/models response. OpenAI-compatible catalogs return
 * `{ data: [{ id, ... }] }`; anything without a usable id is dropped rather than patched up.
 */
function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null

  const id = typeof raw.id === 'string' ? raw.id.trim() : ''

  if (!id) return null

  return {
    id,
    ownedBy: typeof raw.owned_by === 'string' ? raw.owned_by : null,
    /* A catalog that declares capabilities is believed; one that does not is assumed to be
     * the Chat Completions catalog, because that is the endpoint it was served from. */
    capabilities: Array.isArray(raw.capabilities)
      ? raw.capabilities.filter(capability => CAPABILITIES.includes(capability))
      : ['chat'],
    free: isFreeModel(id, raw),
    raw,
  }
}

export function parseCatalog(body) {
  const entries = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : []

  return entries.map(normalizeEntry).filter(Boolean)
}

/**
 * Model family, for grouping in the UI only. Derived from the id, never used for routing —
 * routing goes through aliases so a renamed family cannot break a feature.
 */
export function familyOf(id) {
  const name = String(id).toLowerCase().replace(/^free\//, '')

  for (const family of ['gemini', 'claude', 'gpt', 'deepseek', 'qwen', 'glm', 'kimi', 'minimax', 'grok', 'jev']) {
    if (name.includes(family)) return family
  }

  return 'other'
}

/**
 * Caches the catalog for a short time. A learner's request must never wait on a catalog
 * refresh it does not need, and the Gateway must not be polled once per session.
 */
export function createModelCatalog({ fetchCatalog, ttlMs = 300000, now = () => Date.now() }) {
  let cached = null
  let fetchedAt = 0
  let inFlight = null

  async function refresh() {
    if (inFlight) return inFlight

    inFlight = (async () => {
      try {
        const models = await fetchCatalog()

        cached = models
        fetchedAt = now()

        return models
      } finally {
        inFlight = null
      }
    })()

    return inFlight
  }

  return {
    /** Cached list, or null when the catalog has never been fetched successfully. */
    peek: () => cached,
    isStale: () => !cached || now() - fetchedAt >= ttlMs,

    async get({ force = false } = {}) {
      if (!force && cached && now() - fetchedAt < ttlMs) return cached

      try {
        return await refresh()
      } catch (error) {
        /* A catalog outage must not take the app down: serve the last good list and say
         * it is stale. Only a cold start with no catalog surfaces the error. */
        if (cached) return cached

        throw error
      }
    },

    find: id => (cached ?? []).find(entry => entry.id === id) ?? null,
    invalidate: () => { cached = null; fetchedAt = 0 },
  }
}

/**
 * Resolves one feature to a concrete model, checking everything that can be checked before
 * a request is built. `catalog` may be null (unavailable) — resolution still succeeds, but
 * carries `catalogVerified: false` so callers and logs can tell the difference between
 * "this model exists" and "we could not check".
 */
export function resolveFeature(feature, routing, catalog, options = {}) {
  const capability = FEATURE_CAPABILITY[feature]

  if (!capability) throw new ModelRoutingError('unknown-feature', `Unknown AI feature "${feature}"`)

  const route = routing[feature]

  if (!route || !route.primary) {
    throw new ModelRoutingError('not-configured', `No model is configured for "${feature}"`)
  }

  if (route.capability !== capability) {
    throw new ModelRoutingError(
      'capability-mismatch',
      `"${feature}" needs the ${capability} API but is routed to ${route.capability}`,
    )
  }

  const known = catalog === null ? null : new Set(catalog.map(entry => entry.id))

  if (known && !known.has(route.primary) && !options.allowUnlistedPrimary) {
    throw new ModelRoutingError('not-in-catalog', `Model "${route.primary}" is not in the gateway catalog`)
  }

  return {
    feature,
    capability,
    model: route.primary,
    fallback: route.fallback || null,
    maxTokens: route.maxTokens,
    timeoutMs: route.timeoutMs,
    catalogVerified: known !== null,
  }
}

/**
 * Whether a failed primary may fall back to `route.fallback`. Returns a reason rather than
 * a bare false, because "there is no fallback" and "the fallback would cost money" are
 * different situations and the second one belongs in a log.
 */
export function fallbackFor(route, catalog, { allowPaidFallback = false } = {}) {
  if (!route.fallback) return { allowed: false, reason: 'no-fallback' }

  const entry = catalog ? catalog.find(item => item.id === route.fallback) ?? null : null

  if (catalog && !entry) return { allowed: false, reason: 'not-in-catalog' }

  /* Same capability only: the two APIs take incompatible bodies, so a cross-capability
   * fallback would send a malformed request, not a degraded one. */
  if (entry && !entry.capabilities.includes(route.capability)) {
    return { allowed: false, reason: 'capability-mismatch' }
  }

  const primaryFree = isFreeModel(route.primary, catalog?.find(item => item.id === route.primary))
  const fallbackFree = isFreeModel(route.fallback, entry)

  /* Never drift from a free model onto a paid one on a provider hiccup. That is a budget
   * decision, and it has to be made deliberately in configuration. */
  if (primaryFree && !fallbackFree && !allowPaidFallback) {
    return { allowed: false, reason: 'paid-fallback-blocked' }
  }

  return { allowed: true, model: route.fallback, reason: null }
}

/** Config-time validation. Problems here stop the service rather than surfacing per request. */
export function validateRouting(routing) {
  const problems = []

  for (const feature of FEATURES) {
    const route = routing[feature]

    if (!route) continue

    const expected = FEATURE_CAPABILITY[feature]

    if (route.capability !== expected) {
      problems.push(`AI_MODEL_${feature.toUpperCase()} is routed to the ${route.capability} API but "${feature}" needs ${expected}`)
    }

    if (route.fallback && route.fallback === route.primary) {
      problems.push(`The fallback for "${feature}" is the same model as its primary, so it cannot help`)
    }

    /* null is legitimate: the endpoint's own limit applies. A number must be sane. */
    if (route.maxTokens !== null && route.maxTokens !== undefined && (!Number.isFinite(route.maxTokens) || route.maxTokens <= 0)) {
      problems.push(`AI_MODEL_${feature.toUpperCase()}_MAX_TOKENS must be a positive number`)
    }

    if (route.timeoutMs !== null && route.timeoutMs !== undefined && (!Number.isFinite(route.timeoutMs) || route.timeoutMs <= 0)) {
      problems.push(`AI_MODEL_${feature.toUpperCase()}_TIMEOUT_MS must be a positive number`)
    }
  }

  return problems
}
