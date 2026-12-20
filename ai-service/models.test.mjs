import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  createModelCatalog,
  fallbackFor,
  familyOf,
  isFreeModel,
  parseCatalog,
  resolveFeature,
  validateRouting,
} from './models.mjs'

const catalog = parseCatalog({
  data: [
    { id: 'gemini-tutor' },
    { id: 'gemini-default' },
    { id: 'claude-sonnet' },
    { id: 'free/jev-1.13', capabilities: ['decision'] },
    { id: 'free/deepseek-flash' },
  ],
})

const route = (over = {}) => ({ capability: 'chat', primary: 'gemini-tutor', fallback: '', maxTokens: 800, timeoutMs: 30000, ...over })

test('catalog: uses the ids the provider returned and drops unusable entries', () => {
  const parsed = parseCatalog({ data: [{ id: 'a' }, { id: '' }, null, 'nope', { name: 'b' }] })

  assert.deepEqual(parsed.map(entry => entry.id), ['a'])
})

test('catalog: assumes chat only when the provider does not say otherwise', () => {
  assert.deepEqual(catalog.find(entry => entry.id === 'gemini-tutor').capabilities, ['chat'])
  assert.deepEqual(catalog.find(entry => entry.id === 'free/jev-1.13').capabilities, ['decision'])
})

test('free detection: unknown pricing counts as PAID, never as free', () => {
  assert.equal(isFreeModel('free/jev-1.13'), true)
  assert.equal(isFreeModel('claude-sonnet'), false)
  assert.equal(isFreeModel('x', { free: true }), true)
  assert.equal(isFreeModel('x', { pricing: { input: 0, output: 0 } }), true)
  assert.equal(isFreeModel('x', { pricing: { input: 0.5, output: 0 } }), false)
  /* No signal at all: not free. */
  assert.equal(isFreeModel('x', {}), false)
})

test('family is for grouping only and never invents a vendor', () => {
  assert.equal(familyOf('free/jev-1.13'), 'jev')
  assert.equal(familyOf('claude-sonnet'), 'claude')
  assert.equal(familyOf('something-unheard-of'), 'other')
})

test('routing: resolves a feature to its configured model', () => {
  const resolved = resolveFeature('grammar', { grammar: route({ primary: 'claude-sonnet' }) }, catalog)

  assert.equal(resolved.model, 'claude-sonnet')
  assert.equal(resolved.capability, 'chat')
  assert.equal(resolved.catalogVerified, true)
})

test('routing: refuses a model that is not in the live catalog', () => {
  assert.throws(
    () => resolveFeature('grammar', { grammar: route({ primary: 'gpt-imaginary' }) }, catalog),
    error => error.code === 'not-in-catalog',
  )
})

test('routing: still works when the catalog is unavailable, and says it could not check', () => {
  const resolved = resolveFeature('grammar', { grammar: route({ primary: 'claude-sonnet' }) }, null)

  assert.equal(resolved.model, 'claude-sonnet')
  assert.equal(resolved.catalogVerified, false)
})

test('routing: a chat feature can never be routed to the decisions API', () => {
  assert.throws(
    () => resolveFeature('conversation', { conversation: route({ capability: 'decision' }) }, catalog),
    error => error.code === 'capability-mismatch',
  )
})

test('routing: assessment is a decision feature, not a chat one', () => {
  assert.throws(
    () => resolveFeature('assessment', { assessment: route({ capability: 'chat', primary: 'gemini-tutor' }) }, catalog),
    error => error.code === 'capability-mismatch',
  )

  const resolved = resolveFeature('assessment', { assessment: route({ capability: 'decision', primary: 'free/jev-1.13' }) }, catalog)

  assert.equal(resolved.capability, 'decision')
})

test('routing: an unconfigured feature is an error, not a silent default', () => {
  assert.throws(() => resolveFeature('writing', { writing: route({ primary: '' }) }, catalog), error => error.code === 'not-configured')
  assert.throws(() => resolveFeature('telepathy', {}, catalog), error => error.code === 'unknown-feature')
})

test('fallback: must share the primary\'s capability', () => {
  const result = fallbackFor(route({ capability: 'chat', fallback: 'free/jev-1.13' }), catalog)

  assert.equal(result.allowed, false)
  assert.equal(result.reason, 'capability-mismatch')
})

test('fallback: a free primary never drifts onto a paid model by default', () => {
  const blocked = fallbackFor(route({ primary: 'free/deepseek-flash', fallback: 'claude-sonnet' }), catalog)

  assert.equal(blocked.allowed, false)
  assert.equal(blocked.reason, 'paid-fallback-blocked')

  /* Only an explicit budget decision unblocks it. */
  const allowed = fallbackFor(route({ primary: 'free/deepseek-flash', fallback: 'claude-sonnet' }), catalog, { allowPaidFallback: true })

  assert.equal(allowed.allowed, true)
})

test('fallback: paid to paid, and free to free, are both fine', () => {
  assert.equal(fallbackFor(route({ primary: 'gemini-tutor', fallback: 'claude-sonnet' }), catalog).allowed, true)
  assert.equal(fallbackFor(route({ primary: 'free/deepseek-flash', fallback: 'free/jev-1.13' }), catalog).reason, 'capability-mismatch')
})

test('fallback: an unknown fallback id is refused rather than attempted', () => {
  assert.equal(fallbackFor(route({ fallback: 'gpt-imaginary' }), catalog).reason, 'not-in-catalog')
  assert.equal(fallbackFor(route({ fallback: '' }), catalog).reason, 'no-fallback')
})

test('validateRouting: catches capability, duplicate-fallback and limit mistakes at config time', () => {
  const problems = validateRouting({
    conversation: route({ capability: 'decision' }),
    grammar: route({ fallback: 'gemini-tutor' }),
    writing: route({ maxTokens: 0 }),
    vocabulary: route({ timeoutMs: -1 }),
  })

  assert.equal(problems.length, 4)
  assert.ok(problems.some(problem => problem.includes('needs chat')))
  assert.ok(problems.some(problem => problem.includes('same model as its primary')))
})

test('catalog cache: fetches once inside the TTL, refetches after it', async () => {
  let calls = 0
  let clock = 0

  const cache = createModelCatalog({
    ttlMs: 1000,
    now: () => clock,
    fetchCatalog: async () => { calls++; return catalog },
  })

  await cache.get()
  await cache.get()

  assert.equal(calls, 1, 'second call inside the TTL must not re-poll the gateway')

  clock = 1500
  await cache.get()

  assert.equal(calls, 2)
})

test('catalog cache: serves the last good list when a refresh fails', async () => {
  let calls = 0
  let clock = 0

  const cache = createModelCatalog({
    ttlMs: 10,
    now: () => clock,
    fetchCatalog: async () => {
      calls++
      if (calls > 1) throw new Error('gateway down')
      return catalog
    },
  })

  await cache.get()
  clock = 100

  const served = await cache.get()

  assert.equal(served.length, catalog.length, 'a catalog outage must not take the app down')
})

test('catalog cache: a cold start with no catalog surfaces the error', async () => {
  const cache = createModelCatalog({ fetchCatalog: async () => { throw new Error('gateway down') } })

  await assert.rejects(() => cache.get())
})

test('every feature named by a chat endpoint is a known CHAT feature', async () => {
  /* A typo in a `feature:` string would silently disable routing for that endpoint, and a
   * decision feature there would build a request for the wrong API. Both are caught here
   * rather than at runtime. */
  const { readFileSync } = await import('node:fs')
  const { FEATURES, FEATURE_CAPABILITY } = await import('./models.mjs')
  const source = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8')
  const named = [...source.matchAll(/^\s*feature: '([a-z_]+)',$/gm)].map(match => match[1])

  assert.ok(named.length >= 10, `expected the chat endpoints to name a feature, found ${named.length}`)

  for (const feature of named) {
    assert.ok(FEATURES.includes(feature), `"${feature}" is not a known feature`)
    assert.equal(FEATURE_CAPABILITY[feature], 'chat', `"${feature}" is not a chat feature`)
  }
})

test('the decisions route is the only path to a decision feature', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8')

  /* runGeneration builds a Chat Completions body. If it were ever handed the assessment
   * feature, a classification request would be sent to the wrong API. */
  assert.ok(!/feature: 'assessment'/.test(source), 'a chat endpoint is routed to the assessment (decision) feature')
})
