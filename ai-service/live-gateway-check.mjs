import { test } from 'node:test'
import assert from 'node:assert/strict'

const enabled = process.env.RUN_LIVE_GATEWAY === '1'
const baseUrl = process.env.AI_SERVICE_URL ?? 'http://127.0.0.1:8788'
const aliases = ['gemini-tutor', 'gemini-default']

test('live Gateway aliases work through the application backend', { skip: !enabled }, async () => {
  const catalogResponse = await fetch(`${baseUrl}/api/ai/models`)
  assert.equal(catalogResponse.status, 200)
  const catalog = await catalogResponse.json()
  const offered = new Set(catalog.models.map(model => model.id))
  const available = aliases.filter(alias => offered.has(alias))

  assert.deepEqual(available, aliases, 'the verified Gateway catalog changed')

  for (const model of available) {
    const started = Date.now()
    const response = await fetch(`${baseUrl}/api/ai/evaluate-sentence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        learnerSentence: 'She go to school yesterday.',
        taskType: 'translate',
        promptEnglish: 'Say: She went to school yesterday.',
        explanationLanguage: 'persian',
        provider: 'cloud',
        model,
        allowFallback: false,
      }),
    })
    const body = await response.json()

    assert.equal(response.status, 200)
    assert.equal(body.meta.model, model)
    assert.equal(body.meta.fallbackUsed, false)
    assert.equal(body.evaluation.correctedSentence, 'She went to school yesterday.')
    assert.ok(body.meta.usage)
    console.log(JSON.stringify({ model, durationMs: Date.now() - started, usage: body.meta.usage, fallbackUsed: body.meta.fallbackUsed }))
  }
})
