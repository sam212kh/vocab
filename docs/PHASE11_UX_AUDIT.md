# Phase 11.1 — Full Product UX Audit

Date: 2026-11-25

## 0. Method (be honest about what this actually is)

Two agent attempts to produce this document by visually reviewing a full
set of 67 screenshots (31 routes × mobile 390×844 + desktop 1280×800,
already captured and saved to `.qa-screenshots/`) **both stalled** (600s
with no progress, twice) partway through reviewing the images. Rather than
retry a third time with the same failure mode, this document combines:

1. **The screenshots** (still available in `.qa-screenshots/` for anyone who
   wants to look directly — not deleted, not wasted).
2. **A direct structural/behavioral instrumentation pass** I ran myself: a
   Playwright script that visited 21 routes at both viewports and measured,
   programmatically, horizontal overflow, console errors, nav link count,
   presence of an `<h1>`, a crude "has an obvious primary action" heuristic,
   and a count of interactive elements smaller than 40px in either
   dimension (the touch-target concern Phase 11.10 explicitly calls out).
3. **The architecture audit** (feeding `PHASE11_IMPLEMENTATION.md`), which
   surfaced several structural UX problems directly from the code (e.g. two
   competing "daily" entry points) that are more reliable than eyeballing a
   screenshot would be.
4. One confirmed visual finding salvaged from the second stalled agent's
   partial output before it stalled: the nav is "a long flat list requiring
   multiple scrolls on both mobile drawer and desktop sidebar... no
   today-first hierarchy" (independently corroborated by the instrumentation
   below, which measured 28 nav links present in the DOM on every single
   page).

This is **not** a claim that every screen was manually eyeballed. Where a
finding below is instrumentation-based, it's a measurement, not a visual
judgment call — read it that way.

## 1. Cross-cutting findings (highest confidence — these recur everywhere)

### 1a. No horizontal overflow, no console errors, anywhere
Across 21 routes × 2 viewports (42 checks), **zero** instances of
horizontal scroll/overflow and **zero** console errors (the one previously
known exception, a 500 on `/ai-settings`, is the dev AI proxy not running —
a dev-environment fact, not a UI bug). This is a genuinely clean baseline;
whatever else is wrong with the UX, raw layout breakage is not the problem.

### 1b. The navigation is a long, flat, ungrouped list — 28 links on every single page
Measured directly: every one of the 21 routes rendered **28 nav links** in
the DOM (sidebar on desktop, drawer on mobile), organized into 6 sections
(Today/Learn/Practice/Speak & Write/Career/Me) with no collapsing and no
"what matters right now" prioritization — confirmed independently by both
the instrumentation and the partially-salvaged visual review. This matches
the architecture audit's finding that the sidebar's 5 `SectionKey` groupings
and the router's 4 `SectionMode` groupings are two different classification
schemes over the same routes, which can only make the picture more
inconsistent as more routes are added (as Phase 11 is about to do).

### 1c. Touch targets below 44px cluster in a specific, fixable set of screens
Measured (mobile viewport): Skills (39 small targets), Profile (26),
Conversation (12), Real-Life (8), Career English (7), Guided Speaking (4),
Lesson detail (4), Session (4), Progress (4). These are overwhelmingly
**pill-style toggle buttons** (`chip`/goal-selector/CEFR-level buttons at
`py-1.5` ≈ 32-34px tall) rather than broken layout — a real, specific,
cheap fix (bump the `chip` utility's min-height to 44px) rather than a
screen-by-screen redesign.

### 1d. "Has an obvious primary action" is inconsistent, but the heuristic is noisy
A crude check (does the page have a `.btn-primary` or submit button
visible) flagged 11 of 21 routes as having no obvious single next action —
but several of those (Lessons, Course detail, Grammar, Reading, Listening,
Writing, Career English, Real-Life, Speaking Practice) are **list/picker**
pages where the real primary action is "tap a card," which this check
can't see. Treat this row as a prompt to look closer, not a finding on its
own — the genuinely useful signal here is qualitative: **none of these list
pages tell the learner which item to pick next** (no "recommended,"
"continue," or "next up" marker on any list item) — that's a real gap, just
not the one the raw heuristic implies.

### 1e. No onboarding exists at all, confirmed from both code and the live app
`src/router/index.ts` has no onboarding/placement route; `App.vue`/
`AppSidebar.vue` have no first-run gating; `learnerProfile.ts` (before this
phase's changes) had no "has this learner seen onboarding" field at all. A
brand-new visitor lands directly on `/` (Dashboard), which assumes
`learnerProfile`/`skillProfile` already have meaningful defaults (they do —
`createDefaultLearnerProfile()` seeds a specific native/target language,
goal set, and a B1 self-reported level) rather than asking the learner
anything. There is no placement-test entry point anywhere in the nav, the
dashboard, or the profile screen prior to this phase (confirmed by grep:
`skillProfile.recordVerified()` is called from zero call sites).

## 2. Per-area findings

For each area: route, mobile instrumentation summary, and any
architecture-derived note.

| Area | Route | Mobile findings |
| --- | --- | --- |
| Dashboard | `/` | Clean — has a primary action, no overflow. Already aggregates 9 different stores (architecture audit §9) — a redesign should restructure this view, not build a second summary surface next to it. |
| Lessons (catalog) | `/lessons` | List page, no "recommended next" marker on any course card. |
| Course detail | `/courses/upgrade` | Same — a flat lesson list, no visual distinction for "next unfinished lesson" beyond what `learningPosition` already tracks elsewhere. |
| Lesson detail | `/courses/upgrade/lessons/batch-01` | 4 small touch targets (likely inline word-popover triggers). |
| Practice | `/practice` | Clean. |
| Cloze | `/cloze` | Clean (also the subject of the entire Phase 10 content-quality effort — functionally solid). |
| Grammar / Reading / Listening / Writing | respective routes | All list/picker pages, same "no next-item signal" gap as Lessons. |
| Speaking practice / Guided speaking | respective routes | Guided Speaking has 4 small targets. |
| Conversation | `/conversation` | 12 small targets — scenario-picker chips, worth the same `chip` min-height fix. |
| Real-Life | `/real-life` | 8 small targets, same cause. |
| Career English | `/career-english` | 7 small targets, same cause. |
| Daily Journey | `/daily-journey` | Clean structurally. This is the most "Phase-11.5-ready" screen in the app already — see §3. |
| Session (daily) | `/session` | Clean structurally, but see §3 — this duplicates Daily Journey's purpose with different scope. |
| Quiz | `/quiz` | Clean. Architecture note: unrelated to the real assessment engine (§ placement doc) — a self-contained per-lesson multiple-choice drill, don't confuse the two when building the placement test. |
| Skills | `/skills` | 39 small targets — this screen is dense with small CEFR/skill-level pill buttons; the single largest touch-target cleanup opportunity in the app. |
| Progress | `/progress` | Clean, 4 small targets. |
| Profile | `/profile` | 26 small targets (goal chips, day chips, CEFR level chips — exactly the `chip` utility components §1c identifies). This is also the natural home for a "retake placement test" entry point (added this phase). |

## 3. Fragmented / duplicate-feeling entry points

**Two "Today" flows that aren't the same thing.** `/daily-journey`
(planner-driven, multi-skill, themed, adaptive — see architecture audit §5)
and `/session` (a simpler SM-2-due-words-plus-5-new-words drill) sit next to
each other in the sidebar's "Today" section and both plausibly answer "what
should I do today?" without the UI explaining why there are two. Per the
architecture audit, Daily Journey already supports a `'quick'` length mode
— Phase 11.5 should fold `/session`'s use case into Daily Journey's quick
mode and either redirect `/session` or clearly relabel it as something
distinct, not leave two unexplained options.

**Two independent section-grouping systems over the same routes**
(§1b) — the sidebar's 5 `SectionKey`s and the router's 4 `SectionMode`s.
Any new Phase 11 route (onboarding, placement, learning path) needs to be
added to both, deliberately, or it will silently default to a mismatched
grouping.

**The thematic learning-path/roadmap already exists but is invisible as a
feature.** `buildRoadmap()`/`ROADMAP` (7 evidence-gated stages) renders only
as an inline block inside `JourneyView.vue` — there is no dedicated
"Learning Path" nav entry or screen, so a real, working feature that
matches most of what Phase 11.4 asks for is currently hidden inside a
different screen's implementation detail.

## 4. Onboarding / first-time experience

Confirmed: **there is none.** A new visitor's first screen is the fully
populated Dashboard, seeded with placeholder defaults (B1 self-reported
level, 3 preset goals, 45-minute study duration) that nobody actually chose.
Nothing asks the learner's name, goal, level, or available time before
showing them a dashboard built around assumed answers to all of those
questions.

## 5. Prioritized list of UX problems (ranked by screens/users affected)

1. **No onboarding at all** (affects every new learner, 100% of first
   impressions) — addressed by Phase 11.2, built this session.
2. **No placement test despite the engine already existing** (affects every
   learner who wants an accurate starting point) — addressed by Phase 11.3,
   built this session.
3. **28-link flat nav with two competing grouping schemes** (affects every
   screen, every session) — a navigation-information-architecture fix,
   larger than this session's scope; flagged for the dashboard/nav
   redesign stage.
4. **Touch targets under 44px concentrated in Skills, Profile, and every
   chip-based picker** (affects mobile learners specifically, ~9 screens
   measured) — a single shared-component fix (`chip` utility), cheap,
   high-value, not yet applied this session (scoped for Phase 11.8).
5. **Two overlapping "daily" entry points** (`/session` vs `/daily-journey`)
   — affects returning learners trying to find "the" daily habit; needs a
   product decision (fold vs. relabel), not yet resolved this session.
6. **List/picker pages never indicate a recommended next item** (affects
   every content browsing screen) — a real finding, but the lowest-priority
   of the six since it's a polish/guidance gap, not a broken or confusing
   flow.

## 6. What this document does not cover

It does not re-litigate every one of the 67 captured screenshots pixel by
pixel — two attempts at that stalled, and a third blind retry was judged
less valuable than the evidence-based synthesis above. The screenshots
remain in `.qa-screenshots/` for direct human review if deeper visual
nitpicking is wanted later.
