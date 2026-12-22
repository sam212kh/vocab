# General English / Technical English Dashboard Split

## Status: NOT ATTEMPTED — deferred both times it came up this session, for the same documented reason

`ProgressView.vue` currently aggregates from `useJourneyStore`,
`useLearningEvidenceStore`, `useWordProgressStore`,
`useImmersiveProgressStore`, and several pure services
(`computeIntelligence`, `buildProgressOverview`, `buildSkillMeasurements`,
`vocabularyMastery`) into one undivided view. CEFR proficiency
(`skillProfile.ts`) is also a single, undivided estimate.

## Why this was not built

Evidence entries (`EvidenceEntry` in `src/types/evidence.ts`) record a `ctx`
(context id — a lesson, passage, or scenario id) but **no domain tag**.
Content manifests *do* carry `domainTags: ['technical' | 'general' | ...]`,
but there is currently no runtime reverse-index mapping an evidence `ctx`
back to its originating content's `domainTags`, and that index would need
to span at least 7 content areas (reading, listening, grammar, writing,
speaking, real-life, career, engineering-lab) to be honest rather than
partial.

Building the split without that index first would mean one of two bad
outcomes: (a) a "Technical English" number computed from only
Engineering-Lab evidence, silently excluding technical reading/writing/
interview evidence recorded elsewhere and understating it, or (b) a visibly
incomplete number presented as if it were complete. Both violate this
mission's own rule 9 ("no fabricated scores") and the earlier, same
decision was already made and reported in this session before Phase 2/3/4
work began.

## What a correctly-scoped unit would require

1. A `ctx → domainTags` lookup built once from the full content tree (the
   same `loadRepoContent`/manifest-walking approach `scripts/content-load.mjs`
   already uses at build time — the frontend would need either a prebuilt
   index artifact, analogous to `objectives-index.json`, or a runtime
   manifest walk).
2. A pure function partitioning `ItemSummary`/evidence by that tag before
   feeding today's `buildSkillMeasurements`/`computeIntelligence` — reusing
   those functions twice (general-only evidence, technical-only evidence)
   rather than writing a second scoring system.
3. Two summary cards/sections in `ProgressView.vue` (or a tab split), each
   independently labelled, with CEFR (general) kept separate from any
   technical-track scoring (interview/lab verdicts are not CEFR levels and
   must not be blended into one).
4. Guest mode, RTL, and existing progress preserved — no change to
   `skillProfile.ts`'s stored shape needed, since this is a read-side split,
   not a new persisted field.

## Verification

None — no code was written for this phase. Marked **NOT ATTEMPTED** in the
master report.
