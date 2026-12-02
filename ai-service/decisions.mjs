/**
 * JEV decision-model capability (APInex Decisions API).
 *
 * This is NOT a chat model with a different prompt. It takes a `state` plus a set of typed
 * `questions` and returns a structured answer per question. It is used for classification
 * and routing only — grammar error category, level, difficulty, which activity to offer —
 * never for conversation, explanations or any learner-facing prose.
 *
 * Probed 2026-12-02: the Tetra Gateway returns 404 for POST /v1/decisions with and without
 * a bearer token, while /v1/chat/completions returns 401. The route is not implemented
 * there yet, so this client is pointed at a configurable Decisions base URL: the Gateway
 * once it gains the route, or APInex directly in the meantime. Either way the credential
 * stays server-side and the browser only ever talks to this app's own /api/ai/decision.
 *
 * Every response is validated before use. An unparseable or off-schema answer is an error,
 * never a guess: a mis-read classification would silently mis-teach the learner.
 */

import { AIProviderError } from './providers.mjs'

/** Question types the Decisions API accepts. `noul` is APInex's boolean-with-abstain type. */
export const DECISION_QUESTION_TYPES = ['noul', 'choice', 'number', 'text']

const LIMITS = {
  state: 8000,
  questions: 8,
  instructions: 600,
  criteria: 12,
  criterionText: 300,
  key: 64,
  answerText: 2000,
}

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)
const clip = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

/**
 * Validates a decision REQUEST before it leaves this service. The questions come from our
 * own code, not from the learner, but the learner's text lands in `state` — so the size
 * caps matter and the shape is checked rather than trusted.
 */
export function validateDecisionRequest(body) {
  if (!isObject(body)) return { ok: false, errors: ['Body must be a JSON object'] }

  const errors = []
  const state = clip(body.state, LIMITS.state + 1)

  if (!state) errors.push('state is required')
  if ([...state].length > LIMITS.state) errors.push(`state exceeds ${LIMITS.state} characters`)

  if (!isObject(body.questions)) {
    errors.push('questions must be an object')
    return { ok: false, errors }
  }

  const entries = Object.entries(body.questions)

  if (!entries.length) errors.push('at least one question is required')
  if (entries.length > LIMITS.questions) errors.push(`no more than ${LIMITS.questions} questions`)

  const questions = {}

  for (const [key, raw] of entries.slice(0, LIMITS.questions)) {
    const name = clip(key, LIMITS.key)

    if (!name) { errors.push('a question key is empty'); continue }
    if (!isObject(raw)) { errors.push(`question "${name}" must be an object`); continue }
    if (!DECISION_QUESTION_TYPES.includes(raw.type)) {
      errors.push(`question "${name}" has an unsupported type; use one of: ${DECISION_QUESTION_TYPES.join(', ')}`)
      continue
    }

    const instructions = clip(raw.instructions, LIMITS.instructions)

    if (!instructions) { errors.push(`question "${name}" needs instructions`); continue }

    const question = { type: raw.type, instructions }

    if (raw.type === 'choice') {
      if (!isObject(raw.criteria) || !Object.keys(raw.criteria).length) {
        errors.push(`question "${name}" is a choice and needs criteria`)
        continue
      }

      const criteria = {}

      for (const [option, text] of Object.entries(raw.criteria).slice(0, LIMITS.criteria)) {
        const label = clip(option, LIMITS.key)
        const description = clip(text, LIMITS.criterionText)

        if (label && description) criteria[label] = description
      }

      if (!Object.keys(criteria).length) { errors.push(`question "${name}" has no usable criteria`); continue }

      question.criteria = criteria
    }

    questions[name] = question
  }

  if (errors.length) return { ok: false, errors }

  return { ok: true, value: { state, questions } }
}

/**
 * Validates a decision RESPONSE against the questions that were asked.
 *
 * Wire format, observed live on 2026-12-03 (the task's example showed a simpler shape, so
 * this is written against the real thing):
 *
 *   "grammar_error":  { "type": "noul",   "noul": 0.98 }
 *   "error_category": { "type": "choice", "choice": "tense",
 *                       "probabilities": { "tense": 0.88, "subject_verb": 0.12, "other": 0 },
 *                       "confidence": 0.82 }
 *
 * Note what `noul` actually is: a PROBABILITY, not a boolean. 0.98 means "almost certainly
 * yes". Reading it as a truthy boolean would turn 0.51 — a coin toss — into a confident
 * "yes" and mis-teach the learner. So the probability is kept as the primary fact, `value`
 * is the side of 0.5 it falls on, and `confidence` is the distance from that coin toss
 * (|2p - 1|), letting a caller refuse a weak call instead of acting on it.
 *
 * The rules that matter:
 * - an answer to a question nobody asked is dropped;
 * - a `choice` outside the offered criteria is REJECTED, not coerced;
 * - a probability for an option that was never offered is an error, not noise;
 * - a missing answer is reported as missing, never defaulted.
 */
export function validateDecisionResponse(raw, questions) {
  if (!isObject(raw)) return { ok: false, errors: ['response is not a JSON object'] }

  const answered = isObject(raw.answers) ? raw.answers : isObject(raw.decisions) ? raw.decisions : raw
  const answers = {}
  const errors = []
  const missing = []

  const inUnitRange = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1

  for (const [name, question] of Object.entries(questions)) {
    const holder = answered[name]

    if (holder === undefined || holder === null) { missing.push(name); continue }

    /* The value may sit under a key named after the question type (the live format), under
     * `value`/`answer`, or be the bare value itself. All three are read; none is guessed at. */
    const wrapped = isObject(holder) ? holder : { value: holder }
    const answer = wrapped[question.type] !== undefined
      ? wrapped[question.type]
      : wrapped.value !== undefined
        ? wrapped.value
        : wrapped.answer

    /* A declared type that disagrees with what we asked means the answers are misaligned. */
    if (isObject(holder) && typeof holder.type === 'string' && holder.type !== question.type) {
      errors.push(`"${name}" came back as type "${holder.type}" but was asked as "${question.type}"`)
      continue
    }

    if (answer === undefined || answer === null) { missing.push(name); continue }

    const statedConfidence = inUnitRange(wrapped.confidence) ? wrapped.confidence : null

    if (question.type === 'noul') {
      if (inUnitRange(answer)) {
        /* `confidence` is how far the probability is from a coin toss, so a 0.52 answer
         * arrives with confidence 0.04 and can be refused rather than believed. */
        answers[name] = {
          value: answer >= 0.5,
          probability: answer,
          confidence: statedConfidence ?? Math.abs(answer * 2 - 1),
        }
        continue
      }

      /* Also accept an explicit boolean or word, including a stated abstention. */
      const text = typeof answer === 'string' ? answer.toLowerCase().trim() : null
      const normalized = typeof answer === 'boolean'
        ? answer
        : text && ['true', 'yes'].includes(text)
          ? true
          : text && ['false', 'no'].includes(text)
            ? false
            : text && ['null', 'unknown', 'unsure'].includes(text)
              ? null
              : undefined

      if (normalized === undefined) { errors.push(`"${name}" is not a probability or a yes/no/unknown answer`); continue }

      answers[name] = { value: normalized, probability: null, confidence: statedConfidence }
      continue
    }

    if (question.type === 'choice') {
      const offered = question.criteria ?? {}
      const choice = typeof answer === 'string' ? answer.trim() : ''

      if (!Object.hasOwn(offered, choice)) {
        /* Coercing to the nearest option would invent a classification. */
        errors.push(`"${name}" answered "${choice}", which is not one of the offered options`)
        continue
      }

      let probabilities = null

      if (isObject(wrapped.probabilities)) {
        const unknown = Object.keys(wrapped.probabilities).filter(option => !Object.hasOwn(offered, option))

        if (unknown.length) {
          errors.push(`"${name}" returned probabilities for options that were not offered: ${unknown.join(', ')}`)
          continue
        }

        probabilities = Object.fromEntries(
          Object.entries(wrapped.probabilities).filter(([, value]) => inUnitRange(value)),
        )
      }

      answers[name] = {
        value: choice,
        confidence: statedConfidence ?? (probabilities ? probabilities[choice] ?? null : null),
        probabilities,
      }
      continue
    }

    if (question.type === 'number') {
      const numeric = typeof answer === 'number' ? answer : Number(answer)

      if (!Number.isFinite(numeric)) { errors.push(`"${name}" is not a number`); continue }

      answers[name] = { value: numeric, confidence: statedConfidence }
      continue
    }

    const text = clip(answer, LIMITS.answerText)

    if (!text) { missing.push(name); continue }

    answers[name] = { value: text, confidence: statedConfidence }
  }

  if (errors.length) return { ok: false, errors }

  return { ok: true, value: { answers, missing, complete: missing.length === 0 } }
}

/**
 * Calls the Decisions API. Kept entirely separate from the chat path: a chat model must
 * never be sent here, and a decision model must never be sent to Chat Completions, because
 * the request bodies are not interchangeable.
 */
export function createDecisionClient(config, fetchImpl = fetch) {
  const { baseUrl, apiKey } = config.decisions

  return {
    configured: () => Boolean(baseUrl && apiKey),

    async healthCheck() {
      if (!baseUrl || !apiKey) return { available: false, detail: 'The decisions API is not configured on the server' }

      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 5000)
        const response = await fetchImpl(`${baseUrl}/models`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: controller.signal,
        }).finally(() => clearTimeout(timer))

        if (response.status === 401 || response.status === 403) return { available: false, detail: 'The decisions API rejected the credential' }
        if (!response.ok) return { available: false, detail: `The decisions API returned HTTP ${response.status}` }

        return { available: true }
      } catch {
        return { available: false, detail: 'The decisions API is not reachable' }
      }
    },

    async decide({ model, state, questions, timeoutMs }) {
      if (!baseUrl || !apiKey) throw new AIProviderError('provider-error', 'The decisions API is not configured on the server')

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      const started = Date.now()

      let response

      try {
        response = await fetchImpl(`${baseUrl}/decisions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ model, state, questions }),
          signal: controller.signal,
        })
      } catch (error) {
        throw new AIProviderError(error?.name === 'AbortError' ? 'timeout' : 'unreachable', 'The decisions API could not be reached')
      } finally {
        clearTimeout(timer)
      }

      if (response.status === 401 || response.status === 403) throw new AIProviderError('auth', 'The decisions API rejected the credential')
      if (response.status === 404) throw new AIProviderError('model-unavailable', `The decisions API has no route or model for "${model}"`)
      if (response.status === 429) throw new AIProviderError('rate-limited', 'The decisions API rate limit was reached')
      if (!response.ok) throw new AIProviderError('provider-error', `The decisions API returned HTTP ${response.status}`)

      const body = await response.json().catch(() => null)

      if (!body) throw new AIProviderError('empty-response', 'The decisions API returned an unreadable body')

      const validated = validateDecisionResponse(body, questions)

      if (!validated.ok) {
        /* A malformed classification is worse than none: it would be acted on silently. */
        throw new AIProviderError('provider-error', `The decisions API returned an unusable answer: ${validated.errors.join('; ')}`)
      }

      return { ...validated.value, model: body.model ?? model, durationMs: Date.now() - started }
    },
  }
}
