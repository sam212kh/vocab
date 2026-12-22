# Learning Curriculum — Developer English Modules

Companion to `docs/PRODUCT_BLUEPRINT.md`. Describes the curriculum structure for the developer-English modules and which parts are actually implemented as content versus still planned.

## Module: Technical Vocabulary

Not a separate system — technical words are tagged `domainTags: ['technical']` on existing vocabulary entries and surfaced through the existing SRS (`src/services/spacedRepetition.ts`, SM-2-based) and `src/stores/wordProgress.ts`. No bulk vocabulary list has been generated in this session; categories identified for future batches: Programming Fundamentals, Data Structures & Algorithms, Software Engineering, Backend, Frontend, Database, DevOps, AI/LLM terminology, Professional Communication. Each batch should follow the existing `Word` schema in `src/types/vocabulary.ts` (word, meaning, pos, synonyms, examples, miniContext) — no schema change needed.

## Module: Technical Reading Lab — implemented (first slice)

Location: `public/data/reading/`, `kind: 'technical'`.

| Passage | Category | CEFR | Objectives |
|---|---|---|---|
| `ci-build-failure.json` | Error messages / stack traces | B1-B2 | trace reading, cause inference |
| `github-issue-dropdown.json` | GitHub issues | B1-B2 | bug report comprehension, repro steps |
| `api-rate-limits.json` | API documentation | B1-C1 | constraint/limit comprehension |
| `problem-statement-two-sum.json` | Algorithm problem statements | B1-B2 | requirement + constraint comprehension |
| `pseudocode-binary-search.json` | Pseudocode | B1-B2 | tracing execution, complexity terms |
| `problem-statement-palindrome.json` | Algorithm problem statements | B1-B2 | input/output phrasing, in-place constraint |

Exercise types used: `reading-comprehension` (multiple-choice) and `short-answer`, both deterministic, both already supported by the shared exercise engine — no new exercise type was needed for this slice.

Not yet covered from the original category list: PRs, code reviews, RFCs, release notes, technical blog posts, framework/DevOps docs, engineering discussions. Same pipeline applies — pure content addition.

Not yet implemented: free-text "explain in your own words" / "summarize" comprehension with AI evaluation that separates language mistakes from technical misunderstanding. The existing `writing-response` exercise type is deterministic-only (word count / required elements); true AI grading for free text currently only exists through the Writing feature's own pipeline (see below), not inside Reading.

## Module: Programming Problem English — implemented (first slice)

Delivered as two of the Reading passages above (`problem-statement-two-sum.json`, `pseudocode-binary-search.json`, `problem-statement-palindrome.json`), covering:
- Unit 1 (problem statement comprehension): main task, expected output — covered by all three.
- Unit 2 (input/output phrasing): covered by `problem-statement-palindrome.json`.
- Unit 3 (constraints): `at most`, `at least`, `non-negative`, `in-place` — covered across all three.
- Unit 4 (conditions/instructions): `unless`, `provided that`, `in case of` — covered by `pseudocode-binary-search.json`.
- Unit 5 (pseudocode interpretation): loop/condition/return tracing — covered by `pseudocode-binary-search.json`.
- Unit 6 (algorithm terminology): time/space complexity, binary vs. linear search — covered by `pseudocode-binary-search.json`, `problem-statement-two-sum.json`.

Not yet covered: step-ordering exercises, "find the missing condition," "explain the solution in English" (free-text, needs the same AI-evaluation gap noted above).

## Module: Technical Writing Lab — implemented (first slice)

Location: `public/data/writing/manifest.json`, `promptType: 'technical'` / `'professional'`, `domainTags: ['technical']`. Pipeline: `WritingView.vue` → `evaluateWriting` (`src/services/aiClient.ts`) → `ai-service/prompts.mjs` `buildWritingEvaluationPrompt` → dimension-scored `WritingEvaluation` (grammar, vocabulary, task completion, etc.) → `src/stores/writingHistory.ts` (immutable submission + evaluation history, versioned persistence).

| Prompt | Category | CEFR |
|---|---|---|
| `explain-technical` (pre-existing) | Explaining a concept in plain English | B2 |
| `commit-message-fix` | Code communication | B1-B2 |
| `pr-description-retry-logic` | Engineering communication | B2 |
| `code-review-comment` | Engineering communication | B1-B2 |
| `github-bug-report` | Engineering communication | B1-B2 |
| `standup-update` | Remote work communication | B1 |
| `clarification-request` | Remote work communication | B1-B2 |

Not yet covered: ADRs, technical proposals, incident reports/postmortems, design documents — same pipeline, future content batch.

## Module: Developer Speaking Lab — not yet implemented

Plan: extend `SpeakingPracticeView.vue` / `GuidedSpeakingView.vue` content with technical scenarios (explain a project, describe debugging approach, discuss a trade-off), reusing `useSpeakingPractice` and existing speech recognition. No code changes anticipated — same gap pattern as Writing (content only), except technical speaking evaluation needs to honestly separate "speech recognition confidence" from "language quality" from "technical answer quality," per the product blueprint's rule against overclaiming pronunciation accuracy.

## Module: Technical Interview Simulator / Developer Communication Lab — not yet implemented

Plan: extend `CareerView.vue`'s existing mock-interview tab and Engineering Lab with technical interview tracks (General SE, Backend, Frontend, Architecture, DevOps, AI Engineering) and workplace-communication scenarios (disagreeing professionally, negotiating a deadline, reporting production issues). Needs adaptive question sequencing — check whether `ai-service/assessment/engine.mjs`'s adaptive item selector can be reused for interview-question sequencing before building a new one.

## Module: Technical Listening — not yet implemented

Plan: extend `ListeningView.vue` content (`public/data/listening/`) with technical conversations/meetings/incident discussions, same deterministic `listening-comprehension` exercise type already in the shared engine.

## Progress measurement

General English CEFR per skill: already live (`src/stores/skillProfile.ts`). Technical English as a separate measured dimension: **not yet live** — needs the `ctx → domainTags` reverse lookup described in the product blueprint, deliberately not half-built.
