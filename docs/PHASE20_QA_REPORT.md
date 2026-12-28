# Phase 20 QA Report

## Automated

- Focused grammar/evidence/transfer tests: passed.
- Full Vitest suite: passed after extending content-gap coverage for `sentence-construction` (91 files, 982 tests).
- `npm run build`: passed (`vue-tsc -b` and Vite production build).
- `npm run check:content`: currently fails on eight pre-existing Oxford example-template errors and reports historical warnings; the new Grammar files do not introduce those errors.

## Browser

The app renders its onboarding route successfully in headless Chromium at desktop width and exposes Grammar in the navigation. A complete Grammar interaction was blocked by the local onboarding state/server already occupying the test port and the browser context not retaining the expected onboarding choice between isolated runs. The production build and component paths were type-checked; a follow-up QA pass should run the Grammar route from a seeded completed-profile storage state at 375px and 1280px widths.

## Remaining limitations

- Existing topics without a `pattern` field use the original explanation/examples until content authors add the optional pattern metadata.
- Transfer task descriptors are ready for existing evaluators; this phase does not create a second speaking or writing screen.
- The content validator’s unrelated Oxford errors remain to be repaired separately.
