# Daily Journey QA Report

## Implemented

- Essential-first content loading with background enrichment.
- Concurrent due/new vocabulary loading and concurrent career section loading.
- Background session extension without changing the current activity.
- Explicit localized loading, optional-failure, resume, activity, and summary UI copy.
- Added active-session extension coverage and retained existing offline degradation tests.

## Verification

- `npm test -- --run`: 81 files and 898 tests passed.
- `npm run build`: passed (`vue-tsc -b` and Vite production build). Vite emitted only existing dynamic/static import chunking warnings.
- Playwright smoke verification against the local development server:
  - Desktop English (1280×900): route shell 327 ms; first usable activity 429 ms; 174 requests; 0 failed requests.
  - Mobile Persian (390×844): route shell 219 ms; first usable activity 311 ms; 174 requests; 0 failed requests.
  - In both runs the first activity was available while remaining activities were prepared in the background. The plan grew from 2 essential activities to 8 enriched activities without changing activity 1.
  - Persian output used localized journey controls and status messages; English output used English controls. English learning content remained unchanged.

## Known limitations

- No committed pre-change performance trace existed, so an historical before/after number cannot be honestly reported. The new measurement harness supplies the post-change values.
- Real-device iOS Safari and Android Chrome testing remain manual release checks.
- Optional background preparation can finish after a very fast learner completes the first activity; in that case no pending activities are appended to a completed session, preserving state integrity.
