import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createDecisionClient, validateDecisionRequest, validateDecisionResponse } from './decisions.mjs'

const QUESTIONS = {
  grammar_error: { type: 'noul', instructions: 'Does the sentence contain a grammar error?' },
  error_category: {
    type: 'choice',
    instructions: 'Identify the main grammar error.',
    criteria: { tense: 'Incorrect verb tense', subject_verb: 'Subject-verb agreement', other: 'Other grammar issue' },
  },
}

const request = (over = {}) => ({ state: 'The learner wrote: She go to school yesterday.', questions: QUESTIONS, ...over })

test('request: accepts the documented shape', () => {
  const result = validateDecisionRequest(request())

  assert.equal(result.ok, true)
  assert.equal(result.value.questions.error_category.type, 'choice')
})

test('request: a choice question without criteria is rejected', () => {
  const result = validateDecisionRequest(request({ questions: { pick: { type: 'choice', instructions: 'Pick one.' } } }))

  assert.equal(result.ok, false)
  assert.ok(result.errors.some(error => error.includes('needs criteria')))
})

test('request: rejects an unknown question type rather than guessing one', () => {
  const result = validateDecisionRequest(request({ questions: { q: { type: 'vibes', instructions: 'Hmm.' } } }))

  assert.equal(result.ok, false)
  assert.ok(result.errors.some(error => error.includes('unsupported type')))
})

test('request: requires learner state and caps its size', () => {
  assert.equal(validateDecisionRequest(request({ state: '   ' })).ok, false)
  assert.equal(validateDecisionRequest(request({ state: 'x'.repeat(9000) })).ok, false)
})

test('request: rejects an empty or oversized question set', () => {
  assert.equal(validateDecisionRequest(request({ questions: {} })).ok, false)

  const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`q${i}`, { type: 'noul', instructions: 'x' }]))

  assert.equal(validateDecisionRequest(request({ questions: many })).ok, false)
})

/* Captured verbatim from the live gateway on 2026-12-03. */
const LIVE_RESPONSE = {
  object: 'decision',
  model: 'free/jev-1.13',
  answers: {
    grammar_error: { type: 'noul', noul: 0.98 },
    error_category: {
      type: 'choice',
      choice: 'tense',
      probabilities: { tense: 0.88, subject_verb: 0.12, other: 0 },
      confidence: 0.82,
    },
  },
  usage: { input_tokens: 355, output_tokens: 60, total_tokens: 415, cost_tokens: 15 },
}

test('response: reads the REAL live wire format', () => {
  const result = validateDecisionResponse(LIVE_RESPONSE, QUESTIONS)

  assert.equal(result.ok, true)
  assert.equal(result.value.complete, true)

  /* noul is a probability, so the probability is the primary fact. */
  assert.equal(result.value.answers.grammar_error.probability, 0.98)
  assert.equal(result.value.answers.grammar_error.value, true)
  assert.ok(Math.abs(result.value.answers.grammar_error.confidence - 0.96) < 1e-9)

  assert.equal(result.value.answers.error_category.value, 'tense')
  assert.equal(result.value.answers.error_category.confidence, 0.82)
  assert.deepEqual(result.value.answers.error_category.probabilities, { tense: 0.88, subject_verb: 0.12, other: 0 })
})

test('response: a borderline noul arrives with near-zero confidence, not a confident yes', () => {
  /* The whole point of keeping the probability: 0.51 must not read as "yes, definitely".
   * A caller can refuse this; a boolean cast would have hidden it. */
  const result = validateDecisionResponse({ answers: { grammar_error: { type: 'noul', noul: 0.51 }, error_category: { type: 'choice', choice: 'other' } } }, QUESTIONS)

  assert.equal(result.value.answers.grammar_error.value, true)
  assert.ok(result.value.answers.grammar_error.confidence < 0.03)
})

test('response: probabilities for options that were never offered are an error', () => {
  const result = validateDecisionResponse(
    { answers: { grammar_error: { type: 'noul', noul: 0.9 }, error_category: { type: 'choice', choice: 'tense', probabilities: { tense: 0.8, spelling: 0.2 } } } },
    QUESTIONS,
  )

  assert.equal(result.ok, false)
  assert.ok(result.errors[0].includes('not offered'))
})

test('response: a type that disagrees with the question is an error, not a reinterpretation', () => {
  const result = validateDecisionResponse({ answers: { grammar_error: { type: 'choice', choice: 'tense' } } }, QUESTIONS)

  assert.equal(result.ok, false)
  assert.ok(result.errors[0].includes('was asked as'))
})

test('response: still reads the simpler shapes the task documented', () => {
  const result = validateDecisionResponse({ answers: { grammar_error: true, error_category: 'tense' } }, QUESTIONS)

  assert.equal(result.ok, true)
  assert.equal(result.value.answers.grammar_error.value, true)
  assert.equal(result.value.answers.error_category.value, 'tense')
  assert.equal(result.value.complete, true)
})

test('response: a choice outside the offered options is REJECTED, never coerced', () => {
  /* Snapping to the nearest option would invent a classification the model did not make. */
  const result = validateDecisionResponse({ answers: { grammar_error: true, error_category: 'spelling' } }, QUESTIONS)

  assert.equal(result.ok, false)
  assert.ok(result.errors[0].includes('not one of the offered options'))
})

test('response: a missing answer is reported missing, never defaulted', () => {
  const result = validateDecisionResponse({ answers: { grammar_error: true } }, QUESTIONS)

  assert.equal(result.ok, true)
  assert.deepEqual(result.value.missing, ['error_category'])
  assert.equal(result.value.complete, false)
  assert.equal(result.value.answers.error_category, undefined)
})

test('response: noul keeps an explicit abstention as a real answer', () => {
  const result = validateDecisionResponse({ answers: { grammar_error: 'unknown', error_category: 'other' } }, QUESTIONS)

  assert.equal(result.value.answers.grammar_error.value, null)
  assert.equal(result.value.answers.grammar_error.probability, null)
})

test('response: a nonsense noul answer is an error, not a false', () => {
  const result = validateDecisionResponse({ answers: { grammar_error: 'perhaps', error_category: 'tense' } }, QUESTIONS)

  assert.equal(result.ok, false)
})

test('response: carries confidence through when the provider sends it', () => {
  const result = validateDecisionResponse(
    { answers: { grammar_error: { value: true, confidence: 0.82 }, error_category: { value: 'tense', confidence: 2 } } },
    QUESTIONS,
  )

  assert.equal(result.value.answers.grammar_error.confidence, 0.82)
  /* Out of range is dropped rather than clamped into a number we cannot justify. */
  assert.equal(result.value.answers.error_category.confidence, null)
})

test('response: an answer to a question nobody asked is ignored', () => {
  const result = validateDecisionResponse({ answers: { grammar_error: true, error_category: 'tense', invented: 'x' } }, QUESTIONS)

  assert.deepEqual(Object.keys(result.value.answers), ['grammar_error', 'error_category'])
})

test('response: a non-object body is refused', () => {
  assert.equal(validateDecisionResponse('sorry, I cannot', QUESTIONS).ok, false)
  assert.equal(validateDecisionResponse(null, QUESTIONS).ok, false)
})

/* ---- client ---- */

const config = { decisions: { baseUrl: 'https://apinex.example/v1', apiKey: 'secret-key' } }

test('client: posts to /decisions with the server-side credential', async () => {
  let seen = null

  const client = createDecisionClient(config, async (url, options) => {
    seen = { url, options }

    return { ok: true, status: 200, json: async () => LIVE_RESPONSE }
  })

  const outcome = await client.decide({ model: 'free/jev-1.13', state: 's', questions: QUESTIONS, timeoutMs: 5000 })

  assert.equal(seen.url, 'https://apinex.example/v1/decisions')
  assert.equal(seen.options.headers.Authorization, 'Bearer secret-key')
  assert.deepEqual(JSON.parse(seen.options.body).questions, QUESTIONS)
  assert.equal(outcome.answers.error_category.value, 'tense')
})

test('client: an unusable answer throws instead of being acted on', async () => {
  const client = createDecisionClient(config, async () => ({
    ok: true,
    status: 200,
    json: async () => ({ answers: { grammar_error: true, error_category: 'spelling' } }),
  }))

  await assert.rejects(
    () => client.decide({ model: 'm', state: 's', questions: QUESTIONS, timeoutMs: 5000 }),
    error => error.code === 'provider-error' && /unusable answer/.test(error.message),
  )
})

test('client: maps transport failures to codes the gateway can act on', async () => {
  const status = code => createDecisionClient(config, async () => ({ ok: false, status: code, json: async () => ({}) }))

  await assert.rejects(() => status(401).decide({ model: 'm', state: 's', questions: QUESTIONS, timeoutMs: 100 }), error => error.code === 'auth')
  await assert.rejects(() => status(404).decide({ model: 'm', state: 's', questions: QUESTIONS, timeoutMs: 100 }), error => error.code === 'model-unavailable')
  await assert.rejects(() => status(429).decide({ model: 'm', state: 's', questions: QUESTIONS, timeoutMs: 100 }), error => error.code === 'rate-limited')
})

test('client: reports unconfigured rather than calling an empty URL', async () => {
  const client = createDecisionClient({ decisions: { baseUrl: '', apiKey: '' } }, async () => { throw new Error('must not be called') })

  assert.equal(client.configured(), false)
  await assert.rejects(() => client.decide({ model: 'm', state: 's', questions: QUESTIONS, timeoutMs: 100 }))
})
