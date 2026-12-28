# Phase 23 — QA report

## Audited architecture

- Placement/adaptive assessment: `ai-service/assessment`, `src/services/assessmentEngine.ts`, `src/services/cefrEstimator.ts`.
- Item evidence: `src/stores/learningEvidence.ts`, `src/services/evidenceEngine.ts`.
- Skill gaps and recommendations: `src/services/skillGap.ts`, `src/services/learningRecommendation.ts`.
- SRS/vocabulary stages: `src/services/vocabularyMastery.ts`, `src/services/retention.ts`.
- Dashboard: `src/views/ProgressView.vue`, `src/services/learningIntelligence.ts`.

## Implemented

- Added read-only `buildSkillMeasurements()` adapter and unit tests.
- Added dashboard evidence-by-skill display.
- Added exact English/Persian localization keys.
- Preserved existing assessment, evidence, SRS, profile and learner data schemas.

## Validation

- Targeted assessment/evidence tests: **49 passed** in 3 files.
- Full Vitest suite: **80 files, 880 tests passed**.
- `npm run build` (including `vue-tsc -b`): **passed**.
- `git diff --check`: **passed**.
- Lint: not run; `package.json` has no lint script.
- Browser smoke: the clean profile correctly redirected `/progress` to `/onboarding`, confirming the existing onboarding guard. A second localStorage-injection smoke command did not complete and is not counted as passing.

Automated checks cannot prove natural-language quality or pronunciation quality. The production build still emits two nonfatal existing Vite chunking warnings because `wordProgress` and `journey` are both statically and dynamically imported.

## Remaining risks

Performance events do not carry an assistance field, so their existing skill-gap contract is treated as independent activity evidence. Future instrumentation should record assistance explicitly for those modules. Placement remains bounded and internal; it is not certification.

