# Phase 18 Implementation

## Delivered

- Audited and reused Guided Speaking, Conversation Tutor, TTS, Speech Recognition, Performance and evidence services.
- Added `speakingCurriculum.ts` to order existing authored topics from A1 through B2 without generating content.
- Added curriculum tests for compound CEFR bands, ordering and repeat/open step counts.
- Added typed responses to Guided Speaking.
- Added editable speech transcripts before submission.
- Added explicit input modality tracking for Guided Speaking records.
- Preserved objective transcript-match scoring only for repeat steps.
- Kept open-ended responses ungraded unless the learner uses the existing Conversation Tutor.
- Preserved existing Conversation Tutor feedback modes and persisted context.

## Test and build status

Validation completed locally:

- Phase 18 and related evidence tests: 10 passed.
- Full Vitest suite: 75 files and 867 tests passed.
- `npm run build`: passed.
- `git diff --check`: passed.
- Browser smoke test: not completed; the first attempt was blocked by the onboarding redirect and the retry helper could not start the dev server on port 5173 within its timeout.

## Remaining limitations

- Guided Speaking open responses are not automatically language-evaluated; this is intentional until a structured evaluator is added to the existing AI Gateway.
- Guided Speaking records are session-local; durable speaking progress remains represented by existing Performance/Evidence events.
- Existing authored content determines actual topic coverage. No unverified A1/B2 topics were invented.
- Speech recognition availability and transcript quality remain browser-dependent.
