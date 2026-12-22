# Product Blueprint — English Upgrade for Software Developers

Status: living document. Reflects the actual codebase as audited and extended in this working session. Not aspirational — every infrastructure claim below is verified against real files.

## 1. Vision

Transform English Upgrade from a general English app into a platform that takes software developers from basic English toward professional technical communication: reading docs/issues/PRs without translation, understanding problem statements and pseudocode, writing technical English (commits, PRs, reviews, bug reports, status updates), speaking in interviews and technical discussions, and listening to technical conversations.

Audience: junior through senior developers, backend/frontend/DevOps/architects, across varying programming backgrounds — content difficulty must flex independently of English level.

## 2. Two separate competency dimensions

The single biggest architectural decision: **General English Proficiency** and **Technical English Competency** must never be collapsed into one score. A senior engineer can have deep technical vocabulary and weak general grammar, or vice versa. `src/stores/skillProfile.ts` already tracks CEFR per general skill (`reading`, `writing`, `listening`, `speaking`, `vocabulary`, `grammar`). Technical English competency is a second, derived dimension: the same skills, filtered to evidence whose source content carries `domainTags: ['technical']`.

This filter requires a `ctx → domainTags` reverse lookup across every content area (reading, listening, grammar, writing, speaking, real-life, career, engineering-lab) that does not exist yet in the frontend runtime. This is explicitly **not built yet** — building it partially (e.g. only for Reading) would produce a misleading "Technical English score." It is scoped as its own unit, to be built together with the Progress dashboard split (roadmap Phase 8).

## 3. Architecture rules (binding)

1. Reuse existing Pinia stores, the AI gateway (`ai-service/`), `src/persistence/versionedStorage.ts`, the assessment engine (`ai-service/assessment/`), TTS/speech recognition, SRS (`src/services/spacedRepetition.ts`), routing conventions, and UI components.
2. Extend Engineering Lab and Prompt Workshop rather than building competing modules.
3. No new database, no new backend service, no new dependency unless a concrete requirement forces it.
4. No duplicate business logic: before adding anything, check whether an existing store/service/exercise type already does it.
5. Content additions use the existing manifest + content-validation pipeline (`scripts/validate-content.mjs`, `scripts/build-objective-index.mjs`).

## 4. What already existed and is being reused directly

- **Exercise model** (`src/types/exercise.ts`): a single `Exercise` union (`multiple-choice`, `short-answer`, `reading-comprehension`, `writing-response`, etc.) shared by Grammar, Reading, Listening, Writing. New technical content is authored as data in this model, not new code.
- **Writing AI evaluation** (`ai-service/prompts.mjs` → `buildWritingEvaluationPrompt`, `src/services/aiClient.ts` → `evaluateWriting`, `src/stores/writingHistory.ts`): already a full free-text evaluation pipeline with dimension-level feedback, corrected text, Persian explanations, and immutable submission history (`addSubmission` / `addEvaluation`, never overwrites). `WritingPromptType` already includes `'technical'` and `'summary'` — a technical-writing prompt (`explain-technical`, in `public/data/writing/manifest.json`) already existed before this session. This is the mechanism for Technical Writing Lab; it needed content, not new code.
- **Reading content model** (`src/types/reading.ts`): `ReadingKind` already includes `'technical'`, `ContentMetadata.domainTags` already includes `'technical'` — both were declared but unused before this session.
- **Assessment engine** (`ai-service/assessment/`): server-authoritative CEFR placement, independent of the AI gateway, item banks kept server-side only. Reused as-is for general CEFR placement; not yet extended with technical-English items.
- **Evidence/progress** (`src/stores/learningEvidence.ts`, `src/services/progressMeasurement.ts`, `src/services/progressOverview.ts`): the evidence ledger (`EvidenceEntry`, keyed loosely by `ctx`) already powers all progress aggregation. It is the correct place to hang a technical/general split once the reverse lookup exists — not a new tracking system.

## 5. What this session actually built

### Phase 3 — Technical Reading (content-only, zero new code)
Four passages in `public/data/reading/`, `kind: 'technical'`, `domainTags: ['technical']`, using the existing `reading-comprehension` exercise type (MCQ + short-answer, deterministic grading):
- `ci-build-failure.json` — stack trace diagnosis
- `github-issue-dropdown.json` — bug report, reproduction, maintainer fix
- `api-rate-limits.json` — API documentation, rate-limit constraints
- `problem-statement-two-sum.json` — algorithm problem statement, constraints, complexity

### Phase 2 — Programming Problem English (content-only, zero new code)
Two more passages, same pipeline:
- `pseudocode-binary-search.json` — tracing pseudocode, loop/condition logic, complexity terminology
- `problem-statement-palindrome.json` — input/output phrasing variety, constraint language, in-place/O(1) follow-up

### Technical Writing Lab — first real content batch
Six prompts added to `public/data/writing/manifest.json`, using the existing AI-evaluated `writing-response`/writing-prompt pipeline, `promptType: 'technical'` or `'professional'`, `domainTags: ['technical']`:
- `commit-message-fix` — Git commit message for a bug fix
- `pr-description-retry-logic` — pull request description
- `code-review-comment` — constructive review comment on missing error handling
- `github-bug-report` — GitHub issue bug report
- `standup-update` — async daily stand-up update
- `clarification-request` — requesting clarification on an ambiguous ticket

All of the above verified via `node scripts/validate-content.mjs`, `npm run build:objectives`, `npx vue-tsc -b`, `npx vitest run` (126 files / 1326 tests) after every batch, with zero errors/warnings beyond the pre-existing baseline in `oxford/` content.

## 6. Explicitly not built yet

- Free-text AI-evaluated **reading** comprehension ("explain this passage in your own words") — current reading-comprehension exercises are deterministic only. The writing pipeline above can be pointed at a reading passage's content as its `task`, but this has not been wired as a first-class reading feature.
- Speaking Lab technical scenarios, Interview Simulator, Developer Communication Lab scenarios — all need new Engineering Lab / Career English content, not new infrastructure.
- General vs Technical English dashboard split (needs the reverse lookup from §2).
- Any new AI prompt builder, new exercise type, or new store. None have been needed so far — every technical-English feature shipped has been pure content reuse.

## 7. Roadmap (remaining)

1. Technical Writing Lab: extend coverage (ADRs, postmortems, incident reports) — same pipeline, more content.
2. Developer Speaking Lab + Interview Simulator: extend Engineering Lab / Career English with technical scenarios, reusing `useSpeakingPractice` and the existing mock-interview flow in `CareerView.vue`.
3. Technical Listening: extend `ListeningView.vue` content with technical conversations/meetings, same deterministic exercise model.
4. The `ctx → domainTags` reverse lookup + Progress dashboard General/Technical split.
5. Only if the above prove insufficient: a new free-text-evaluated reading exercise type, built as a thin extension of the existing writing-evaluation contract rather than a parallel system.
