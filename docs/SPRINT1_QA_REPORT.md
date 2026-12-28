# Sprint 1 QA Report — Learning Intelligence & Adaptive Lesson Selection

## Automated tests

```
npx vitest run       → 921/921 passing (0 failed)
npx vue-tsc -b --noEmit → clean, no errors
```

New/changed test files this sprint:

| File | What it covers |
|---|---|
| `src/services/lessonSelection.test.ts` (new) | All four decision branches (resume / verified / self-reported / choice-needed), priority ordering, and an explicit regression test asserting the route never resolves to the old hardcoded `oxford-elementary-01` unit. |
| `src/services/learningContext.test.ts` (new) | `contextFromDomainTags()` — everyday/professional/mixed/untagged cases. |
| `src/stores/skillProfile.test.ts` | Added: contexts start null, context-tagged writes don't touch `current` or the other track, independence between tracks, legacy-profile migration to explicit nulls. |
| `src/stores/performance.test.ts` | Added: untagged events stay `context: null`, `summarizeAllByContext()` isolates professional from everyday evidence for the same skill, the all-context summary still includes everything. |
| `src/services/guidedLearning.test.ts` | Added: a word at evidence stage 'recognized'+ elsewhere skips Learn/Practice with zero in-lesson attempts; mere 'exposed' does NOT skip Practice; zero evidence anywhere behaves exactly as before. |
| `src/services/progressViews.test.ts`, `recentActivity.test.ts`, `skillGap.test.ts` | Fixture updates only (added the new required `context` field to hand-built `PerformanceEvent` objects) — no behavioral change, fixed to satisfy the type checker. |

## Manual verification (dev server + Playwright, headless Chromium)

Three learner states were seeded directly into `localStorage` (matching the
real store envelope format) and the Dashboard loaded fresh for each, at
both 390×844 (mobile) and 1280×900 (desktop):

| State | `selfReportedLevel` | `skillProfile.vocabulary.current` | CTA shown | Reason text shown |
|---|---|---|---|---|
| No signal at all | `null` | none | **"Choose your starting point"** | "We don't have enough information yet to recommend a starting point — choose a course, or take the placement test." |
| Self-reported only | `'A2'` | none | "Start your first lesson" | "Based on your own A2 estimate (not verified) — take the placement test for a confirmed starting point." |
| Verified placement | `'B1'` (ignored) | `{level: 'B2', source: 'verified'}` | "Start your first lesson" | "Your placement test verified B2 vocabulary — starting there." |

Screenshots: `docs/qa-screenshots/sprint1-lesson-selection/` — `desktop_choice_needed.png`,
`desktop_self_reported.png`, `desktop_verified.png`, and the `mobile_*` equivalents.

This confirms, against the real running app (not just unit tests):
- The "choice-needed" case genuinely changes the button label and route —
  it does not silently fall through to a lesson.
- A verified estimate correctly takes priority over a self-reported one
  even when they disagree (B1 self-reported vs. B2 verified → B2 used).
- The reason text is visible and correctly distinguishes "verified" from
  "not verified" language, satisfying "the learner must always know why
  this lesson was selected" without any Dashboard redesign — one line of
  text was added under the existing CTA.

RTL/Persian rendering of this specific CTA was not separately
screenshotted this sprint (out of scope — no new Persian strings were
added beyond two short label keys, which follow the existing i18n
pattern used throughout `locale.ts`).

## Regression safety

- `guidedLearning.ts`'s change is purely additive (`attempted(...) ||
  masteredElsewhere(...)`) — it can only make more lesson steps
  completable, never fewer, so no existing learner's course progress can
  move backward.
- `skillProfile.ts` and `performance.ts` changes are additive fields with
  explicit migration defaults (`null`, not inherited/invented values) —
  verified by the legacy-migration test in `skillProfile.test.ts`.
- Every pre-existing test in the 921-test suite passed unchanged except
  the three fixture files that needed the new required `context` field
  added to hand-built test objects (a type-level fix, not a behavior
  change — confirmed by re-running the full suite after the fix).

## Unresolved limitations (carried into the docs, not hidden)

- Course selection only has one real lever today: CEFR band via the
  Oxford series. There is no leveled professional-track course to route
  into, so `track`/`skillFocus` in `InitialLessonDecision` are currently
  always `'everyday'`/`'vocabulary'` — honestly documented in
  `ADAPTIVE_LESSON_SELECTION.md`, not hidden.
- Most evidence sources still don't tag `context` on each attempt (only
  career and conversation evidence do). `learningRecommendation.ts`
  doesn't yet consume the new `summarizeAllByContext()`.
- Placement itself still produces a single general estimate, not a
  per-context one.
- No change was made to `public/data/manifest.json` — the CEFR-band
  mapping lives in code (`lessonSelection.ts`), which means it must be
  kept in sync by hand if course IDs ever change.

These are the explicit boundaries of Sprint 1 per the brief ("do not
build full dual-track curricula, Challenge Lab, or Dashboard redesign")
and are the natural starting points for the next sprint.
