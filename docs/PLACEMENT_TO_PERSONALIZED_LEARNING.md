# Placement → Personalized Learning Path

## What this closes

Most of this flow already existed, built and hardened in earlier sessions
(the code has comments referencing "the P0-4 fix" and similar prior
corrections). The gap was the **handoff**: placement produced a real,
evidence-based result, and a personalized path engine already existed that
could consume it — but nothing connected the two. A freshly-placed learner
had no way to reach their own recommended path, and if they skipped
`/learning-path` entirely, their `learningStart` stayed unset forever,
which made every path computation silently fall back to A1 regardless of
their assessed level.

## What already existed (verified by reading the code, not assumed)

- **Result analysis** (`src/views/PlacementView.vue`, `src/services/
  adaptivePlacement.ts`, `src/services/placementSummary.ts`): CEFR
  A1–C2 estimate per skill from real collected evidence; overall level is
  the **weakest sufficiently-assessed skill**, never an average; missing
  skills (writing, speaking) are explicitly `not_assessed`, never defaulted;
  strengths/weaknesses are derived from the actual held/failed evidence
  rows.
- **Personalized starting point** (`src/stores/skillProfile.ts`): a
  `learningStart: { level, mode: 'recommended' | 'beginner' | 'manual',
  chosenAt }` field, persisted in the same versioned store as everything
  else. `setLearningStart` / `setLearningStartForSkill` already existed but
  had zero test coverage and zero caller outside `LearningPathView.vue`.
- **Personalized path** (`src/services/personalizedPath.ts`,
  123 lines): a pure, already-tested function that builds a per-skill,
  prerequisite-aware, completion-aware path from the learner's **chosen**
  start level (never the assessed level directly — a one-band look-ahead
  ceiling only). Candidates are built from the real manifests of all six
  skills in `LearningPathView.vue`; unknown-CEFR content is never guessed
  into A1.
- **Independent vs. assisted evidence**: already a first-class, pervasive
  concept (`assistanceLevel` / `'assisted'` / `'independent'`) across
  `evidenceEngine.ts`, `writingEvidence.ts`, `careerEvidence.ts`,
  `grammarCurriculum.ts`, `readingCurriculum.ts`, `writingHistory.ts`,
  `interviewHistory.ts`. Nothing here needed to be added.
- **Adaptive progression**: already handled by two existing, independently
  verified mechanisms — `applyObservedLevels` (a skill's `current` level
  moves as evidence accumulates) and `buildPersonalizedPath`'s own
  completion/prerequisite gating (the "next" item in each track shifts
  automatically as the learner finishes items). No new "reassessment"
  engine was built on top of this — doing so would have duplicated a
  mechanism that already does the job.
- **Persistence**: every piece above already lives in the same versioned
  `localStorage` repositories used throughout the app. Reload-safety was
  not something to build; it was verified.

## What this session actually added

1. **Auto-apply the recommended start, once** (`src/views/
   PlacementView.vue`, in `finishCurrentSkill`, right after
   `recordAssessedOverall`): if `learningStart` is not already set, it is
   set to `{ level: overall.level, mode: 'recommended', chosenAt }` using
   the exact same `overall` value already computed for the result screen —
   no new scoring logic. If the learner has already chosen a start (by any
   mode), it is **never** overwritten by a later placement/retake.
2. **A direct way to start** (`src/views/PlacementView.vue` result screen):
   a new primary "Start my personalized path" button next to the existing
   "Go to dashboard" button, routing straight to `/learning-path`, which
   already renders the correct band and a real "Continue" link per skill
   once `learningStart` is set.
3. **Localization gap closed** on `LearningPathView.vue`: 7 hardcoded
   English strings (`Learning start`, `Choose where your path begins`, the
   never-changes-history note, `Start from beginner (A1)`, `Choose level`,
   `Continue`, and the `aria-label` on the skill-paths section) moved to
   `t('roadmap.*')` keys with real Persian translations, matching the
   pattern already used for the rest of that page and for `PlacementView`'s
   own localization earlier this session.
4. **Test coverage for the primitive this relies on**: `setLearningStart` /
   `setLearningStartForSkill` had no tests at all. Added 5 tests to
   `src/stores/skillProfile.test.ts` (starts unset, persists level/mode/
   timestamp, survives a new store instance, last-write-wins, per-skill
   override is independent of the overall start).

## Why no new learning-path system was built

`personalizedPath.ts` and `LearningPathView.vue` already did everything
Core Requirements §2–3 ask for — real content candidates across all six
skills, prerequisite gating, real completion signals reused from each
feature's own store, a start-level ceiling that never exceeds the learner's
chosen band. Building a second system would have directly violated "do not
create a parallel learning-path system." The only real gap was the handoff
from Placement into it.

## Verification performed

- `npx vue-tsc -b` — clean.
- `npx vitest run` — 126/126 files, 1331/1331 tests (1326 before this
  session's placement/vocabulary work + 5 new `learningStart` tests).
- `node scripts/validate-content.mjs` — unaffected (no content files
  touched by this piece).
- **Real browser, end to end, against the real (non-LLM) assessment
  engine** — not mocked AI, not a fabricated claim: started `ai-service`
  locally on a spare port running the actual deterministic assessment bank/
  scoring code, drove a full placement run through all 4 testable skills via
  real UI interaction (clicking real option/check/continue buttons, filling
  real text inputs) until the result screen appeared, then:
  - Confirmed `localStorage`'s `english-upgrade-skill-profile.learningStart`
    was set to `{ level: 'A1', mode: 'recommended' }` — matching the actual
    (weak, in this run) assessed performance, not a fabricated or default
    value.
  - Clicked "Start my personalized path" and confirmed navigation to
    `/learning-path`.
  - Confirmed that page rendered "Recommended: A1", "Assessed: A1 ·
    Current: A1" per skill, and real A1-band content as the "next" item
    (e.g. "Unit 1: Classroom vocabulary" next, Units 2–4 correctly locked).
  - Separately seeded an existing manual `learningStart: C1` and re-ran a
    full placement retake end to end: confirmed it was **not** overwritten
    afterward — the guard behaves correctly in both directions.

## Known, honest limitations

- Writing and Speaking are still not placement-tested (by design — no
  reliable automated evidence exists yet for them); `LearningPathView.vue`
  already surfaces this plainly rather than hiding it.
- No UI exists yet to let a learner explicitly re-run the "use recommended
  level" choice after a retake if they want the new result to win over an
  old manual choice — today that requires the existing manual "Choose
  level" control on `/learning-path`. Not built here: the mission asks not
  to silently overwrite a learner's existing choice, and no explicit UI
  request for "apply this new result instead" was specified, so adding one
  would have been speculative.
