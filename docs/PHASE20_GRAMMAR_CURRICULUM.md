# Phase 20 — Grammar Curriculum

## Audit

Grammar already had a manifest at `public/data/grammar/manifest.json`, one JSON file per topic, the shared `Exercise` model, `exerciseEngine.ts`, `grammarProgress` and evidence recording through `useEvidenceRecorder`.

The missing piece was a navigable curriculum contract. The old page grouped topics by CEFR and opened any topic directly, but did not expose a lesson sequence, communication objectives or recommended prerequisites.

## Implemented

`src/services/grammarCurriculum.ts` builds a path from the existing manifest. It orders the available content from foundational A1 topics through A2, B1 and B2 topics, preserves the manifest's objective IDs, and exposes recommended prerequisites. It does not invent completion or create a second progress store.

Current available content: 13 topics — A1 (3), A2 (4), B1 (4), B2 (2). This is a map of available content, not a claim that the application has complete CEFR coverage.

Each topic now presents this learning sequence before practice:

1. Meaning
2. Usage
3. Sentence pattern
4. Contextual examples
5. Guided construction
6. Independent production
7. Transfer to a new context
8. Spaced review

The existing JSON explanation, Persian explanation, examples, exercises, evidence ledger and SM-2 scheduling remain the sources of truth.
