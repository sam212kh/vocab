# Phase 22 — QA Report

## Changed files

- `src/services/readingCurriculum.ts`
- `src/services/readingCurriculum.test.ts`
- `src/views/ReadingView.vue`
- `src/services/locale.ts`
- Phase 22 documentation files

## Results

- Reading curriculum and localization tests: 8 passed.
- Production typecheck and Vite build: passed.
- Existing Vite warnings remain for static/dynamic imports of `wordProgress.ts` and `journey.ts`.
- Browser verification was attempted with the Playwright helper at 390px, but the dev server did not become ready on port 5173. No browser success is claimed.
- The repository has no configured lint script.

## Remaining limitations

- The current reading library contains five passages, so many proposed topic areas still need reviewed authored content.
- Reading-to-speaking and reading-to-writing currently remain available through existing modules rather than a mandatory post-reading hand-off in every passage.
- Word lookup scans the vocabulary library on first selection; caching reduces repeated work, but a dedicated indexed lookup would improve latency.
- Sentence highlighting during full-passage playback is not implemented because the existing TTS API does not expose reliable sentence timing.
