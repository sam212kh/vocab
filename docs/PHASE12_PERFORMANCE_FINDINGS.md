# Phase 12 — Ranked Bottleneck Findings

Ranked by actual measured user impact, not ease of fix.

## 1. (Fixed) No caching anywhere in the content-loading layer — the dominant bottleneck

**Root cause:** `loadManifest`/`loadLesson` (`src/services/vocabulary.ts`) and the equivalent loaders in `grammarContent.ts`, `realLifeContent.ts`, `listeningContent.ts`, `careerContent.ts`, `transferContent.ts` all called `fetch()` with `cache: 'no-store'` (forcing the browser to ignore its HTTP cache) and had **no in-memory memoization**. Every view's `onMounted` called these fresh, every single time, with zero reuse within the same session.

**Affected routes:** every route that reads vocabulary/grammar/real-life/listening/career content — effectively the whole app. Worst-hit: Hard Words Practice, Repeat Mode (Hard mode), Daily Journey.

**Measured impact:**
- Hard Words Practice/Repeat Mode: 17 requests, *every single visit*, to resolve 2 saved words.
- Daily Journey: 68 requests, *every single visit* — a full sequential walk of the grammar/real-life/listening/career libraries.
- This is architecture-level waste that compounds with every navigation a learner makes, which is the most plausible explanation for "the app feels slow everywhere, all the time" (as opposed to one slow screen) — it isn't one broken page, it's every page re-paying a cost that should only be paid once per session.

**Reproduction:** click Hard Words → Dashboard → Hard Words → Dashboard → Hard Words (or any two routes) and count `/data/*` requests per visit. Request count was identical on every visit before the fix.

**Fix:** in-memory, per-session memoization (a cached `Promise` per manifest, a `Map<url, Promise>` per lesson/topic/scenario/activity/section), keyed by the same versioned URL the app already uses for cache-busting — so a real content update (manifest version bump) still invalidates correctly. Removed the `cache: 'no-store'` override so the browser's own HTTP cache can also help across hard reloads. No second data store introduced; this reuses the exact loaders every view already calls.

**Regression risk:** low. The versioned URL (`?v=<manifest.version>`) is the existing, already-correct invalidation key; failed fetches clear their own cache entry before rethrowing, so a transient network failure never "poisons" the cache. Verified: 840/840 existing tests pass, plus 6 new tests for the one net-new file (`hardWordsLookup.ts`) and updated assertions for the loaders whose `fetch()` call signature changed (dropped the `{cache:'no-store'}` second argument).

## 2. (Fixed) Daily Journey built its plan with sequential, not concurrent, fetches

**Root cause:** `journeyContent.ts`'s `loadContentSnapshot` loaded every grammar topic, every real-life scenario, and every listening activity in a `for...of` loop with `await` inside — one request at a time, waiting for each to finish before starting the next — instead of `Promise.all`.

**Measured impact:** on a cold cache (first visit of the session, or after a real content update), this serializes dozens of round trips that could otherwise overlap. Combined with finding #1, this made the *first* Daily Journey build in a session needlessly slow even before considering caching.

**Fix:** switched the three loops to `Promise.all(...map(...))`. Same data fetched, same fallback behavor (`safe()` wrapper unchanged, still never throws), just concurrent instead of serial.

**Regression risk:** low — pure reordering of independent, side-effect-free fetches; each `safe()`-wrapped call already tolerated individual failures identically regardless of ordering.

## 3. (Confirmed fine — no change needed) `hardWordsLookup.ts` scanning

Phase 12 explicitly asked whether `resolveFullHardWords` scans all courses on every invocation, and whether a second indexed lookup structure was warranted. It does scan on every call (by design — it has to find which lessons contain the saved words), but after fixing #1, repeat invocations hit `loadLesson`'s own cache and cost nothing beyond iterating already-in-memory arrays. Building a separate persistent index would have meant a second vocabulary data structure to keep in sync with the real one — exactly what the task said not to do. The caching fix resolves the actual measured cost without that risk.

## 4. (Found and fixed as part of Task D investigation — correctness, not raw perf) `WordMeaningsBlock.vue` non-reactive computed

While auditing the multi-meaning rollout for "expensive computed properties" and "components unnecessarily recreated," found that `const meanings = getMeanings(...)` was a plain `const`, not a Vue `computed()`. When the same component instance is reused across words (e.g., clicking "Next" in Hard Words Practice or Review), `meanings` never recalculated — so the meanings list visibly got stuck on the *previous* word while the word/pos text (bound directly in the template) updated correctly. Already fixed this session (wrapped in `computed()`) and verified live. Listed here because it was found during this investigation, not a new finding.

## 5. (Checked, no action needed) Everything else in scope

- **Locale DOM-translation bridge** (`installLocaleDomBridge` in `locale.ts`): walks the whole `document.body` subtree on every DOM mutation. Measured directly (temporary instrumentation, removed after measuring): 6 calls / 6.8 ms total over a 6-second interactive window on Repeat Mode. Negligible at current DOM sizes (267–639 nodes); not a bottleneck.
- **Storage layer** (`versionedStorage.ts`): `save()` does a synchronous `JSON.stringify` + `localStorage.setItem` once per discrete action (not duplicated by any deep watcher). Benchmarked: ~3 ms for a synthetic 3,000-entry word-progress object (578 KB serialized) — bounded and acceptable even for a very long-time user.
- **`vocabularyMeanings.ts`** (`getMeanings`, `pickReviewPrompt`): O(pool size) per call, but pool sizes are realistically tens to low hundreds of words; cost is sub-millisecond. No action needed.
- **Examples rendering**: already behind a native `<details>` (collapsed by default) in `WordMeaningsBlock.vue` and every screen that shows examples — DOM nodes exist but are hidden, not an expensive re-render concern at typical 2–4 examples per word. No virtualization needed at this scale.
- **Career section loop** in `journeyContent.ts`: already bounded to 2 sections (`general`, `remote`) — not parallelized, not worth it at that size.
- **Bundle size / code splitting**: already route-level lazy-loaded; no single oversized chunk found.

## Not fixed (flagged, lower priority / higher risk)

- Vite's build output warns that `stores/wordProgress.ts` and `stores/journey.ts` are both dynamically imported (by the router) *and* statically imported (by several views/composables), which prevents them from being split into their own chunk. Low impact (both are small stores) — a genuine but minor code-splitting improvement, deferred since it touches import graphs across ~20 files for little measured benefit.
- Daily Journey's planner still *fetches* the entire grammar/real-life/listening library on a cold cache (just once per session now, concurrently) even though a given day's plan only uses a few items from each. Scoping the fetch itself (e.g., only load a deterministic subset) would reduce the cold-cache cost further, but changes planner selection behavior and was judged higher-regression-risk than the caching fix for the impact gained — not attempted this round.
