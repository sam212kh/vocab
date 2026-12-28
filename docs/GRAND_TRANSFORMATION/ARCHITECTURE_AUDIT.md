# Architecture audit

## Stack

The repository uses Vue 3, TypeScript, Composition API, Pinia, Vue Router, Vite, Tailwind, Vitest, an AI Gateway, a TTS service and versioned localStorage repositories.

## Existing shared systems

- Vocabulary: `vocabulary.ts`, `vocabularyMeanings.ts`, `WordMeaningsBlock`.
- Hard Words: `stores/hardWords.ts`, `hardWordsLookup.ts`.
- Evidence: `learningEvidence`, `evidenceEngine`, `evidenceBridge`.
- Planning: `journeyPlanner`, `learningRecommendation`, `guidedLearning`.
- AI: `aiClient`, server-side validation and provider fallback.
- Content: manifests under `public/data`, loaded by cached services.

The primary architectural risk is uneven adoption: some newer modules use shared evidence and localization, while older templates still contain direct English strings.

