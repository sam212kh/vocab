# Phase 20 — Skill Integration

Grammar keeps its existing integrations:

- Vocabulary and Daily Journey consume grammar manifest exercises through `journeyContent.ts`.
- Evidence is recorded through `useEvidenceRecorder`, `evidenceBridge.ts` and the shared ledger.
- Topic review uses the same spaced-repetition engine as vocabulary.
- Audio examples use the shared `AudioPlayer` and TTS infrastructure.
- The shared Exercise Engine remains responsible for typed-answer normalization, alternatives and targeted feedback.
- Guided Learning and dashboard recommendations can continue to identify grammar topics by manifest ID and objective ID.

No new learner profile, SRS, exercise validator or assessment database was added.
