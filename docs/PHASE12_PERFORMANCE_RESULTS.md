# Phase 12 — Performance Results (Before / After)

## Summary

Root cause of the general "everything feels slow" complaint: **no caching anywhere in the content-loading layer.** Every view re-fetched the vocabulary manifest/lessons (and, for Daily Journey, the entire grammar/real-life/listening/career libraries) from the network on every single visit, with `cache: 'no-store'` explicitly disabling even the browser's own HTTP cache. Fixed with in-memory, per-session memoization — no second data store, no behavior change, same versioned cache-busting the app already used.

## Before / after — repeat navigation (the real-world usage pattern)

Measured via real in-app SPA navigation (clicking sidebar links), production build, identical dataset (2 saved hard words, same course/lesson set) both times.

| Scenario | Before | After |
|---|---|---|
| Hard Words Practice, 1st visit | 17 requests | 17 requests *(unavoidable — nothing to cache yet)* |
| Hard Words Practice, 2nd visit (same session) | 17 requests | **0 requests** |
| Hard Words Practice, 3rd visit (same session) | 17 requests | **0 requests** |
| Repeat Mode (Hard), any visit after Hard Words Practice already ran | 17 requests | **0 requests** |
| Daily Journey, 1st visit | 68 requests | 68 requests *(unavoidable — nothing to cache yet; now fetched concurrently instead of serially)* |
| Daily Journey, 2nd+ visit (same session) | 68 requests | **0 requests** |

Over a realistic session (a learner opens Hard Words 3 times and Daily Journey 2 times, which is a conservative estimate of normal use), that's **119 requests before → 68 after** — and the gap widens every additional visit, since the "after" cost per repeat visit is fixed at zero while "before" scaled linearly with visit count.

## Bundle size — before / after

No bundle-size change was made (none was warranted — see findings #5). Confirmed unchanged:

| | Before | After |
|---|---|---|
| Shared chunk (`index-*.js`) | 238.16 KB raw / 85.85 KB gzip | 238.33 KB raw / 85.91 KB gzip |
| Largest route chunk (`JourneyView`) | 55.73 KB raw / 18.13 KB gzip | 55.73 KB raw / 18.13 KB gzip |

(The few-hundred-byte shared-chunk delta is the new cache/memoization code itself — noise-level.)

## Regression test results

- `npx vue-tsc -b`: clean, no errors, both before implementing fixes and after.
- `npx vitest run`: **840/840 passing** (6 of which are new — `hardWordsLookup.test.ts`, added this phase to cover `resolveFullHardWords`'s found/unmatched/dedup/early-stop/partial-failure behavior).
- Two existing test files needed updates, both mechanical (not behavior changes): `vocabulary.test.ts` and `hardWordsLookup.test.ts` now call a new `clearVocabularyCache()` helper in `afterEach` (each test exercises its own fetch mock and expects a fresh network call — the point of the fix is that *production* code reuses results, so tests must still get a clean slate per case). `vocabulary.test.ts`'s two `fetch` call-signature assertions were updated to match the dropped `{cache: 'no-store'}` argument.
- Live smoke test (Playwright, production build) across Dashboard, Lessons, Practice, SRS Review, Hard Words, Repeat Mode, Daily Journey, Progress, Cloze, Listening, Conversation — mobile (390×844) and desktop (1280×800): **0 console errors** on every route, both viewports.

## Task D / Task H functionality verification (must still work — explicit requirement)

Re-ran the Hard Words multi-meaning + consistency checks from the earlier session work against the **rebuilt** production bundle:
- Hard Words Practice and Repeat Mode report the same count (3 saved / 2 playable) and the same honest "2 of 3 have audio..." message.
- "adequate" renders its own 3 verified meanings (کافی / مناسب / قابل قبول) with examples, correctly distinct from "obtain"'s meanings — confirming the earlier `WordMeaningsBlock` reactivity fix (finding #4) still holds after the caching changes.
- Zero console errors in either flow.

No learner-facing behavior changed: same meanings, same examples, same SRS scheduling, same Hard Words membership rules. Only *how many times* already-correct content gets re-downloaded changed.

## Performance budgets (Phase 6)

Chosen to be meaningful without being brittle under CI's variable hardware — budgets on durable, deterministic quantities (byte counts, request counts), not wall-clock milliseconds:

| Budget | Threshold | Rationale |
|---|---|---|
| Shared JS chunk (`index-*.js`), gzip | ≤ 120 KB | Current: 85.9 KB. Headroom for growth; catches an accidental new eager dependency in the shared chunk before it ships. |
| Any single route-level JS chunk, gzip | ≤ 30 KB | Current max: 18.1 KB (`JourneyView`). Route code is already lazy-loaded; this catches a view quietly growing a heavy dependency. |
| `/data/*` requests on a **repeat** visit to the same route within a session | 0 for manifest/lesson/content-loader fetches | This is the exact property finding #1 fixes — a regression here (someone reintroducing `cache: 'no-store'` or removing the memoization) is a request-count assertion, not a timing one, so it's deterministic in CI. |
| vocabulary manifest payload | ≤ 200 KB raw | Current: 116 KB. Content keeps growing; this is a tripwire, not a hard ceiling — bump deliberately if content growth legitimately needs it. |

Not budgeted: FCP/LCP/INP/CLS in CI. This environment's network throttling didn't reliably apply to loopback connections (see baseline doc), and CI hardware variance makes millisecond thresholds flaky by nature — exactly the kind of brittle test Phase 6 says to avoid. These remain useful for manual, real-device spot checks, not automated gates.

## Remaining bottlenecks (not fixed this round — see findings doc for detail)

1. Daily Journey's cold-cache cost (68 requests, paid once per session) could be reduced further by having the planner request *only* the subset of grammar/real-life/listening content a given day's plan actually uses, instead of the whole library. Higher regression risk (changes planner selection logic), deferred.
2. `stores/wordProgress.ts` and `stores/journey.ts` are imported both statically and dynamically, preventing them from forming their own chunk. Minor, low-impact, deferred.

## Deliverables

- `docs/PHASE12_PERFORMANCE_BASELINE.md` — raw measurements before optimization.
- `docs/PHASE12_PERFORMANCE_FINDINGS.md` — ranked root causes.
- `docs/PHASE12_PERFORMANCE_RESULTS.md` — this file.
