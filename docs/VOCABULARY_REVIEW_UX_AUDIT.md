# Vocabulary Review UX Audit

## Existing flow

`ReviewView.vue` owns due-word loading, recall pretesting, speaking recognition, SRS recording, feedback, and session navigation. `SessionView.vue` owns the mixed daily session and reuses `WordRecallPrompt`; `PracticeView.vue` owns lesson recall. `WordMeaningsBlock.vue` is the shared vocabulary detail surface and `SpeechButton.vue` is the shared TTS control.

## Findings

- The review page repeated session context in disconnected blocks and had no persistent information hierarchy.
- Speaking was represented by a single generic button, so ready, listening, failure, and result states were difficult to distinguish.
- Raw English UI strings bypassed the explicit locale architecture.
- `WordRecallPrompt` previously displayed only `primaryMeaning()`, hiding additional verified senses.
- The existing stores and validation logic are sound and remain the source of truth.

## Redesign boundary

The redesign changes the templates and interaction copy only. `wordProgress`, SRS scheduling, speech recognition, pronunciation scoring, Hard Words, vocabulary normalization, and session transitions remain reused.
