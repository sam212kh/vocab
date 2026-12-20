import { test } from 'node:test'
import assert from 'node:assert/strict'

import { loadConfig } from './config.mjs'

/**
 * Tetra AI Gateway wiring. The Gateway is OpenAI-compatible, so it is configuration of the
 * existing `cloud` adapter rather than a new provider — these tests pin that mapping, and
 * pin the rule that matters most: the key is server-side only.
 */

const GATEWAY = 'https://ai.tetraflow.cloud/v1'
const base = { AI_PROVIDER: 'cloud', NODE_ENV: 'production' }

test('gateway: AI_GATEWAY_* configure the cloud adapter', () => {
  const { config, problems } = loadConfig({ ...base, AI_GATEWAY_URL: GATEWAY, AI_GATEWAY_API_KEY: 'proj-key' })

  assert.deepEqual(problems, [])
  assert.equal(config.cloud.baseUrl, GATEWAY)
  assert.equal(config.cloud.apiKey, 'proj-key')
})

test('gateway: defaults to the gemini-tutor alias and offers both aliases', () => {
  const { config } = loadConfig({ ...base, AI_GATEWAY_URL: GATEWAY, AI_GATEWAY_API_KEY: 'k' })

  assert.equal(config.cloud.model, 'gemini-tutor')
  assert.deepEqual(config.cloud.models, ['gemini-tutor', 'gemini-default'])
})

test('gateway: model selection stays configurable on the backend', () => {
  const { config } = loadConfig({ ...base, AI_GATEWAY_URL: GATEWAY, AI_GATEWAY_API_KEY: 'k', AI_GATEWAY_MODEL: 'gemini-default' })

  assert.equal(config.cloud.model, 'gemini-default')

  const listed = loadConfig({ ...base, AI_GATEWAY_URL: GATEWAY, AI_GATEWAY_API_KEY: 'k', AI_GATEWAY_MODELS: 'gemini-tutor, gemini-default' })

  assert.deepEqual(listed.config.cloud.models, ['gemini-tutor', 'gemini-default'])
})

test('gateway: a trailing slash on the URL does not produce a double slash', () => {
  const { config } = loadConfig({ ...base, AI_GATEWAY_URL: `${GATEWAY}/`, AI_GATEWAY_API_KEY: 'k' })

  assert.equal(config.cloud.baseUrl, GATEWAY)
})

test('gateway: no model is defaulted while the gateway is unconfigured', () => {
  /* Otherwise a missing URL or key surfaces later as a confusing model error. */
  const { config } = loadConfig({ NODE_ENV: 'production', AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'm' })

  assert.equal(config.cloud.model, '')
  assert.deepEqual(config.cloud.models, [])
})

test('gateway: refuses to start without a key when it is the default provider', () => {
  const { problems } = loadConfig({ ...base, AI_GATEWAY_URL: GATEWAY })

  assert.ok(problems.some(problem => problem.includes('AI_GATEWAY_API_KEY is required')))
})

test('gateway: the older CLOUD_* names keep working', () => {
  const { config, problems } = loadConfig({ ...base, CLOUD_API_BASE_URL: 'https://old.example/v1', CLOUD_API_KEY: 'k', CLOUD_MODEL: 'gpt-x' })

  assert.deepEqual(problems, [])
  assert.equal(config.cloud.baseUrl, 'https://old.example/v1')
  assert.equal(config.cloud.model, 'gpt-x')
})

test('gateway: AI_GATEWAY_* wins over a stale CLOUD_* value', () => {
  const { config } = loadConfig({ ...base, AI_GATEWAY_URL: GATEWAY, AI_GATEWAY_API_KEY: 'new', CLOUD_API_BASE_URL: 'https://old.example/v1', CLOUD_API_KEY: 'old' })

  assert.equal(config.cloud.baseUrl, GATEWAY)
  assert.equal(config.cloud.apiKey, 'new')
})

test('gateway: refuses to start if a secret is put in a browser-visible variable', () => {
  /* Vite inlines every VITE_ variable into the bundle, so this would ship the key to users. */
  for (const name of ['VITE_AI_GATEWAY_API_KEY', 'VITE_CLOUD_API_KEY', 'VITE_ADMIN_TOKEN']) {
    const { problems } = loadConfig({ NODE_ENV: 'production', AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'm', [name]: 'secret' })

    assert.ok(problems.some(problem => problem.startsWith(name)), `${name} was not rejected`)
  }
})

test('gateway: a non-secret VITE_ variable is still allowed', () => {
  const { problems } = loadConfig({ NODE_ENV: 'production', AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'm', VITE_AI_GATEWAY_URL: GATEWAY })

  assert.deepEqual(problems, [])
})

test('only the public env template is committable', async () => {
  const { readdirSync } = await import('node:fs')
  const { execFileSync } = await import('node:child_process')

  const root = new URL('..', import.meta.url).pathname
  const envFiles = readdirSync(root).filter(name => name === '.env' || name.startsWith('.env.'))

  const committable = envFiles.filter(name => {
    try {
      execFileSync('git', ['check-ignore', '-q', name], { cwd: root })

      return false
    } catch {
      return true
    }
  })

  assert.deepEqual(committable, ['.env.example'], `unexpected committable env files: ${committable.join(', ')}`)
  assert.ok(envFiles.includes('.env.ai.local'))
  assert.ok(envFiles.includes('.env.local'))
  assert.ok(envFiles.includes('.env.production'))
})

test('.gitignore exposes only the public env template', async () => {
  const { readFileSync } = await import('node:fs')
  const ignore = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8')
  const negations = ignore.split('\n').filter(line => /^!\s*\.env/.test(line.trim()))

  assert.deepEqual(negations, ['!.env.example'])
})

test('.env.example declares no browser-visible gateway variable', async () => {
  /* The browser is never told the gateway's address: it talks only to /api/ai/*. */
  const { readFileSync, existsSync } = await import('node:fs')
  const path = new URL('../.env.example', import.meta.url)

  if (!existsSync(path)) return

  const contents = readFileSync(path, 'utf8')
  assert.ok(!/^VITE_AI_GATEWAY/m.test(contents))
  assert.match(contents, /^AI_GATEWAY_API_KEY=your-gateway-api-key$/m)
  assert.ok(!/AI_GATEWAY_API_KEY=gw_[A-Za-z0-9_-]{20,}/.test(contents))
})
