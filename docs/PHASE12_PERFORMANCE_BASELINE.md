# Phase 12 — Performance Baseline

Measured against a real production build (`npm run build` + `vite preview`, not the dev server), using Playwright/CDP since Lighthouse's Chrome binary could not be installed in this environment (no network access for `npx lighthouse`'s download).

## Method and an honest limitation

- Server: `vite preview` on `localhost:4173` serving `dist/`.
- Mobile emulation: 390×844 viewport, CDP `Emulation.setCPUThrottlingRate(4)`, CDP `Network.emulateNetworkConditions` (Slow-4G-like: 1.6 Mbps down / 750 Kbps up / 150 ms latency).
- Desktop: 1280×800, no throttling.

**Limitation:** CDP network throttling did not visibly affect `localhost` round-trips in this sandbox (FCP/DOMContentLoaded stayed in the 30–75 ms range across every route, throttled or not — i.e., the emulated latency was not actually being applied to loopback connections under headless Chromium here). Treat the raw FCP/LCP/CLS numbers below as **directional only** (they show relative route-to-route cost on a fast connection), not as what a user on a real mobile network would see. They are **not** a substitute for the request-count and byte measurements below, which do not depend on network emulation working correctly and are the basis for every finding in this report.

LCP was `null` on every route — Chromium's `largest-contentful-paint` buffered entry wasn't available via `getEntriesByType` at the point we queried it post-`networkidle`; not investigated further since it wasn't load-bearing for any finding here.

## Reliable measurements: requests, bytes, DOM size

| Route | DOM nodes | `/data/` JSON requests (cold) | Note |
|---|---|---|---|
| Dashboard | 267 | 1 (manifest) | |
| Lessons | 363 | 2 | |
| Practice | 289 | 2 | |
| SRS Review | 278 | 2 | |
| **Hard Words** | 316 | **18** | manifest + 16 concurrently-batched lesson files to resolve 2 saved words |
| Repeat Mode | 299 | 2 | |
| Daily Journey | 267 | 1 (on the Dashboard banner's precomputation) | see below — full cost is paid when `/journey` itself is opened |
| Progress | 639 | 2 | largest DOM tree of the routes checked |
| Cloze | 294 | 2 | |
| Listening | 348 | 2 | |
| Conversation | 306 | 2 | |

DOM sizes are all modest (267–639 elements) — no route showed evidence of unbounded list rendering or missing virtualization.

## Bundle sizes (production build)

- Route-level code splitting is already in place (`router/index.ts` uses dynamic `import()` per view) — confirmed via the build output: each view ships its own chunk (1–56 KB raw).
- Shared/eagerly-loaded chunk (`index-*.js`, loaded on every route): **238 KB raw / 85.9 KB gzip.**
- Largest route-level chunk: `JourneyView` at 55.7 KB raw / 18.1 KB gzip.
- No single oversized bundle; nothing here points to a bundle-size emergency.

## The two real bottlenecks (found via repeat-navigation measurement, not single-page load)

Single-page-load numbers above undersell the problem — the real cost shows up on **repeat navigation**, which is normal usage (a learner bounces between Dashboard ⇄ Hard Words ⇄ Journey constantly). Measured by clicking real sidebar links (client-side SPA navigation, not `page.goto` reloads) and counting `/data/*` requests:

**1. Hard Words Practice / Repeat Mode** — every single visit (1st, 2nd, 3rd, ...) re-issued the same 17 requests (1 manifest + 16 lesson files, concurrently batched) to resolve just 2 saved hard words. `src/services/vocabulary.ts`'s `loadManifest`/`loadLesson` used `fetch(..., { cache: 'no-store' })` with **no in-memory memoization**, so nothing was ever reused within a session.

**2. Daily Journey** — a single visit cost **68** `/data/*` requests: every grammar topic, every real-life scenario (30+), every listening activity, plus career sections and the transfer-pattern file — fetched **sequentially** (`for...of` with `await` inside, not even `Promise.all`), with the exact same `cache: 'no-store'` + no-memoization pattern repeated across `grammarContent.ts`, `realLifeContent.ts`, `listeningContent.ts`, `careerContent.ts`, `transferContent.ts`. Revisiting `/journey` a minute later re-did the entire 68-request waterfall from scratch, every time.

manifest.json itself: 116 KB raw / 9.7 KB gzip. Not large in isolation — the problem is request *count* and repetition, not payload size.

See `docs/PHASE12_PERFORMANCE_FINDINGS.md` for root causes and priority, `docs/PHASE12_PERFORMANCE_RESULTS.md` for the fix and before/after numbers.
