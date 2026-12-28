# Phase 22 — Reading Curriculum

## Existing content

The repository already contains five authored reading passages: A1 personal message, A2 dialogue, B1 article and story content, and B2 professional/technical communication. Each manifest entry has CEFR metadata, objectives and a separate JSON passage with Persian translations and exercises.

`src/services/readingCurriculum.ts` now derives a lesson plan from that authored metadata. It identifies the dominant strategy from the existing exercise kinds and exposes the sequence: objective, vocabulary preparation, strategy, reading, guided comprehension, independent comprehension, transfer and review.

This is a curriculum contract, not a claim of complete A1–B2 reading coverage. No unsupported passage was generated.
