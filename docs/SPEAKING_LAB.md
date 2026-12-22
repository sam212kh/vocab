# Speaking Lab

## Status: live-practice path is real and complete; permanent attempt history is a genuine, NOT ATTEMPTED gap

## What already works (verified by code audit, consistent with the earlier
full-application audit in `docs/APPLICATION_ARCHITECTURE_AND_FEATURE_AUDIT.md`)

- `src/views/SpeakingPracticeView.vue` and `src/views/GuidedSpeakingView.vue`
  are both real, working features: speech recognition via
  `src/composables/useSpeakingPractice.ts`, real TTS playback, real
  pronunciation-pass scoring (`checkPronunciation`,
  `SPEAKING_PASS_SCORE`), words sorted by SRS `practicePriority`.
- `src/stores/speakingProgress.ts` persists `SpeakingTopicProgress` — one
  **aggregate** record per topic (versioned, `STORAGE_KEY =
  'english-upgrade-speaking-progress'`).
- No fabricated pronunciation scores found: the existing code already
  distinguishes recognition confidence from a pass/fail threshold rather than
  claiming phoneme-level analysis it cannot back up.

## The real gap

`speakingProgress.ts` stores only the **aggregate** (best/latest mastery per
topic). There is no per-attempt record analogous to `labAnswerHistory.ts` —
no store holding, per submission: original transcript, prompt, timestamp,
evaluation, corrected transcript, suggested natural response, or a
recording reference. Phase 2's explicit list of what each attempt must
preserve is therefore **not implemented**.

This was not attempted this session: building it properly means a new
`speakingAttemptHistory.ts` store (same `createVersionedRepository` pattern
as `labAnswerHistory.ts`), a permanent history view analogous to
`EngineeringLabAttemptsView.vue`, and wiring it into both
`SpeakingPracticeView.vue` and `GuidedSpeakingView.vue` — real, scoped,
non-trivial new engineering, not a content-only or one-line fix. Attempting
it in the time remaining in this session risked exactly the shallow,
unverified result this mission's own rule 8 ("do not invent test results or
browser verification") forbids.

## Recommended next scoped unit (not started)

1. `src/types/speakingAttempt.ts` or extend `speakingProgress.ts`'s types
   with a `SpeakingAttempt` record (transcript, prompt id, timestamp,
   evaluation, correctedTranscript, naturalSuggestion, pronunciationScore or
   `'not-measured'`, recordingRef `string | null`).
2. `src/stores/speakingAttemptHistory.ts` — `addAttempt()` (append-only),
   versioned persistence, same migration pattern as every other store.
3. Wire `addAttempt()` into `SpeakingPracticeView.vue` and
   `GuidedSpeakingView.vue` right after each scored attempt.
4. A permanent history view/route, mirroring
   `EngineeringLabAttemptsView.vue`'s read-only, expandable list.
5. Tests mirroring `labAnswerHistory.test.ts`'s coverage (immutability,
   append-only, legacy migration).

## Verification performed

Code audit only (`speakingProgress.ts`, `SpeakingPracticeView.vue`,
`GuidedSpeakingView.vue`, `useSpeakingPractice.ts`). No code written, so
nothing to typecheck/test/browser-verify for this phase. Marked
**NOT ATTEMPTED** in the master report, not IMPLEMENTED.
