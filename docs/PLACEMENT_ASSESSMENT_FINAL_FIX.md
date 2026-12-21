# Placement Assessment Completion Failure — Root Cause & Fix

HEAD at time of fix: `184bd10f829b6bd8a6a983c1b7ffad0d3212ab9e` (this stage's changes are on top of it, uncommitted — no commit/push/deploy performed, per instruction).

## 1. Exact root cause

**`estimateLevel()` in `ai-service/assessment/engine.mjs` only ever returned a non-null CEFR level when some level reached ≥70% accuracy ("held"). Every other outcome — including the outcome a normal human learner produces — returned `level: null`.**

A level only counts as evidence when it has ≥6 answered items of ≥2 distinct types (`MIN_ITEMS_PER_LEVEL` / `MIN_TYPES_PER_LEVEL`). Given that, the accuracy bands were:
- `≥ 0.7` → `held` → real level returned.
- `0.4–0.7` → `borderline` → **discarded**, contributed nothing.
- `< 0.4` → `failed` → **discarded**, contributed nothing (even at A1, the floor of the ladder, where there is no lower level to fall back to).

Simulating the real engine (`ai-service/assessment/engine.mjs`) against realistic answer patterns, across all 4 placement skills (vocabulary, grammar, reading, listening), before the fix:

| Pattern | vocabulary | grammar | reading | listening |
|---|---|---|---|---|
| always correct (top learner) | B2 | B2 | B2 | B2 |
| always wrong (beginner) | **null** | **null** | **null** | **null** |
| alternating right/wrong | **null** | **null** | **null** | **null** |
| random 50/50 guesser | **null** | **null** | **null** | **null** |

Only a near-perfect learner ever got a result. A true beginner, an average learner, or anyone guessing got `level: null` on **every** skill.

### Why that breaks completion, not just scoring

`computeOverallPlacement()` (`src/services/adaptivePlacement.ts`) only counts a skill if `value.level && value.status !== 'not_assessed'`. With all 4 placement skills at `level: null`, `usable.length === 0`, so the overall result is `{ level: null, status: 'not_assessed' }`.

The mandatory-placement router guard, `hasValidPlacement()` (now `src/router/placementGuard.ts`), requires `profile.assessedOverall.level && status !== 'not_assessed'`. With the overall result above, this is permanently `false`.

**Net effect:** the learner goes through the entire PlacementView UI flow, reaches the `result` phase, sees a "Go to dashboard" button — and clicking it bounces them straight back to `/placement`, forever, because the router guard never considers placement valid. That is exactly "users can start the assessment, but the assessment does not fully finish or finalize." It affects the majority of real learners (anyone who isn't near-perfect), not an edge case.

## 2. Reproduction steps

1. Simulated the real engine functions directly (`createSelectorState` → `selectNextItem` → `recordAnswer` loop → `estimateLevel`) with always-wrong, alternating, and random-50/50 answer patterns, for all 4 placement-tested skills. All returned `level: null` (see table above).
2. Confirmed in a live isolated browser + isolated ai-service instance: seeded a profile with onboarding completed, ran the actual `/placement` UI, answered every item wrong or with a fixed wrong choice across vocabulary and grammar. Before the fix, this produced `assessedOverall.status: 'not_assessed'`, and navigating to `/` bounced back to `/placement`.

## 3. Files changed

- `ai-service/assessment/engine.mjs` — `estimateLevel()`: added two fallback paths before giving up (see §4). Single source of truth; re-exported unchanged by `src/services/cefrEstimator.ts`.
- `src/services/cefrEstimator.ts` — updated a stale doc comment that claimed "insufficient evidence yields level: null, never a guess" — no longer universally true.
- `src/services/placementSummary.ts` — `describeEstimate()`: a level placed via the new fallback paths (not "held") is no longer also listed as a "strength" when that same level is already listed as a weakness (was producing contradictory copy like "Reached A1" next to "Struggled at A1 (0/12 correct)").
- `src/router/placementGuard.ts` (new) — extracted `hasValidPlacement()` and `PLACEMENT_GATED` out of `src/router/index.ts`, with no `vue-router` import, so the guard is unit-testable without a DOM. No behavior change.
- `src/router/index.ts` — now imports the guard from `placementGuard.ts` instead of defining it inline.
- Tests: `ai-service/assessment/banks.test.mjs`, `src/services/placementSummary.test.ts`, `src/router/placementGuard.test.ts` (new) — see §9.

## 4. Fix implementation

In `estimateLevel()`, when no level is `held`:

1. **Borderline fallback** — if any sufficiently-sampled level is `borderline` (40–70% accuracy), return the highest such level with low confidence (`0.3`) and `evidenceQuality: 'low'`, with a note explaining it's borderline, not confident mastery. This is real, sufficiently-sampled evidence; discarding it was the defect.
2. **Floor fallback** — if no level is borderline, but A1 (the floor of the CEFR ladder) was sufficiently sampled and `failed` (<40% accuracy), return A1 with minimum confidence (`0.2`) and a note that it's a floor placement. A learner who fails even the easiest content is genuinely at or below the floor — that is a real result, not an absence of one.
3. Only when neither applies (genuinely too little data anywhere — e.g. a session interrupted after a handful of items) does the function still return `level: null, evidenceQuality: 'insufficient'`, matching the original, pre-fix behavior. This path is now the rare case, not the typical one.

No scores are fabricated: every returned level is backed by ≥6 real answered items of ≥2 types at that exact level, exactly as the existing sufficiency bar already required for "held" results. The fix only stops discarding sufficient evidence that didn't clear the 70% mastery bar.

## 5. Assessment bank validation

Re-verified per-level, per-skill item counts and type coverage (unchanged by this fix, confirmed still adequate):

| Skill | A1 | A2 | B1 | B2 | Total |
|---|---|---|---|---|---|
| vocabulary | 12 (4 types) | 12 (4 types) | 12 (4 types) | 12 (4 types) | 48 |
| grammar | 12 | 12 | 12 | 12 | 48 |
| reading | 6 (2 types) | 6 (2 types) | 6 (2 types) | 6 (2 types) | 24 |
| listening | 6 (2 types) | 6 (2 types) | 6 (2 types) | 6 (2 types) | 24 |

No C1/C2 content exists for any of the 4 placement skills — documented, pre-existing, and already handled gracefully (a learner who exceeds B2 falls back to re-answering lower untested levels via `fallbackLevelOrder`, confirmed in the browser test, not a new issue).

## 6. Skill-by-skill results (post-fix)

All 4 placement skills (vocabulary, grammar, reading, listening) — verified both via direct engine simulation and a real end-to-end browser run:

- **Valid question bank**: yes, for all 4.
- **Sufficient questions per level**: yes (table above).
- **Supported question types**: yes — multiple-choice, fill-blank, short-answer, matching (vocabulary/grammar); reading-comprehension, short-answer (reading); listening-comprehension, dictation (listening).
- **Answers submittable, scoring completes, valid result produced**: yes, for always-correct, always-wrong, borderline, and random patterns — confirmed null only for the genuinely-too-little-data edge case now, not the common case.

Writing and Speaking are explicitly **not** part of the placement flow (`PLACEMENT_SKILLS = ['vocabulary','grammar','reading','listening']` in `src/services/placementSummary.ts`), by existing, documented design — the UI says so verbatim on the intro screen. No AI Gateway call is made anywhere in the placement path (the assessment engine is fully self-contained, server-side, deterministic — confirmed by reading `ai-service/assessment/routes.mjs`, which never imports an AI provider). The brief's §5 concerns about AI Gateway availability/HTTP 503 for Writing/Speaking placement do not apply: those skills are never placement-tested at all, today, by design — not newly broken.

## 7. Persistence verification

- `src/stores/assessments.ts`: `recordAnswer` dedupes by `itemId` (a re-sent answer cannot duplicate); `recordResult` is append-only per session and never mutates a previous session's result; session history is capped (`MAX_SESSIONS = 50`) by trimming only `completed`/`abandoned` sessions, oldest first — never the active one, never a result.
- `src/stores/skillProfile.ts`: `recordAssessed`/`recordAssessedOverall` append to `history` and overwrite only the `assessed`/`assessedOverall` *current-pointer* fields — history itself is never deleted or rewritten.
- `ai-service/assessment/routes.mjs`: `complete` on an already-completed session returns 409 (not a silent no-op or duplicate result) — `PlacementView.vue`'s `finishCurrentSkill()` already expects and swallows exactly this 409 (pre-existing, documented in a code comment, not changed by this fix), making finalization idempotent against the UI's own retry path.
- No learner data was reset, deleted, or migrated destructively by this fix. No fabricated scores: see §4.

## 8. Router verification

`hasValidPlacement()` and `PLACEMENT_GATED` (now `src/router/placementGuard.ts`) are unchanged in logic — the defect was never in the router. Verified no regression to the Stage 9 onboarding/placement-guard fix:

- Fresh learner → `/onboarding`.
- Onboarding completed, no placement → `/placement` for any gated route.
- Onboarding completed, placement done (post-fix: `level` set, `status` `provisional` or `assessed`) → gated routes allowed, confirmed in a real browser (`/` after full placement completion lands on `/`, not bounced to `/placement`).
- Returning learner revisiting `/placement` → sees the normal intro screen (can retake); no forced restart.
- Full page reload on `/` after a completed placement → stays on `/` (no bounce).

## 9. Automated test results

**ai-service** (`node --test ai-service/assessment/*.test.mjs`): **26/26 pass**, including 2 new regression tests:
- `placement resolves a real level for realistic, non-perfect answer patterns (critical fix)` — asserts non-null results for always-wrong, alternating, and random-50/50 patterns across all 4 skills.
- `a true beginner is placed at the floor level, not left unassessed` — asserts the A1-floor-fallback specifically.

**Frontend** (`npx vitest run`): **1322/1322 pass** (125→126 test files, 1318→1322 tests), including:
- `src/services/placementSummary.test.ts` — new test: a failed/borderline level is never also listed as a strength (6/6 pass).
- `src/router/placementGuard.test.ts` (new) — 4/4 pass: fresh learner → false; pre-fix trap state (level null, status not_assessed) → false; post-fix state (level set, provisional) → true; fully-assessed state → true.

`npx vue-tsc -b`: clean, no errors.
`npm run build`: succeeds, 427.25 kB main bundle (unchanged from before this fix — this was a logic fix, not a UI/dependency change).

## 10. Real browser test results

Isolated headless Chromium profile (`/snap/bin/chromium`, scratch `--user-data-dir`), isolated `ai-service` instance (scratch port, scratch state directory, scratch `AI_ALLOWED_ORIGINS`), isolated Vite dev server — none of this touched the user's real browser, the running production `ai-service` instance (`/opt/english-upgrade/server.mjs`, left untouched throughout), or any real learner data. All test processes torn down afterward by exact PID (confirmed via `pgrep`/`ss` before and after).

Full journey, fresh learner → completed placement:
1. Fresh navigation → `/onboarding` (correct).
2. Seeded a completed-onboarding profile directly (bypassing onboarding UI, which was already verified in Stage 9) → navigated to `/placement` → stayed on `/placement` (not bounced to onboarding).
3. Clicked "Start placement test" → answered 72 items total across all 4 skills (vocabulary, grammar, reading, listening), deliberately wrong or with a fixed/arbitrary choice throughout (not cherry-picked to pass).
4. Reached the real **result** screen with genuine per-skill results: vocabulary A1 (3/8 correct, "Inconsistent at A1" — borderline fallback), grammar A1 (1/12 correct — floor fallback), reading A1 (0/6 and 0/6 — floor fallback), listening A1 (0/6 and 1/6 — floor fallback). No level was fabricated; every weakness note matches the real recorded accuracy.
5. `assessedOverall`: level `A1`, status `provisional`, evidenceQuality `moderate`.
6. Navigated to `/` → **landed on `/`**, not bounced back to `/placement`. This is the core bug, fixed and directly observed.
7. Full page reload on `/` → stayed on `/` (no bounce).
8. Returning learner revisiting `/placement` → normal retake intro, unaffected.

Before the fix, the same run (confirmed separately via direct engine simulation, §2) would have produced `level: null` on all 4 skills and left the learner permanently bounced at step 6.

## 11. Remaining limitations

- **Verified working**: CEFR engine now resolves a real level for realistic answer patterns (not just near-perfect ones); router guard correctly unblocks once a real level exists; finalization idempotency against duplicate `complete` calls; append-only persistence of results and history; full 4-skill real-browser completion; reload/returning-learner behavior.
- **Partially working / unchanged by this fix**: Writing and Speaking remain explicitly excluded from placement (pre-existing, documented design, not evaluated here as part of this fix since it's not what was broken).
- **Not implemented**: no change was made to the AI Gateway, Writing/Speaking assessment paths, or any UI copy beyond the one contradictory strength/weakness line in §1/§4 — none of that was implicated by the actual defect.
- **Not tested**: concurrent multi-device placement sessions, and the server's session-expiry path (sessions aging out naturally) — neither is touched by this fix and neither was reported as broken.

## 12. Strict-rules compliance

No learner progress reset. No fabricated scores (every new fallback level is backed by real, sufficient per-level evidence — see §4). Mandatory placement not bypassed — made reachable, not removed. No skill marked assessed without real evidence. No errors hidden — the genuinely-insufficient-data path still reports `insufficient` honestly. No AI evaluation replaced with invented results — no AI call exists in this path at all. No unrelated UI changes beyond the one copy fix directly caused by this change (§1/§4). No new auth dependency. **No commit, push, or deploy performed.**
