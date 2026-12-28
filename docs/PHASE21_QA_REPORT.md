# Phase 21 — QA Report

## Implemented files

- `src/types/integrated.ts`
- `src/services/integratedCurriculum.ts`
- `src/services/integratedCurriculum.test.ts`
- `src/services/journeyContent.ts`
- `src/types/journey.ts`
- `src/services/journeyPlanner.ts`
- `src/views/JourneyView.vue`

## Verification

- Integrated curriculum test: passed.
- Journey planner and adaptive planner tests: 42 passed in the targeted run.
- Production typecheck/build: passed.
- Existing Vite dynamic/static import warnings remain for `wordProgress.ts` and `journey.ts`.

The full suite, content validator and browser smoke test must be rerun before release. The repository currently has pre-existing content-validator errors in Oxford Elementary template repetition and a large set of Cloze warnings; those are not attributed to Phase 21.

## Remaining limitations

- Topic matching is deterministic metadata matching, not semantic AI matching.
- A topic may have fewer than six connected skills when authored content has no reliable topical signal.
- The current Journey UI shows connected skills and objective, but does not yet launch every connected module as a fixed mandatory sequence.
- Browser verification should use a completed onboarding profile and test both 360px and desktop layouts.
