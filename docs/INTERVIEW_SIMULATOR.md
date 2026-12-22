# Interview Simulator

## Status: VERIFIED COMPLETE for content; underlying engine pre-existed

The multi-turn interview engine (`LabScenario` with `kind: 'interview'`,
played through Engineering Lab's scenario player) already existed and was
already fully reusable — ladder structure (question → follow-up → clarify →
challenge/objection → trade-off), author-verified `facts[]` per concept so a
technical verdict is never invented, bilingual throughout. Before this
session only 1 of 8 declared interview topics had content
(`interview-senior-backend`); the other 7 were declared `planned` with no
file and were unreachable.

## What this session added

Seven full interview scenarios, each with 2 concepts (5–6 author-verified
facts each) and the full 5-step ladder, written in
`public/data/engineering-lab/scenarios/interviews/`:

- `laravel.json` — PHP/Laravel: service container (bind vs singleton),
  eager loading vs the N+1 query problem
- `architect.json` — Software Architect: modular monolith vs microservices,
  bounded context (DDD)
- `system-design.json` — token-bucket rate limiting, sharing rate-limit
  state across servers
- `database.json` — indexing (composite column order, write cost),
  transaction isolation levels
- `problem-solving.json` — time complexity, edge cases (verbal algorithm
  walkthrough, not code execution)
- `behavioral.json` — STAR method, resolving disagreement at work
- `remote.json` — asynchronous communication, timezone handoff

All 7 flipped from `planned` to `live` in
`public/data/engineering-lab/scenarios/manifest.json`, with correct
`file`/`cefrLevel`/`domainTags`/`estimatedDuration`.

## Verification performed

- `node scripts/validate-content.mjs` — including the dedicated
  `validateInterview()` check (every scenario has ≥4 steps covering
  `clarify`/`respond-objection`/`compare`, and the trade-off step names a
  concept with facts) — zero new errors or warnings.
- `tests/engineeringLabContent.test.ts` — updated 3 assertions that were
  deliberately pinned to the old "only 1 of 8 is live" state (see
  `ALL_LABS_COMPLETION_REPORT.md` for why that was a fix, not a weakening);
  all 20 tests in the file pass, confirming all 8 interviews are registered,
  structurally valid, and the senior-backend reference scenario's full
  ladder still runs end to end.
- `npx vue-tsc -b`, `npx vitest run` (126/126 files, 1326/1326 tests),
  `npm run build` — all clean.
- **Not done**: a real-browser playthrough of the new interview scenarios
  specifically (Engineering Lab's module/daily-task path was
  browser-verified in the prior task; the scenario player itself was not
  re-verified in-browser this round, only via the content validator and
  existing scenario-engine tests, which already cover the senior-backend
  reference scenario end to end and did not change behavior for the new
  ones — they use the identical engine).

## Gaps

None in the 8 interview topics requested by Phase 3's list (backend,
Laravel, system design, database, problem solving, behavioral all covered;
frontend/Vue and DevOps/AI-engineering interview topics were not in the
pre-existing manifest and were not added — a reasonable next unit if wanted).
