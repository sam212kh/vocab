# Phase 23 — AI Adaptive Placement and Personalized Learning Paths

## Status

Architecture audit and implementation plan. This document is the contract for the staged implementation; it does not claim that the full phase is complete yet.

## Existing architecture audit

### Assessment

- The authoritative assessment engine is `ai-service/assessment/engine.mjs` with server-owned answer keys, sanitized client items, deterministic adaptive selection, per-level evidence, and bounded confidence.
- `ai-service/assessment/banks/` currently contains only `vocabulary.json` and `grammar.json` (48 items each).
- `src/views/PlacementView.vue` runs the two skills in sequence through `src/services/assessmentClient.ts` and records results in `src/stores/assessments.ts`.
- `src/services/placementSummary.ts` explicitly exposes only `vocabulary` and `grammar` as placement skills; listening, reading, writing, and speaking are currently not assessed.
- The current engine is appropriate to extend, but it must not be copied into a second client assessment engine.

### AI and open-ended evaluation

- `ai-service/server.mjs` is the single gateway and already exposes structured evaluation routes.
- `src/services/aiClient.ts` is the browser client boundary. Writing, sentence, prompt, lab, conversation, and decision clients validate responses before use.
- Placement open-ended tasks will use a new gateway operation implemented inside this gateway/provider boundary, with schema validation and a deterministic rubric envelope. The browser will never receive provider credentials.

### Profile, evidence, and persistence

- `src/stores/skillProfile.ts` persists one `current` estimate per skill plus context estimates and history. It already has separate `recordObserved` and `recordVerified` entry points, but it does not yet separate assessed level, learning-start level, and current evidence-derived skill level.
- `src/stores/assessments.ts` persists append-only assessment history and intentionally stores no answer keys.
- `src/stores/learningEvidence.ts` and `src/services/evidenceEngine.ts` are the authoritative item-level evidence ledger. Only independent, verified performance advances mastery; assisted, copied, and unverified outcomes remain separate.
- Existing stores use `createVersionedRepository`, so new profile/path fields must migrate old envelopes without clearing learner progress.

### Learning path and recommendation systems

- `src/services/guidedLearning.ts` controls the vocabulary lesson sequence (`learn → practice → meaning-recall`).
- `src/services/grammarCurriculum.ts` derives a prerequisite-aware order from the grammar manifest, but currently uses one general profile level.
- `src/services/journeyPlanner.ts` and `src/services/learningIntelligence.ts` already produce deterministic, explainable Daily Journey plans from SRS, evidence, gaps, goals, and available activities.
- `src/services/learningRecommendation.ts` provides deterministic dashboard recommendations by goals, due work, mistakes, and observed skill summaries.
- `src/views/LearningPathView.vue` currently renders the thematic roadmap and next grammar lesson; it is not yet a six-track personalized path.

### Content and modalities

- Vocabulary is loaded from `public/data/manifest.json` and lesson JSON through `src/services/vocabulary.ts`; the Phase 22 resolver supplies surface/lemma lookup.
- Grammar is loaded from `public/data/grammar/manifest.json` and existing exercise/content services.
- Reading, listening, writing, conversation, speaking, real-life, and Engineering Lab content each have existing loaders and routes.
- `src/services/speechRecognition.ts` and `src/services/speech.ts` provide browser speech input/output. A speaking result must remain `not_assessed` when recognition is unavailable; a transcript must not be treated as pronunciation proof.

## Architectural decisions

1. Extend `SkillProfile` rather than create another profile store.
2. Extend the existing server assessment module rather than create a second assessment engine or gateway.
3. Keep objective scoring on the server and keep AI evaluation behind the existing provider interface.
4. Keep item-level mastery in `learningEvidence`/`evidenceEngine`; the placement result is a separate assessment snapshot.
5. Add a versioned `learningStart` selection and a versioned path snapshot to the existing profile/path persistence, preserving prior sessions and SRS records.
6. Represent missing evidence explicitly with `not_assessed`, `provisional`, or `low` confidence. Never infer speaking/listening proficiency from text exposure alone.
7. Generate path activities through one pure service that accepts six independent skill targets, prerequisites, evidence, SRS state, goals, and completed content.

## Implementation stages

### Stage 1 — Domain model and migrations

- Add `assessed` snapshot, `learningStart`, and evidence-derived `current` fields without changing existing `current` readers until the adapter is in place.
- Add assessment history metadata, confidence, provenance, and per-skill status.
- Add migration tests for existing version-1 skill profiles and assessment history.

### Stage 2 — Six-skill assessment engine

- Add server-owned banks/activities for reading and listening comprehension, plus safe open-ended task descriptors for writing and speaking.
- Extend adaptive selection and evidence aggregation to six skills, with minimum evidence and ceiling rules that prevent a few C1/C2 answers from assigning an advanced level.
- Keep objective scoring deterministic; return `not_assessed` when a modality cannot be evaluated.

### Stage 3 — Structured AI evaluation

- Add validated writing and conversation/speaking assessment schemas to the existing AI gateway.
- Require skill, rubric dimensions, score, confidence, evidence, weaknesses, and next steps.
- Clamp and reject invalid scores; AI output can support evidence but cannot independently create mastery.

### Stage 4 — Results and learning-start selection

- Build a results model with overall policy, per-skill levels, confidence, strengths, weaknesses, and insufficient-evidence states.
- Add Recommended Start, Beginner/A1, and manual A1–C2 selection.
- Ensure changing learning start never changes assessed history, current skill evidence, completed lessons, or SRS state.

### Stage 5 — Personalized path engine

- Add a pure six-track path generator with prerequisite checks, completed/mastered filtering, due reviews, weaknesses, goals, and slightly-challenging content selection.
- Adapt existing vocabulary and grammar selectors and connect reading/listening/speaking/writing activities through existing routes.
- Replace the single-level Learning Path view with a view-model over the same path engine.

### Stage 6 — Daily Journey and continuous evidence

- Feed path priorities and independent evidence into `journeyPlanner` without duplicating its ledger.
- Distinguish exposure, assisted practice, independent performance, and verified mastery in recommendations and dashboard copy.
- Add retake/skill-check flow without automatically restarting the path.

### Stage 7 — UI, accessibility, and verification

- Add assessment progress/resume, per-skill result cards, learning-start selection, six-track path cards, and dashboard summaries.
- Localize Persian/English labels and maintain RTL/LTR boundaries.
- Test desktop/mobile browser flows, provider failure, recognition unavailable, existing-user migration, and all path choices.

## CEFR and confidence policy

- A level is an internal learning estimate, never certification.
- A skill needs evidence across multiple levels and item types before a level is held.
- C1/C2 requires positive evidence at the ceiling plus no unresolved lower-level failure pattern; isolated difficult answers are insufficient.
- Overall level is policy-derived, not an arithmetic average: it is bounded by the weakest sufficiently assessed core skill, with an explicit provisional/insufficient state when evidence is incomplete.
- Confidence is capped and reported independently from level.

## Definition-of-done checklist

- Six independent assessment tracks exist and preserve server answer-key privacy.
- Assessed level, learning-start level, and current skill level are separate persisted concepts.
- All path recommendations cite evidence, prerequisite, goal, or due-review reasons.
- Existing progress and SRS state survive migration and learning-start changes.
- AI failures and speech-recognition absence produce honest states.
- Targeted tests, full tests, typecheck, content validation, production build, and desktop/mobile browser verification pass.

## Known risks before implementation

- The current content inventory does not yet provide calibrated assessment banks for all six skills; new items need editorial review and single-level tagging.
- Browser speech recognition support varies by device and browser; speaking assessment must degrade honestly.
- AI-generated open-ended feedback is not psychometric calibration; deterministic rubric bounds remain mandatory.
