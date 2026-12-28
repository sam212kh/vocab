# Phase 11.3 — Placement Assessment: design and honest coverage

Date: 2026-11-25

## 0. The most important fact in this document

A full server-side, adaptive, answer-key-protected placement assessment
engine **already exists and is fully built and tested**
(`ai-service/assessment/engine.mjs`, `routes.mjs`, `scoring.mjs`,
`sessions.mjs`, mirrored for the client in
`src/services/{assessmentItemSelector,cefrEstimator,assessmentScoring}.ts`,
exercised by 19 passing tests in `assessment.test.mjs`/`banks.test.mjs`).
`src/services/assessmentClient.ts` and `src/stores/assessments.ts` are a
complete, working typed client and persistence layer. **None of it is wired
into any view.** Phase 11.3's job is to build the UI on top of this, not to
build a new assessment engine — doing the latter would be exactly the
"second assessment engine" the brief explicitly forbids.

The banks themselves are labeled `PILOT_SKILLS = ['grammar', 'vocabulary']`
in the engine's own test file — the engine was already built with the
understanding that only two skills would have content at first. This
document's scope decision (§2) is not a workaround; it's recognizing and
extending the existing design intent.

## 1. What the engine actually does (verified by reading the code + running its tests)

- **Session-based, one skill per session.** `AssessmentSession.skill` is
  singular (`AssessmentSkill = SkillName`). A "placement test" covering
  multiple skills is built by running sequential single-skill sessions, not
  by extending the server to accept a mixed bag of items.
- **Adaptive stepping**: two-in-a-row correct/wrong moves the CEFR rung up
  or down the ladder (`A1→A2→B1→B2→C1→C2`); item selection balances
  exercise-type coverage and avoids repeating recently-seen items.
- **Evidence rule**: a level only "counts" with ≥6 answered items across
  ≥2 distinct item types (`AssessmentLevelEvidence.sufficient`). Below that,
  the verdict is `'under-sampled'`, not a guessed level.
- **Confidence is capped 0.2–0.8 by design**, documented as explicitly not
  IRT/psychometric ("the learner population is one person"). `level: null`
  is a first-class, real outcome ("insufficient evidence"), never silently
  replaced with a best guess.
- **Server-side answer protection is real**: `SanitizedAssessmentItem`
  strips `correctIndex`/`acceptedAnswers`/canonical segment order;
  `banks.test.mjs` asserts sanitized items never leak keys and that no bank
  content is reachable from frontend source.
- **Pause/resume already works**: `pauseAssessment`/`resumeAssessment`
  client calls exist; `useAssessmentsStore.resumableSession` finds any
  `active`/`paused` session. No new state machine needed.
- **History is append-only**: `recordResult` never deletes a prior session;
  `completedSessions`/`latestEstimate(skill)` already give "has this
  learner been assessed before, and what did it say" for free — this is
  the reassessment/historical-results requirement, already solved.

## 2. Honest coverage — what this placement test can and cannot claim

| Skill | Bank items | CEFR levels covered | Can be placement-tested now? |
| --- | ---: | --- | --- |
| Vocabulary | 48 | A1, A2, B1, B2 (12 each) | **Yes** |
| Grammar | 48 | A1, A2, B1, B2 (12 each) | **Yes** |
| Listening | 0 | — | **No** — server returns `503 "No assessment content is available for listening yet"` |
| Reading | 0 | — | **No** — same 503 |
| Writing | 0 | — | **No** — same 503 |
| Speaking | 0 | — | **No** — same 503 |

**C1 and C2 do not exist in any bank.** The engine's `CEFR_LADDER` and the
`CefrLevel` type both include C1/C2 (so the data model is forward-compatible),
but no item at those levels exists to administer. A learner who tops out at
B2 on both skills gets `level: 'B2'` with a note, not a silent guess at C1.

**This directly contradicts the brief's example scenario** ("1. Vocabulary
2. Grammar 3. Reading comprehension 4. Listening comprehension 5. Writing
6. Speaking") and its CEFR table (which lists up to C2). Per the brief's own
explicit instruction — *"Do not pretend that a vocabulary-only or
grammar-only assessment measures complete English proficiency"* and *"Do not
fabricate CEFR coverage or assessment accuracy"* — the UI being built in
this phase will:

1. Only administer real adaptive sessions for **vocabulary and grammar**.
2. Explicitly show listening/reading/writing/speaking as **"Not yet
   assessed — coming soon"** on the result screen, never a fabricated level.
3. Cap the headline estimate at **B2** and label it "the highest level we
   currently have content to test" rather than implying a full C1/C2 ceiling
   was checked and not reached.
4. Frame the result honestly: *"Your estimated vocabulary & grammar level is
   B1. We don't yet have placement content for listening, reading, writing,
   or speaking — your starting point for those skills uses your own
   self-assessment until we do."*

Building out listening/reading/writing/speaking banks is explicitly **out of
scope for this phase** (it's new assessment-content authoring, which is a
separate, large effort — adding ~48 items per skill across 4 skills, with
server-side review, is comparable in size to this whole phase). It's listed
in §5 as the clear next step.

## 3. Assessment flow (UI being built on top of the existing engine)

1. **Entry**: from onboarding (Phase 11.2 step 5, skippable) or from
   `/profile` / a new `/placement` route, any time, re-takeable.
2. **Intro screen**: explains it's ~10-15 minutes, adaptive (gets
   harder/easier based on answers), covers vocabulary and grammar only
   today, and that it's an estimate, not a certification. States the
   learner can pause and resume.
3. **Session 1 — Vocabulary**: `startAssessment({ skill: 'vocabulary', kind:
   'placement', selfReportedLevel })` (passing the learner's onboarding
   self-assessment, if any, as the starting rung — the engine already
   accepts this). Render via `SanitizedAssessmentItem` → the existing
   `ExercisePlayer`-adjacent components (`ActivityBar`, `AnswerFeedback`),
   but answers submit to `assessmentClient.submitAnswer` (server-scored),
   **not** `exerciseEngine.validateAnswer` (client-scored) — this is the one
   real integration wrinkle, called out explicitly so it isn't missed.
4. **Session 2 — Grammar**: same flow, independent session.
5. **Result screen**: per-skill `SkillEstimateResult` (level, confidence →
   shown as a qualitative "fairly confident" / "a rough estimate" label, not
   a raw number — the brief's example output format doesn't show numeric
   confidence either), strengths/weaknesses from
   `setStrengthsAndWeaknesses`, and the explicit "not yet assessed" skills
   list from §2. Recommended starting point: not a fabricated "Unit 4" (no
   such numbered curriculum exists — see `PHASE11_CURRICULUM_MAP.md`), but a
   pointer into the real existing roadmap stage (`currentRoadmapStage`) and
   vocabulary course appropriate to the estimated level.
6. **Writing the result**: `skillProfile.recordVerified('vocabulary', level,
   confidence, notes)` and the same for `grammar` — this is the one call
   site `recordVerified` has been waiting for since it was built.
7. **Skip path**: learner can decline the test entirely and start from a
   self-chosen beginner/intermediate point; `learnerProfile.selfReportedLevel`
   plus `skillProfile.selfReportLevel()` already cover this — no new field
   needed.

## 4. Data model changes needed

**None to the assessment engine or its types.** The only new field is on
`LearnerProfile` (see `PHASE11_IMPLEMENTATION.md` §2): an
`onboardingCompletedAt: number | null` to know whether to show onboarding,
and nothing placement-specific — `assessments` + `skillProfile` already
model everything the result screen needs.

## 5. Remaining limitations (stated up front, not discovered later)

- Only vocabulary and grammar are placement-tested. Listening/reading/
  writing/speaking show "not yet assessed," by design, until banks exist.
- No C1/C2 items exist; the test cannot place anyone above B2.
- Confidence is a single-learner heuristic, not a psychometric measure —
  the engine's own documentation says so, and the UI must not present it as
  more rigorous than that.
- "10-15 minutes" is an estimate based on the 18-item default budget
  (`DEFAULT_ITEM_BUDGET`) across one skill; two skills roughly doubles it.
  This should be validated against real timing once built, not asserted as
  fact in the UI copy without a basis.
