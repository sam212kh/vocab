# Phase 11 — Implementation Log

Date: 2026-11-25

This is a living log of what's actually been built, stage by stage, per the
brief's own "divide into independently testable stages, don't implement
everything as one large unreviewable change" instruction. See
`docs/PHASE11_UX_AUDIT.md`, `PHASE11_PLACEMENT_ASSESSMENT.md`, and
`PHASE11_CURRICULUM_MAP.md` for the design/planning behind each stage.

## Stage 1 — Audit (done)

- `docs/PHASE11_UX_AUDIT.md`: live structural instrumentation (21 routes ×
  2 viewports) + architecture-derived findings. No horizontal overflow or
  console errors anywhere; 28-link flat nav with two mismatched grouping
  schemes; touch targets under 44px concentrated in chip-style pickers; no
  onboarding at all.
- Architecture reuse inventory (feeds §2 below): learner profile, skill
  profile, a fully-built but never-wired placement engine, a mature
  evidence/SRS/retention stack, and an already-working 7-stage thematic
  roadmap hidden inside `JourneyView.vue`.

## Stage 2 — Onboarding + Placement Assessment (done)

**New files**: `src/views/OnboardingView.vue`, `src/views/PlacementView.vue`,
`src/services/learnerProfileLabels.ts` (shared goal/day/duration labels,
deduplicated out of `ProfileView.vue`), `src/services/placementSummary.ts`
(+ `placementSummary.test.ts`).

**Data model**: added `LearnerProfile.onboardingCompletedAt: number | null`
and expanded `StudyDurationMinutes` from `15|30|45|60` to
`5|10|15|20|30|45|60` (the brief's requested 5/10/15/20/30 range, kept as a
superset rather than removing the longer options). No new stores — writes
go through the existing `learnerProfile` and `skillProfile` stores
(`skillProfile.recordVerified()` is now called for the first time anywhere
in the codebase).

**Routing**: `/onboarding`, `/placement`, `/learning-path` added to the
router, `router/modes.ts`, `router/titles.ts`, and the sidebar (Learning
Path only — onboarding/placement are one-time/on-demand flows, not
persistent nav items). A `router.beforeEach` guard sends a genuinely new
learner (no word-progress history, no journey sessions, `onboardingCompletedAt
=== null`) to `/onboarding`; anyone with existing history is marked
implicitly onboarded and never interrupted.

**Onboarding flow**: 5 steps (welcome, goals, self-assessed level, daily
duration, placement offer/skip) exactly per brief §11.2, writing into the
existing stores at each step.

**Placement test**: runs the existing, previously-unused server-side
adaptive assessment engine for vocabulary then grammar sequentially (the
only two skills with item banks — see
`PHASE11_PLACEMENT_ASSESSMENT.md` §2 for why, and why listening/reading/
writing/speaking show "not yet assessed" instead of a guessed level).
Supports pause (leaves the session `paused` server-side) and resume
(detects a `resumable` session on return). Result screen shows per-skill
level (or "not enough evidence yet" — a real, honest outcome, not a bug),
qualitative confidence, strengths/weaknesses derived from the evidence
record, the not-yet-assessed skill list, and a recommended next step
pulled from the real roadmap (`currentRoadmapStage()`), not a fabricated
unit number.

**Bugs found and fixed by actually running this end-to-end** (not just unit
tests — see §Testing):
1. A toast-notification pile-up: `learnerProfile.update()` and
   `skillProfile.selfReportLevel()` each push a toast unconditionally,
   which is correct for their normal one-shot callers (the Profile form's
   single Save button) but produced 5 stacked, overlapping toasts when the
   onboarding wizard called them once per step. Fixed by adding an optional
   `{ silent: true }` parameter to both, used only by the onboarding flow —
   every other existing caller keeps its toast exactly as before.
2. A real completion-flow bug: the server auto-completes an assessment
   session once its item budget is exhausted (confirmed by reading
   `ai-service/assessment/routes.mjs`), so the client's own explicit
   `completeAssessment()` call always arrives after that and gets a 409
   ("already completed") on literally every normal run — which was
   bubbling up as an error screen right at the finish line, every time.
   Fixed by making that specific call tolerant of failure (it's only ever
   needed for a hypothetical future "finish early" action) and letting the
   subsequent `fetchAssessmentResult()` call be the one that actually fails
   loudly if the session genuinely isn't ready.

**ProfileView.vue changes**: replaced three ad-hoc inline pill-button
blocks (goals/days/CEFR level — none of which used the shared `chip`
component, despite one existing) with the real `chip` utility, and added a
"Placement test" section (shows verified levels if any, links to
`/placement`). This also fixes those three pickers' touch targets for free
(see next item).

## Stage 2.5 — The one audit finding worth fixing immediately (done)

`docs/PHASE11_UX_AUDIT.md` §1c/§5 identified touch targets under 44px
clustering in chip-style pickers across 9 screens. Root cause for
`ProfileView.vue`/`SkillsView.vue`-style screens: they didn't use the
shared `chip` utility class at all, just hand-rolled `rounded-full border
px-3 py-1.5` pills at ~32-34px. Fixed the shared `chip` utility itself
(`min-h-10` → `min-h-11`, 44px) and migrated `ProfileView.vue`'s three
picker sections onto it. **`SkillsView.vue` (39 small targets, the largest
single offender) was not touched this session** — same fix, not yet
applied; listed in remaining work.

## Stage 3 — Curriculum & Learning Path (done)

**New files**: `src/components/journey/RoadmapTimeline.vue` (the
connected-node visual, extracted verbatim out of `JourneyView.vue` so it
renders identically in both places), `src/views/LearningPathView.vue`.

`JourneyView.vue`'s inline roadmap block (~50 lines of markup) now renders
via `<RoadmapTimeline>`, plus a new "View full learning path" link to
`/learning-path`. The new dedicated view shows the same roadmap at full
size plus a read-only CEFR cross-section built directly from the real
manifests' own `cefrLevel` fields (Oxford courses only — see
`PHASE11_CURRICULUM_MAP.md` §2 for why the other vocabulary courses aren't
in it) and the learner's verified placement levels with a shortcut back to
`/placement`.

**No new content model, no new progression logic** — this stage is
entirely composition of existing `roadmap.ts`/`buildRoadmap()` state and
existing manifest data, per the brief's own instruction not to duplicate
the learning-progress system.

## Stage 4 — Daily Learning Experience: the `/session` vs `/daily-journey` overlap (done, conservatively)

Per the UX audit's finding (§3 of `PHASE11_UX_AUDIT.md`) that these two
"Today" entries look like unexplained duplicates: `DashboardView.vue`
already uses `/session` specifically as the "due words review" shortcut
(its "Review now" card), distinct from Daily Journey's full themed
multi-skill flow — the confusion was a **labeling** problem, not an actual
functional duplication. Chose the lower-risk fix over merging/redirecting
(which would have touched `SessionView.vue`'s speaking/pronunciation logic
and risked breaking an existing, working flow): renamed every "Daily
Session" label to **"Review Due Words"** across the sidebar, router title,
the view's own heading, `learningRecommendation.ts`'s recommendation
labels, and the scattered `locale.ts`/`ConversationView.vue` references —
so the two entry points now read as what they actually are (a themed daily
session vs. a quick SRS review drill) instead of two unexplained options
with the same generic name. No logic changed, no route removed.

## Stage 5 — Gamification (done)

**New files**: `src/services/streak.ts` (+test), `src/services/xp.ts`
(+test), `src/services/milestones.ts` (+test), `src/stores/gamification.ts`
(+test).

Per the brief's explicit rule not to create a second progress system: XP
and streak are **not** new mutable counters. Both are pure functions
computed fresh, every time, from data that already exists — XP from the
Learning Evidence ledger's independent recall/production/application
counts (2/5/5 points respectively, only independent successes count — a
recognized-by-guessing answer earns nothing, satisfying "do not reward
repeated random clicks") plus a flat 15-point bonus per completed Daily
Journey; streak from every real activity timestamp across `wordProgress`,
`grammarProgress`, and `journey` (broader and more correct than the old
Dashboard-only inline version, which only looked at word reviews and also
snapped to 0 the instant a new day started before that day's first
session — fixed to only break after a full missed day, matching how
Duolingo-style streaks actually behave). **The only new persisted state is
which milestones have already been shown** — everything about whether a
milestone is currently *earned* is re-derived live, so nothing can drift
out of sync with the real learning history.

5 milestones per brief §11.6 (First Lesson Completed → first completed
Journey; First 50 Expressions → 50 distinct items with an independent
recall/production; Seven Days Consistent → streak ≥ 7; First Independent
Conversation → any ended conversation session; First Completed Unit →
roadmap stage 1 completed). No hearts/energy system was built, per the
brief's explicit prohibition.

**Wired into `DashboardView.vue`**: replaced the old inline streak
computation with the shared, tested `computeStreak()`; added a compact
streak/XP/milestone-badges row between "Next steps" and "Progress"; a
`markSeen()`-gated toast celebrates each milestone exactly once, the first
time it becomes true. Verified live (screenshot) at mobile and desktop —
renders cleanly, no overflow, badges correctly locked for a fresh learner.

## Stage 6 — Dashboard priority ordering, remaining touch targets, accessibility, responsive (done)

- **Dashboard**: added a compact "Your learning path" banner (current
  roadmap stage + link to `/learning-path`) right under the page header —
  the one item from the brief's dashboard priority list (`Continue →
  Today's goal → Current learning path → ...`) that had no presence on the
  dashboard at all before this. No restructuring of the existing
  hero/review/continue/progress sections — that fuller redesign is still
  open (see Remaining work).
- **`SkillsView.vue`**: fixed the audit's single largest touch-target
  offender (39 sub-44px targets) — the 6×6 CEFR self-report buttons now use
  the same `chip` utility as everywhere else instead of a fourth ad-hoc
  pill pattern.
- **Accessibility**: added `aria-pressed` to the `choice`-style buttons in
  `OnboardingView.vue` and `PlacementView.vue` (visual selection state was
  previously conveyed by color/border only, not exposed to assistive tech).
- **Responsive regression across the brief's exact 4 breakpoints (360 /
  390 / 768 / 1280px)**, done programmatically (scrollWidth vs clientWidth
  per route, not just eyeballing) across Dashboard, Learning Path, Profile,
  Skills: **found and fixed a real horizontal-overflow bug** introduced
  this session — `LearningPathView.vue`'s Oxford course rows had no
  `min-w-0`/`truncate` on the title column, so a long course name
  ("Oxford Word Skills — Upper-Intermediate/Advanced") refused to shrink
  and pushed the row past the viewport at 360/390px. Fixed; re-verified
  clean (0 overflow) at all 4 breakpoints afterward.

## Testing performed this session

- `npx vitest run`: 811/811 (up from 774 — new: `placementSummary.test.ts`,
  `streak.test.ts`, `xp.test.ts`, `milestones.test.ts`, `gamification.test.ts`,
  plus new cases added to `learnerProfile.test.ts` and `modes.test.ts`).
- `npm run validate:content`: unchanged from Phase 10's baseline (8 errors,
  all documented pre-existing exceptions; 893 warnings).
- `npm run build` (`vue-tsc -b && vite build`): clean, no type errors.
- **Live, real end-to-end run** (not just unit tests) against the actual
  ai-service backend: started both dev servers, walked a fresh learner
  through onboarding → a full 18-item vocabulary placement session → a full
  18-item grammar session → the result screen, at both mobile (390×844) and
  desktop (1280×800) viewports. This is what caught both bugs in §Stage 2 —
  neither would have been caught by unit tests alone, since both are
  integration-level (toast-stacking only shows up when real UI calls real
  stores in sequence; the 409 only shows up against the real server's
  actual completion behavior, not a mock).
- Confirmed the router guard correctly distinguishes a fresh learner
  (redirected to onboarding) from one with existing history (not
  interrupted) by checking both paths directly.

## Explicitly not done yet (remaining work)

- **Phase 11.7 Dashboard redesign**: a streak/XP/milestones row and a
  learning-path banner were added (Stages 5-6), but the brief's fuller ask
  — restructure the whole dashboard around "what should I do today,"
  de-emphasize equal-sized cards — is not done.
- **Phase 11.8 broader design system**: only the specific touch-target and
  overflow issues found by actually testing were fixed. The larger ask
  (cohesive "premium visual language," subtle animations, a reusable
  design-token pass) was not attempted.
- **Phase 11.10 accessibility**: only `aria-pressed` on the two new views'
  choice buttons was added. No screen-reader walkthrough, keyboard-only
  navigation trace, reduced-motion check, or font-scaling test was done on
  any of the new or existing screens.
- **Phase 11.8 Design system**: only the one `chip` touch-target fix (§2.5)
  applied; `SkillsView.vue`'s 39 small targets and the broader "premium
  visual language" ask are untouched.
- **Phase 11.9 Data & architecture**: covered by the audit; the only new
  field added was `onboardingCompletedAt` plus the duration-range widening.
- **Phase 11.10 Accessibility**: not audited this session beyond the
  touch-target fix; keyboard nav, screen-reader labeling, and reduced-motion
  on the three new views haven't been specifically checked.
- **Phase 11.11 full regression suite across all 11 sub-phases**: only
  what's actually built so far has been tested; the full acceptance
  criteria list in the brief (reassessment, AI-provider-failure handling,
  streak timezone correctness, etc.) applies to features not built yet.

No git commit, push, or deployment was performed, per the brief.
