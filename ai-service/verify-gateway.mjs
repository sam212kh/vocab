#!/usr/bin/env node
/**
 * Backend connectivity check for the Tetra AI Gateway.
 *
 *   npm run verify:gateway
 *
 * Calls GET /models with the server-side key and reports what came back. Prints the
 * model aliases, never the key. Exits non-zero on failure so CI or a deploy step can
 * gate on it. This is the only place model discovery is a deliberate action — the app
 * itself does not need it to serve a learner.
 */

import { loadConfig } from './config.mjs'

const { config, problems } = loadConfig()

if (problems.length) {
  console.error('Configuration problems:')
  for (const problem of problems) console.error(`  - ${problem}`)
  process.exit(2)
}

const { baseUrl, apiKey, model, models } = config.cloud

if (!baseUrl || !apiKey) {
  console.error('The gateway is not configured. Set AI_GATEWAY_URL and AI_GATEWAY_API_KEY (see .env.example).')
  process.exit(2)
}

console.log(`Gateway : ${baseUrl}`)
console.log(`Key     : set (${apiKey.length} chars, not shown)`)
console.log(`Model   : ${model || '(none)'}`)
console.log(`Offered : ${models.join(', ') || '(none)'}`)

const controller = new AbortController()
const timer = setTimeout(() => controller.abort(), 15000)

try {
  const response = await fetch(`${baseUrl}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: controller.signal,
  })

  if (response.status === 401 || response.status === 403) {
    console.error(`\nFAIL  HTTP ${response.status} — the gateway rejected the key.`)
    process.exit(1)
  }

  if (!response.ok) {
    console.error(`\nFAIL  HTTP ${response.status} from GET ${baseUrl}/models`)
    process.exit(1)
  }

  const body = await response.json().catch(() => null)
  const available = Array.isArray(body?.data) ? body.data.map(entry => entry.id) : []

  console.log(`\nOK    GET /models returned ${available.length} model(s).`)
  if (available.length) console.log(`      ${available.slice(0, 20).join(', ')}`)

  const missing = models.filter(alias => available.length > 0 && !available.includes(alias))

  if (missing.length) {
    console.error(`\nWARN  configured but not offered by the gateway: ${missing.join(', ')}`)
    process.exit(1)
  }
} catch (error) {
  console.error(`\nFAIL  ${error.name === 'AbortError' ? 'timed out after 15s' : 'could not reach the gateway'}`)
  process.exit(1)
} finally {
  clearTimeout(timer)
}
