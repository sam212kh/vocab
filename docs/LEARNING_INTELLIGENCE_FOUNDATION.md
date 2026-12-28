# Learning Intelligence Foundation (Sprint 1)

Sprint 1 of the dual-track learning initiative. Scope was deliberately
narrow: make the learner-intelligence pieces that already existed
(evidence ledger, SkillProfile, placement, SRS) actually talk to each
other and to lesson selection — not build the two full curricula, the
challenge engine, the Challenge Lab, or a Dashboard redesign. Those remain
future sprints.

## Why this sprint exists

An audit (see `docs/ADAPTIVE_LESSON_SELECTION.md` for the full writeup)
found that every new learner was shown "Unit 1: Classroom Vocabulary"
(Oxford Elementary) regardless of anything they had done or told the app
about themselves. The root cause: `DashboardView.vue`'s "Continue
Learning" CTA fell back to a **hardcoded literal route**
(`/courses/oxford-elementary/lessons/oxford-elementary-01`) whenever no
local bookmark existed. Nothing downstream of placement — which already
computed and stored a verified CEFR estimate — was ever read by that
fallback. A learner's self-reported level, their verified placement
result, and their evidence of mastery from elsewhere in the app were all
present in the data model and all silently ignored by lesson selection.

## What changed, by file

| File | Change |
|---|---|
| `src/types/skillProfile.ts` | Added `LearningContext` ('everyday' \| 'professional') and a per-skill `contexts` map, independent of the existing general `current` estimate. |
| `src/stores/skillProfile.ts` | `selfReportLevel`/`recordObserved`/`recordVerified` accept an optional `context`; migration backfills `contexts: {everyday: null, professional: null}` for pre-existing profiles. |
| `src/types/performance.ts`, `src/stores/performance.ts` | Added `context: LearningContext \| null` to `PerformanceEvent`; added `summarizeAllByContext()` alongside the existing `summarizeAll()`. |
| `src/services/learningContext.ts` (new) | `contextFromDomainTags()` — pure content→track classifier, used nowhere automatically yet (see limitations). |
| `src/services/careerEvidence.ts` | Tags its performance events `context: 'professional'` (career/interview content is professional by definition). |
| `src/services/conversationEvidence.ts` | Tags its events `context: 'everyday'` (every conversation scenario today is domain-tagged 'general'/'travel'). |
| `src/services/guidedLearning.ts` | A word already at evidence stage 'recognized' or higher *anywhere* in the app now satisfies a lesson's Learn/Practice steps, even with zero in-lesson attempts. |
| `src/services/lessonSelection.ts` (new) | The actual fix — see `docs/ADAPTIVE_LESSON_SELECTION.md`. |
| `src/views/DashboardView.vue` | "Continue Learning" now calls `selectInitialLesson()` instead of a hardcoded route, and shows the reason text. |
| `src/services/locale.ts` | Added `dashboard.chooseStartingPoint` (EN/FA) for the no-signal case. |

## Design principle carried through every change

Every one of these follows the same rule the existing evidence engine
already enforced: **absence of a field is not evidence of zero.** A
profile migrated from before `contexts` existed gets explicit `null` for
both tracks, not an inherited copy of the general estimate. A performance
event recorded before `context` existed gets `null`, not `'everyday'` by
assumption. See `docs/SKILL_PROFILE_CONTEXT_MODEL.md` for the full
reasoning.

## What was deliberately NOT touched

- `src/services/learningRecommendation.ts` (the Dashboard's secondary
  "recommended activities" list) — still generic per-skill, not yet
  context-aware. `performanceStore.summarizeAllByContext()` now exists
  for a future sprint to wire in.
- Daily Journey (`journeyPlanner.ts`, `journeyContent.ts`) — a separate,
  thematic (non-CEFR) roadmap system that never touched `SkillProfile`
  before this sprint and still doesn't. Out of scope per the sprint brief.
- The placement assessment engine/content itself — still vocabulary and
  grammar only, still produces a single (non-contextual) verified
  estimate. See `docs/PLACEMENT_INTEGRATION_REPORT.md`.
- Course manifest data (`public/data/manifest.json`) — not edited. The
  CEFR-band-to-course mapping needed for selection lives in code
  (`lessonSelection.ts`) rather than new manifest fields, to avoid
  duplicating the same fact in two places.

## Test results

`npx vitest run` — 921/921 passing (prior suite + this sprint's new/edited
tests). `npx vue-tsc -b --noEmit` — clean. Full breakdown in
`docs/SPRINT1_QA_REPORT.md`.
