# AI Gateway, Model Routing & the Decisions API

How this app reaches a model, how model choice is configured, and — stated plainly — which
parts have been verified against the live Gateway and which have not.

Date: 2026-12-02.

## Architecture

```
Browser (Vue)
  │   only ever talks to this app's own service. Holds no credential.
  ▼
ai-service/  (Node)
  │   holds AI_GATEWAY_API_KEY and AI_DECISIONS_API_KEY
  ├── Chat Completions ──► POST {gateway}/chat/completions
  └── Decisions (JEV)  ──► POST {decisions}/decisions
```

The browser never receives a Gateway, APInex, admin or provider credential. Three
independent guards enforce that, not one:

1. `loadConfig` **refuses to start** if any `VITE_*` variable matches
   `API_KEY|SECRET|TOKEN|PASSWORD`. Vite inlines `VITE_*` into the bundle, so such a key
   would already be public. Covered by `ai-service/gateway.test.mjs`.
2. `tests/gatewaySecrets.test.ts` scans every file in `src/` and fails if client code reads
   a secret-shaped `VITE_` variable, names a server-side key variable, calls the Gateway
   host directly, or hardcodes a provider model id in a component.
3. The built bundle was grepped for the key names and the Gateway host. Neither appears.

## No new gateway was built

The existing `cloud` provider in `ai-service/providers.mjs` was **already** an
OpenAI-compatible chat-completions client: `POST {baseUrl}/chat/completions` with
`Authorization: Bearer`, a `GET {baseUrl}/models` health check, and full error mapping. The
Tetra Gateway speaks exactly that. So the integration is configuration plus a model
registry — not a second gateway, provider manager, billing system or admin dashboard.

The provider id stays `cloud`. Renaming it would ripple through the client, the request
validators and their tests for no behavioural gain. **The Gateway is that provider.**

## Configuration

Server-side only. Full list with comments in `.env.example`.

| Variable | Meaning |
|---|---|
| `AI_GATEWAY_URL` | `https://ai.tetraflow.cloud/v1` |
| `AI_GATEWAY_API_KEY` | project key — **never** a `VITE_` variable |
| `AI_GATEWAY_MODEL` | default chat model; defaults to `gemini-tutor` once URL+key are set |
| `AI_GATEWAY_MODELS` | ids offered in AI Settings |
| `AI_MODEL_CATALOG_TTL_MS` | catalog cache lifetime (default 5 min) |
| `AI_ALLOW_PAID_FALLBACK` | `1` to permit a free→paid fallback. Default: blocked |
| `AI_DECISIONS_URL` | Decisions base URL; defaults to the Gateway |
| `AI_DECISIONS_API_KEY` | APInex credential (falls back to `APINEX_API_KEY`) |

The older `CLOUD_API_BASE_URL` / `CLOUD_API_KEY` / `CLOUD_MODEL` names still work.
`AI_GATEWAY_*` wins where both are set.

**There is no `VITE_` gateway variable.** It was added at first, as the task specified, then
removed: nothing read it. AI Settings reads `/api/ai/providers` from this app's own service,
which holds the key — so the browser is never told the Gateway's address at all. Keeping an
unread variable would have implied the browser talks to the Gateway, which it must not: it
has no key and would get a 401. A test asserts `.env.example` declares no
`VITE_AI_GATEWAY*`.

Real server-side values go in **`.env.ai.local`** (gitignored), loaded by
`npm run start:ai` via Node's `--env-file-if-exists`. `.env.example` is a committed
template and every value in it is a placeholder; a test fails if anything in it has the
length and shape of a real credential.

### Per-feature routing

Each feature is a logical alias for a job the app does. The model behind it is pure
configuration, so it changes without touching a single Vue component.

| Feature | Capability | Endpoints it serves |
|---|---|---|
| `conversation` | chat | chat, express, interview answer, lab scenario turn |
| `grammar` | chat | evaluate sentence |
| `writing` | chat | evaluate writing, prompt evaluation |
| `exercise_generation` | chat | lab answer |
| `reading_analysis` | chat | summary |
| `vocabulary` | chat | assist |
| `assessment` | **decision** | `/api/ai/decision` only |

Per feature, all optional: `AI_MODEL_<FEATURE>`, `_FALLBACK`, `_MAX_TOKENS`, `_TIMEOUT_MS`.
An unset feature uses the Gateway's default model, which is exactly how every endpoint
behaved before routing existed. An unset token limit or timeout leaves the endpoint's own
value in place — defaulting those to one global number would have truncated the endpoints
that legitimately need a larger budget.

`GET /api/ai/models` returns the live catalog **and** the resolved routing, so an operator
can see the whole mapping without reading the environment, and the UI never needs a model id.

## Capability is a hard boundary

A `chat` feature can only reach Chat Completions; a `decision` feature only the Decisions
API. The two take incompatible request bodies, so a crossed request is malformed, not
degraded. Enforced in four places:

- `FEATURE_CAPABILITY` fixes each feature's capability in code, not in config.
- `validateRouting` rejects a capability mismatch **at startup**, so the service does not
  boot misrouted.
- `runGeneration` (the chat pipeline) bails out if a route resolves to a non-chat capability.
- A test greps `server.mjs` to prove no chat endpoint names the `assessment` feature, and
  that every `feature:` string is a real chat feature — a typo there would silently disable
  routing for that endpoint.

## Fallbacks

Two independent layers, both explicit:

- **Model-level**, within the same provider, tried first. Allowed only when the fallback
  shares the primary's capability and is in the catalog.
- **Provider-level** (the pre-existing ollama↔cloud path), only when the request opts in
  with `allowFallback: true`. Responses carry `fallbackUsed: true`, so a learner is told.

**A free primary never falls back to a paid model** unless `AI_ALLOW_PAID_FALLBACK=1`.
A model with unknown pricing counts as paid, so the guard cannot be bypassed by a catalog
that omits price data. The blocked case is logged with its reason.

## Model ids are never invented

- The catalog comes from `GET /v1/models`. Ids are taken from the response, never from a
  list in this repo.
- A configured primary that is **not** in the live catalog is refused with
  `not-in-catalog`, except on the status endpoint, which reports it as `inCatalog: false`
  rather than erroring.
- When the catalog cannot be fetched, resolution still succeeds but carries
  `catalogVerified: false` — *"this model exists"* and *"we could not check"* are different
  facts and are not conflated.
- `familyOf()` groups ids (gemini, claude, gpt, deepseek, qwen, glm, kimi, minimax, grok,
  jev) **for display only**. Nothing routes by family, so a renamed family cannot break a
  feature.
- A catalog outage serves the last good list for status inspection. A cold start with no catalog
  returns `gateway-unavailable` for cloud generation; the service never silently routes around
  an unverified Gateway model.

## The Decisions API (JEV)

JEV is **not** a chat model with a different prompt. It takes a `state` plus typed
`questions` and returns one structured answer per question. Used for classification and
routing only — grammar error category, learner level, difficulty, activity choice, review
routing. Never for conversation, explanations, or any learner-facing prose.

`POST /api/ai/decision` is the server-side proxy. Every response is validated before use:

- a `choice` answer outside the offered criteria is **rejected, never coerced** — snapping
  to the nearest option would invent a classification the model did not make;
- a missing answer is reported in `missing`, never defaulted;
- an answer to a question nobody asked is dropped;
- `noul` keeps an explicit abstention as a real answer, but rejects a nonsense one rather
  than reading it as `false`;
- `confidence` is carried through when present, and dropped when out of range rather than
  clamped to a number that cannot be justified.

A failed or unusable decision returns **no answers at all**, with an error code. There is no
fallback to a chat model: prose dressed up as a classification would be acted on as if it
were one.

## Verified against the live Gateway (authenticated)

Run 2026-12-02 with the real project key, via `npm run verify:gateway` and the app's own
service. These are measurements, not expectations.

**The catalog contains exactly two models:**

```
GET /v1/models  →  gemini-tutor, gemini-default
```

That is the whole catalog. **No Claude, GPT, DeepSeek, Qwen, GLM, Kimi, MiniMax, Grok or
JEV model is offered by the Gateway today.** The multi-model registry, per-feature routing
and capability separation are all in place and tested — but there is currently nothing other
than Gemini to route to. Setting e.g. `AI_MODEL_GRAMMAR=claude-sonnet` is correctly refused
with `not-in-catalog`.

**The Gateway resolves aliases itself.** A request for `gemini-tutor` came back reporting:

```json
"model": "free/gemini-4-hydrogen"
```

So `free/gemini-4-hydrogen` — the exact id the task said must never be hardcoded in a
frontend component — is produced *by the Gateway*, never written in this repo. It also
confirms the alias maps to a `free/` model, which is why the free→paid fallback guard is
not hypothetical.

**End-to-end grammar correction through the whole chain:**

| Measure | Result |
|---|---|
| `POST /api/ai/evaluate-sentence` | `HTTP 200` |
| Input | `She go to school yesterday.` |
| Corrected | `She went to school yesterday.` |
| Persian explanation | `فعل «go» را به زمان گذشته «went» تغییر دهید.` |
| Latency | 7.27 s |
| Tokens | 1460 prompt + 405 completion |
| `fallbackUsed` | `false` |
| Validator warnings | none |

The key appeared in neither the response body nor the service log.

**Per-feature routing, live:** all six chat features resolved to `gemini-tutor` with
`inCatalog: true`; `assessment` reported `capability: decision`, `model: null`,
`error: not-configured` — correct, because a decision feature is given no default model.

### `/v1/decisions` is live on the Gateway (as of 2026-12-03)

It was **not** on 2026-12-02 — `POST /v1/decisions` returned `404 Not Found` with and
without a bearer token, while `/v1/chat/completions` returned `401`. On 2026-12-03 the same
request returns `400 {"detail":"state must be a non-empty string"}`: the route exists and
validates the documented body. **No separate APInex credential is needed** — the Gateway
key covers both capabilities, so `AI_DECISIONS_URL` can stay unset and default to the
Gateway.

`free/jev-1.13` works, and is reachable **even though it does not appear in
`GET /v1/models`**. That catalog is chat-only; `/v1/decisions/models` returns 404 and
`GET /models?capability=decision` ignores the filter. So a decision model id **cannot** be
validated against the catalog, and `/api/ai/models` reports `inCatalog: null` for the
`assessment` feature rather than `false` — reporting false would be wrong, not merely
unhelpful.

#### The real response shape differs from the task's example

Captured live, and the tests now assert against this verbatim rather than the example:

```json
"answers": {
  "grammar_error":  { "type": "noul", "noul": 0.98 },
  "error_category": { "type": "choice", "choice": "tense",
                      "probabilities": { "tense": 0.88, "subject_verb": 0.12, "other": 0 },
                      "confidence": 0.82 }
}
```

Two things the task's example did not show, both of which changed the reader:

1. **The value sits under a key named after the question type** (`noul`, `choice`), not
   under `value`. The first implementation looked for `value`/`answer` and would have
   reported every answer as *missing*.
2. **`noul` is a probability, not a boolean.** Reading `0.98` as a truthy boolean happens to
   give the right answer; reading `0.51` that way turns a coin toss into a confident "yes"
   and mis-teaches the learner. So the probability is kept as the primary fact, `value` is
   which side of 0.5 it fell on, and `confidence` is `|2p - 1|` — the distance from a coin
   toss. A 0.51 answer therefore arrives with confidence `0.02` and can be refused. Covered
   by a test named for exactly that case.

A probability returned for an option that was never offered is an error, not noise, and an
answer whose declared `type` disagrees with the question asked is rejected rather than
reinterpreted.

#### Verified end-to-end through our own proxy

```
POST /api/ai/decision  →  HTTP 200, 6.6 s
  grammar_error   value=true  probability=0.98  confidence=0.96
  error_category  value="tense"  confidence=0.85  probabilities={tense:0.9, subject_verb:0.1, other:0}
  missing=[]  complete=true
  meta: model=free/jev-1.13  capability=decision
```

Cost on the Gateway side: 355 input + 60 output tokens, `cost_tokens: 15`. The key appeared
in neither the response nor the service log.

## Test results

Actual runs, 2026-12-02:

```
test:ai       132 passed / 132   failed 0   (+61 new)
vitest       1180 passed / 1180  failed 0   (107 files, +4 new)
vue-tsc      clean
npm run build ok — bundle contains no key and no gateway host
```

`npm run verify:gateway` with a deliberately wrong key → `FAIL HTTP 401 — the gateway
rejected the key`; with the real key → `OK GET /models returned 2 model(s)`.
`POST /api/ai/decision` pointed at the Gateway → 502 `model-unavailable`, no answers, no
credential leaked.

## What has NOT been done

Named rather than glossed over, because the task asked for some of it explicitly.

- **No benchmarking.** Section 6 of the task — compare response quality, Persian
  explanation quality, conversation naturalness, latency, token consumption, provider
  failure behaviour **across models** — has not been done, and currently *cannot* be: the
  Gateway offers only the two Gemini aliases (see above), so there is nothing to compare
  against. One live grammar call was measured, which is a smoke test, not a benchmark.
  **Do not treat `gemini-tutor` as a benchmarked default**; it is the only real option today.
- **No comparison across model families.** The registry handles Claude / GPT / DeepSeek /
  Qwen / GLM / Kimi / MiniMax / Grok / JEV generically, but **none of them is currently
  offered by the Gateway**, so none has been exercised. Re-run `npm run verify:gateway`
  after the Gateway adds models; a configured id the Gateway does not offer is refused with
  `not-in-catalog` rather than attempted.
- **`number` and `text` question types are unobserved.** Only `noul` and `choice` have been
  seen on the wire. Both are read via the same type-named-key rule, so they should work, but
  that is inference from two observed cases, not a measurement. The
  request shape (`model`, `state`, `questions`, with `noul` / `choice` / `number` / `text`)
  matches what was documented. The response reader accepts both `answers` and `decisions`
  envelopes and both bare and `{value, confidence}` answers, because the real shape has not
  been observed. The first authenticated call may need the reader adjusted.
- **No feature consumes `/api/ai/decision` yet.** The capability, proxy, validation and
  typed client (`sendDecision` in `aiClient.ts`) are in place, tested, and now proven
  against the live model — but no learner-facing feature was switched over to
  decision-based classification. That changes teaching behaviour, so it is a separate
  decision; the honest sequence is to agree a confidence floor first, since JEV returns
  probabilities and this app's evidence rules already refuse to record a judgement it
  cannot support.
- **No existing feature's model was changed.** Every endpoint still resolves to the
  Gateway's default model unless a `AI_MODEL_<FEATURE>` variable is set. This is deliberate:
  routing is live and tested, but switching models without benchmarking them would be
  exactly the assumption the task warned against.

## Operational note

`.gitignore` contained a blanket `.*` rule that would have kept `.env.example` out of
version control. An explicit `!.env.example` negation was added, alongside explicit `.env`
/ `.env.*` rules so the protection survives any future edit to that blanket rule.

Separately, and **not changed**: that same `.gitignore` also ignores `tests` and `*.test.*`,
so the project's test files are not tracked by git. That is worth a decision — it is left
alone here because it affects the whole repo, not just this work.
