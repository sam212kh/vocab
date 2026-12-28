# AI Gateway hardening report

## Verified architecture

The browser calls only `/api/ai/*`. The Node service owns the Gateway URL and
`AI_GATEWAY_API_KEY`, and the Gateway owns provider resolution. The browser receives
logical aliases (`gemini-tutor`, `gemini-default`) but never a provider-resolved model id.

## Changes

- Cloud generation now fetches the live catalog before resolving a route or sending a request.
- Unavailable aliases return structured `model-unavailable`; a cold catalog failure returns
  `gateway-unavailable`. There is no implicit provider substitution.
- Feature routes no longer use the old unlisted-model bypass.
- `/api/ai/models` publishes only catalog-confirmed configured aliases and hides decision model
  ids because the chat catalog cannot validate that capability.
- All API errors carry a stable `code`; unexpected error logs contain codes only, not stack
  messages, learner text, credentials, or Authorization headers.
- Response metadata uses the logical alias and normalizes missing token counts to `null`, with a
  derived total only when both component counts exist.
- `.env.example` is a public placeholder template; `.env.ai.local` and other runtime env files
  remain ignored. No `VITE_AI_GATEWAY_*` variable is introduced.
- AI Settings displays the live model catalog and warns when a saved cloud alias is unavailable.

## Live verification

`npm run verify:gateway` returned exactly `gemini-tutor` and `gemini-default`.
The gated `RUN_LIVE_GATEWAY=1 npm run test:ai:live` test exercised both aliases through the
application backend and recorded latency, token usage, and `fallbackUsed: false`. The test is
not part of ordinary CI.

## Limitations

The Gateway currently exposes only Gemini aliases, so no cross-family benchmark is claimed.
Decision capability is separately configured and is not inferred from the chat catalog.
