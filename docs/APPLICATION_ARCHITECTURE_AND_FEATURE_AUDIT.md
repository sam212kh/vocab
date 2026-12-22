# Application Architecture & Feature Audit

Date: 2026-12-22
Scope: investigation only, no code changed. All findings below are verified by reading actual source files unless marked as an assumption. File paths are relative to repo root (`/media/sam/Dev2/my-projects/vocabulay-app`) unless absolute.

## 1. Executive Summary

The app ("english-upgrade") is a Vue 3 + Pinia + Vite + TypeScript single-page app for Persian-speaking learners of English, backed by two small dependency-free Node services (`ai-service/`, `tts-service/`) and a large static JSON content tree (`public/data/`). The logic layer (stores, services, persistence) has deep automated test coverage (120 vitest files); the Vue UI layer (components, views, router) has none. There is no CI and no containerization — deploys are manual SSH + systemd + nginx, which matches the project's own `DEPLOY.md`. The AI integration is a real, working multi-provider gateway with versioned prompts, JSON-repair retries, and a strictly separate server-authoritative CEFR placement/assessment engine (no LLM involved in scoring). Every major advertised feature (Learn, Practice, Vocabulary/Hard Words, Daily Journey, Placement, Real-Life English, AI Tutor/Coach, Listening, Speaking, Progress) was opened and verified as functionally wired, not stubbed. The main technical debt is inconsistent ad-hoc localStorage usage outside the shared versioned-persistence pattern, one unmigrated store (`immersiveProgress.ts`), and stray compiled `.vue.js` artifacts committed to git.

For the stated goal — evolving this into a professional English platform for software developers — the repo already has a directly analogous subsystem (`Engineering Lab` / `Prompt Workshop`, `public/data/engineering-lab/`) covering technical/developer English, so most of the Section 7 goals map to "extend existing module" rather than "build new architecture."

## 2. Current Architecture

**Stack**: Vue 3.5 + Pinia 3 + vue-router 4 + TypeScript 5.9 + Vite 7 + Tailwind 4 (`package.json`). Build: `vue-tsc -b && vite build`. Test: `vitest run` for `src/`, `node --test` for the two backend services.

**Directory structure** (top level of `src/`): `assets, components/{art,context,conversation,exercise,help,journey,lab,layout,learn,practice,progress,report,ui,vocabulary,writing}, composables, persistence, router, services, stores, types, views`. 414 files under `src/`. 87 `.vue` files (44 components, 42 views, `App.vue`).

**Three separately deployed runtimes** (confirmed via `vite.config.ts` proxy targets, `DEPLOY.md`, `docs/AI_SERVICE_DOMAIN_DEPLOY.md` — docs and config agree):
- Frontend SPA: static `dist/` on nginx, `vocab.tetrahost.ir`.
- TTS proxy: `tts-service/server.mjs`, systemd unit, local port 8787.
- AI gateway: `ai-service/server.mjs`, systemd unit, local port 8788, domain `ais.tetraflow.cloud`, itself calling an upstream `ai.tetraflow.cloud`.

No Dockerfile, no `docker-compose`, no `.github/workflows/`. `DEPLOY.md` states explicitly there is no CI/CD: pushes to `main` are deployed by SSHing into the server and rebuilding by hand. This is consistent with everything else found — not aspirational documentation.

**Routing**: `src/router/index.ts`, ~44 routes (full table in Section 3). Two navigation guards in `router.beforeEach`: an onboarding redirect and a mandatory CEFR-placement guard (`src/router/placementGuard.ts`) that gates 20 route names behind a completed placement assessment.

**State management**: Pinia, 28 stores in `src/stores/`. All 28 are actually imported and used by at least one view/component — none are dead/unwired. 27 of 28 use one shared pattern (`createVersionedRepository` from `src/persistence/versionedStorage.ts`); one (`immersiveProgress.ts`) bypasses it with raw `localStorage` calls.

**Data persistence**: `src/persistence/versionedStorage.ts` — a single ~97-line module. Every store wraps its localStorage key in a `{__version, data}` envelope and supplies its own `migrate(data, storedVersion)` function, run unconditionally on every load (not just on version mismatch), with legacy pre-envelope data and corrupt JSON both handled safely (fallback to `defaultValue()`). No central registry of keys/versions; each store defines its own constants independently (no collisions found).

**API integrations**: frontend talks to its own two backend services only (`src/services/aiClient.ts` → `ai-service`, `src/services/speech.ts` → `tts-service`); no third-party API is called directly from the browser.

**AI service architecture**: `ai-service/` is a dependency-free Node HTTP server exposing chat-style endpoints (conversation, writing eval, interview answers, lab answers, sentence eval, etc.) plus a completely separate, non-LLM, server-authoritative assessment engine mounted at `/api/assessment/*`. Provider abstraction (`ai-service/providers.mjs`) supports `cloud` (OpenAI-compatible gateway, the only one actually enabled in production), `ollama` (legacy, still in code, not reachable in prod), and a `test` provider for the test suite.

**TTS implementation**: `tts-service/server.mjs`, dependency-free, three interchangeable providers (`piper` default/local binary, `google` unofficial endpoint, `azure` Neural TTS), disk cache keyed by content hash, per-IP rate limiting.

**Audio / speech recognition**: handled client-side via `src/services/speech.ts` (TTS playback, voice/rate prefs) and a speech-recognition composable/service used by `SpeakingPracticeView.vue`, `GuidedSpeakingView.vue`, `HardWordsMemoryLab.vue`, `CoachView.vue` (voice input gated by `isSpeechRecognitionSupported()`).

**Testing infrastructure**: 120 `*.test.ts` files in `src/`, all under `src/stores/` or `src/services/` — zero test files under `src/components/` or `src/views/`. `ai-service/` has 6 test files, `tts-service/` has 1. So logic/state layer is heavily tested; the actual UI layer has no automated coverage at all.

**Build and deployment**: see runtime topology above. `vite.config.ts` dev-proxies `/api/tts`, `/health` → TTS service and `/api/ai`, `/api/assessment` → AI service, both configurable via env vars matching the systemd ports used in production.

## 3. Complete Feature Inventory

Full route table (`src/router/index.ts`): `/` Dashboard, `/courses/:courseId` Course, `/courses/:courseId/lessons/:lessonId` Lesson, `/lessons` Lessons list, `/learn` → redirects to `/lessons`, `/practice`, `/meaning-recall`, `/quiz`, `/cloze`, `/listen-guess`, `/matching`, `/listen-repeat`, `/hard-words`, `/speaking-practice`, `/review`, `/session`, `/profile`, `/skills`, `/grammar`, `/reading`, `/writing`, `/listening`, `/guided-speaking`, `/ai-settings`, `/conversation`, `/coach`, `/immersive`, `/real-life`, `/career-english`, `/engineering-lab` (+ `/engineering-lab/profile`, `/daily`, `/attempts`, `/scenario/:id`, `/:moduleId`), `/prompt-workshop` (+ `/:challengeId`), `/daily-journey`, `/onboarding`, `/placement`, `/learning-path`, `/progress` (+ `/history`), catch-all 404.

Below, each requested feature as actually verified (not inferred from naming):

- **Learn** — `LessonsView.vue` → `CourseView.vue` → `LessonView.vue`. Loads `CourseManifest[]`, reads `useWordProgressStore`. Complete end-to-end.
- **Practice** — `PracticeView.vue`. Recall drill against Persian meaning, max-2-attempts-before-reveal logic, writes to `useWordProgressStore.recordCorrect/recordWrong` and evidence via `useEvidenceRecorder`. Complete, no stubs.
- **Vocabulary / Hard Words** — `HardWordsView.vue` + `src/components/vocabulary/HardWordsMemoryLab.vue`. Enriches stored `{word, meaning, addedAt}` into full `Word` objects; multi-step memory lab (recall → listen → repeat → meaning-recall → context → independent-use → result) with self-assessment and a passive "just listening" mode. Complete.
- **Flashcards** — no route/view literally named "Flashcards"; `HardWordsMemoryLab.vue` is the functional equivalent and is fully implemented.
- **Spaced Repetition (SRS)** — `src/services/spacedRepetition.ts`, `calculateNextReview()`, an SM-2 variant: wrong answers reset interval to 0 with a 10-minute re-review delay and ease −0.2 (floor 1.3); correct answers follow standard SM-2 ease/interval growth (1 day → 6 days → `interval*ease`). Card state is `WordProgress` (`src/types/vocabulary.ts`): `status, level, streak, easeFactor, intervalDays, nextReviewAt, practicePriority`, plus an optional `recovery` sub-object for failed-word re-learning. Grading wired in `src/stores/wordProgress.ts` (`recordCorrect`/`recordWrong`); `getDueWords()` sorts by priority then oldest due date. Complete and real, not a placeholder.
- **Planner / Daily Goals / Daily Journey** — `src/views/JourneyView.vue` + `src/stores/journey.ts` + `src/components/journey/*`. Builds a daily multi-activity plan (`planJourney`) from a `PlannerInput` that includes recent mistakes, weak skills (≥10 observed events and <70% accuracy), speaking-enabled setting, and transfer-pattern evidence. Session state is versioned and defensively migrated, capped at 3000 evidence entries. Gated behind the placement guard. Complete.
- **Assessment / Placement** — `src/views/PlacementView.vue` calling `src/services/assessmentClient.ts` → `ai-service/assessment/*`. This is **not an LLM feature** — a dedicated adaptive item-selection engine (`ai-service/assessment/engine.mjs`) with server-held answer banks (`ai-service/assessment/banks/*.json`), server-side session persistence to disk, and allowlisted sanitized responses (never leaks correct answers to the client). Covers vocabulary, grammar, listening, reading, writing, speaking at placement and skill-check granularity. Complete, and specifically the subject of a recent regression fix (see below).
- **Real-Life English** — `RealLifeView.vue`. Real AI calls (`expressInEnglish`, `requestTutorTurn`), progress in `useRealLifeProgressStore`/`useSavedExpressionsStore`, mistake reporting, speaking integration. Complete (depends on live AI service responding — an operational dependency, not a code stub).
- **AI Tutor** — two distinct screens: `ConversationView.vue` (scenario-based tutor sessions, difficulty seeded from learner's self-reported level) and `CoachView.vue` (free-form chat with persisted multi-conversation history and voice input). Both complete.
- **Listening** — `ListeningView.vue`. Manifest-driven activities, progress via `useContentProgressStore`, evidence recording. Complete.
- **Speaking / Pronunciation** — `SpeakingPracticeView.vue` (lesson-vocabulary pronunciation, priority-sorted) and `GuidedSpeakingView.vue` (topic/step curriculum scored against a pass threshold). Both complete; one cosmetic dead-code note (an unused local `delay()` helper in `SpeakingPracticeView.vue`), not a functional defect.
- **Text-to-Speech** — see Section 2 TTS implementation. Fully wired client (`speech.ts`) and server (`tts-service/server.mjs`), including Persian voice handling.
- **Progress Tracking / Statistics** — `ProgressView.vue`, aggregates from `useJourneyStore`, `useLearningEvidenceStore`, `useWordProgressStore`, `useImmersiveProgressStore`, several compute services (`computeIntelligence`, `buildProgressOverview`, `vocabularyMastery`, `buildSkillMeasurements`). Nothing hardcoded; all computed from live store state. Complete.
- **Engineering Lab / Prompt Workshop** (not in the original request list, but directly relevant to Section 7) — `src/views/EngineeringLab*View.vue`, `src/views/PromptWorkshopView.vue`, content under `public/data/engineering-lab/{technical,prompts,communication,daily,scenarios}`. This is an existing, shipped module specifically about developer/technical English and prompt-engineering practice.

A repo-wide grep for `TODO`/`FIXME`/stub markers across `src/views` and `src/components` found none; the only `console.*` calls present in files read are legitimate error-path logging, not placeholder handlers. References to "mock" in `CareerView.vue` are the intentional Mock Interview feature, not an incomplete stub.

**Known recent bug** (commit `1918d7a`, 2026-12-21): the placement guard could permanently trap a learner at `/placement`. Root cause: `ai-service/assessment/engine.mjs`'s `estimateLevel()` returned `level: null` whenever no CEFR level reached a 70% "held" accuracy bar, even with sufficient evidence — this null propagated to `status: 'not_assessed'` forever, so `hasValidPlacement()` kept failing and the guard kept bouncing the learner back. Fixed by adding evidence-backed fallbacks (place at highest borderline level, else A1 floor) and extracting the guard into `src/router/placementGuard.ts` for isolated unit testing; regression tests now explicitly cover the pre-fix trap state. This is relevant context for anyone touching assessment scoring next.

## 4. Data Flow and Architecture

**Vocabulary word shape** (from `public/data/batch-01.json`): `{word, meaning, level, pos, synonyms: [[word, meaning], ...], examples: [[english, persian], ...]}`. Enriched at load time into the full `Word` interface (`src/types/vocabulary.ts`): adds `courseId, lessonId, lemma?, clozeVariants?, miniContext, collocations?, relatedExpressions?, usage?, contextMeanings?, icon?`.

**Manifest architecture**: `public/data/manifest.json` (top-level, `version: 2`) lists courses, each with `lessons: LessonManifest[]` where each lesson is just `{id, title, subtitle?, file, type}` pointing at its own JSON file. Each content domain (grammar, reading, listening, etc.) has its own nested manifest under `public/data/<domain>/manifest.json`, and its own JSON shape — there is no single universal content schema, only a shared pointer convention at the manifest level. `scripts/content-load.mjs` walks all of `public/data/**/*.json` for tooling; `scripts/build-objective-index.mjs` and `scripts/validate-content.mjs` (wired into `npm run check:content`) are the schema/consistency gates, though nothing in CI currently runs them automatically (no CI exists at all — see Section 3/6).

**Progress storage / SRS scheduling**: see Section 3. Storage key `english-upgrade-word-progress`, versioned v2, with dedup-by-`wordId` migration.

**User preferences**: `aiSettings.ts` (`AISettings{enabled, provider, model, explanationLanguage, feedbackDetail, allowFallback}`, versioned v2 — the v2 migration forcibly rewrites any stored `provider: 'ollama'` to `'cloud'`, self-healing old browsers after the Ollama removal); `sessionSettings.ts` (`speakingEnabled`, v1). Separately, **not** versioned: locale (`src/services/locale.ts`) and TTS provider/rate/voice (`src/services/speech.ts`), both plain ad-hoc localStorage.

**LocalStorage keys found outside the versioned-store pattern** (ad-hoc, no migration safety net): `english-upgrade-immersive-progress` (whole store, `src/stores/immersiveProgress.ts`), `english-upgrade-tts-provider/-tts-rate/-tts-voice` (`speech.ts`), `english-upgrade-lab-preview` (`labExpressions.ts`), `english-upgrade-missing-vocabulary` (`missingVocabulary.ts`, capped at last 5000 entries), `english-upgrade-locale` (`locale.ts`).

**AI conversation persistence**: entirely client-side. `src/stores/conversations.ts` persists session/message history to localStorage via the versioned-repository pattern, capped at `MAX_MESSAGES_PER_SESSION`. The server (`ai-service/server.mjs`) is stateless per request for chat — it receives the full transcript each call and has no session store for conversation. The one exception is the assessment module, which does keep server-side session state on disk, by design, since it must protect answer keys.

**Assessment results**: scored and held server-side (`ai-service/assessment/sessions.mjs`, disk-persisted under `ASSESSMENT_STATE_DIR`); the client only ever receives sanitized, answer-stripped data and the final computed level, which it then writes into `useSkillProfileStore`.

**Data migration mechanism**: no standalone migration script exists; migration is inline per-store via `versionedStorage.ts`'s `migrate(data, storedVersion)` contract, invoked on every `load()`, not just on a version bump. Confirmed version bumps in the wild: `wordProgress` v1→v2, `aiSettings` v1→v2 (the Ollama-default fix), `interviewHistory`, `skillProfile`, `writingHistory` all at v2.

## 5. AI Integration Analysis

- **Architecture**: `ai-service/server.mjs` is the single entrypoint; `providers.mjs` defines a uniform `{configured(), healthCheck(), generate()}` contract across `cloud` (OpenAI-compatible, production), `ollama` (legacy, code present but not reachable in prod — `AI_PROVIDER=cloud` is set explicitly in the production env template, and `AISettingsView.vue` has an explicit comment that Ollama is not offered to users), and a `test` provider used only by the test suite.
- **Model selection**: `ai-service/models.mjs` resolves a logical feature (`conversation, grammar, writing, exercise_generation, reading_analysis, vocabulary, assessment`) to a model via `resolveFeature`/`fallbackFor`, with a free→paid fallback guard that requires an explicit opt-in. Live aliases confirmed in config/docs: `gemini-tutor`, `gemini-default`; a separate non-chat "Decisions API" client (`decisions.mjs`) talks to a classification-only model (`free/jev-1.13`) for structured yes/no/choice/number judgments, kept architecturally distinct from the chat path (enforced by a test that greps the source to prove chat endpoints never use the `assessment` feature).
- **Prompt management**: `ai-service/prompts.mjs`, one versioned builder function per feature (writing eval, conversation, interview answer, lab answer/scenario, sentence eval, prompt eval, model answer, summary, repair), each returning `{system, user, promptVersion}`. No secrets or provider config embedded in prompt text.
- **API communication / error handling**: `runGeneration()` in `server.mjs` resolves provider+model, enforces an allowed-model list, retries malformed JSON up to a configured limit using a dedicated repair prompt, enforces response-size and submission-size caps, and applies fallback only when explicitly allowed by the request (`allowFallback: true`), reporting `fallbackUsed: true` back to the caller rather than silently swapping models.
- **Context management / conversation history**: stateless server, full-transcript-per-request, client-owned history (see Section 4). This means there's no server-side token-budget trimming of long conversations beyond the client's own `MAX_MESSAGES_PER_SESSION` cap — worth checking before adding longer technical-writing review sessions.
- **Response parsing**: `ai-service/validation.mjs`'s `extractJson()` strips code fences and extracts the outermost JSON object; per-endpoint validators sanitize/coerce model output (e.g. reject invented sentence fragments, reject unknown enum values) rather than trusting the model.
- **Token management**: per-feature `maxTokens`/timeout, submission/response char caps, bounded repair-retry count; usage figures (`promptTokens/completionTokens/totalTokens`) are read back from the provider response but there is no cost/budget tracking beyond the free-model fallback guard.
- **Reuse opportunity for Section 7 goals**: the prompt-builder pattern in `prompts.mjs`, the shared `runGeneration()` pipeline, and the existing Engineering Lab content/prompts (`public/data/engineering-lab/prompts`) are directly reusable for a "Technical Writing" or "Developer Communication" feature — it would be a new prompt builder plus a new feature key in `FEATURES`/routing config, not a new service.

## 6. Learning Experience Analysis

- **New learner start**: router's onboarding guard sends any learner with `onboardingCompletedAt === null` (and no pre-existing word-progress/journey history) to `/onboarding`; existing learners are silently marked onboarded instead of replaying onboarding.
- **Mandatory gate**: the placement guard (`src/router/placementGuard.ts`) blocks 20 route names until `useSkillProfileStore().profile.assessedOverall` has a truthy `level` and `status !== 'not_assessed'` — so a learner cannot reach Dashboard, Practice, Lessons, Journey, Progress, etc. before finishing the CEFR placement test. This is a strict, enforced gate, not a suggestion.
- **Lesson selection**: manifest-driven course/lesson picker (`LessonsView.vue`/`CourseView.vue`), not adaptively ordered by itself; adaptivity instead happens inside the Daily Journey planner (`planJourney`), which picks activities based on weak-skill evidence, recent mistakes, and recently-completed sources (6-item no-repeat window).
- **Vocabulary introduction**: per-lesson batches of words (`public/data/batch-*.json`), surfaced through `LessonView.vue`/`PracticeView.vue`, with meanings/examples/synonyms bundled per word.
- **Exercise generation**: mostly static, pre-authored content (quiz/cloze/matching/listen-guess all draw from manifest-defined JSON), not LLM-generated on the fly for core drills; the AI service is used for open-ended feedback (writing eval, conversation turns, sentence eval) rather than generating the structured drills themselves.
- **Progress calculation**: SM-2-derived `easeFactor`/`intervalDays`/`streak` per word (Section 3), aggregated at the dashboard level via `computeIntelligence`/`buildProgressOverview`.
- **Weak-area identification**: evidence-based — the Journey planner and Progress dashboard both key off accuracy thresholds (<70%) over a minimum observed-event count (≥10), not a single wrong answer.
- **Revision scheduling**: SRS `nextReviewAt`/`practicePriority`, surfaced via `ReviewView.vue`/`getDueWords()`.
- **Daily goals**: handled inside the Daily Journey planner/session rather than as a separate standalone "goals" feature; `learnerProfile.ts` does hold a `LearningGoal`/`StudyDurationMinutes` preference that likely feeds planning (not independently verified beyond the store's field list in this pass).
- **Gaps relevant to Section 7**: (a) exercises are overwhelmingly static/pre-authored rather than AI-generated-on-demand, so a "Programming Assessment English" or "Adaptive AI Tutor" goal that wants dynamically generated technical exercises would need new prompt builders plus either new static content banks or a generation+validation pipeline modeled on the existing writing-eval pipeline; (b) there's no cross-skill "professional readiness" score today — Progress view aggregates general skill dimensions, not a developer-specific competency framework.

## 7. Technical Quality Audit

- **Component reusability**: shared components exist per domain (`src/components/ui`, `.../journey/RoadmapTimeline.vue` reused by both `JourneyView` and `LearningPathView`, `.../exercise/*` presumably shared across drill views — not individually re-verified beyond what the view audit touched).
- **TypeScript quality**: one types file per content/feature domain in `src/types/` (24+ files: `assessment, career, cefr, conversation, engineeringLab, evidence, exercise, grammar, immersive, integrated, journey, learnerProfile, learning, listening, objectives, performance, promptWorkshop, reading, realLife, report, sentenceEvaluation, skillGap, skillProfile, speaking, transfer, writing, vocabulary`), suggesting deliberate domain separation rather than a god-file.
- **Code duplication**: the clearest duplication is persistence-pattern duplication — 4+ services (`speech.ts`, `locale.ts`, `labExpressions.ts`, `missingVocabulary.ts`) each hand-roll their own try/catch localStorage get/set instead of using `versionedStorage`, repeating the same error-handling shape without the migration safety net.
- **Separation of concerns**: clean 3-tier split (stores = state, services = pure logic/IO, components/views = presentation) held consistently across the 28 stores and the views inspected.
- **Store architecture**: uniform and sound except for `immersiveProgress.ts`, the one store bypassing `versionedStorage` entirely — a known, isolated inconsistency, not a systemic problem.
- **Error handling**: AI service has deliberate, tested error handling (JSON repair retries, bounded fallback, no stack-trace leakage per `server.test.mjs`); frontend error logging observed is legitimate (`console.error` on enrichment/speech failures), not swallowed silently.
- **Test coverage**: strong on stores/services (120 files), zero on components/views/router beyond the two router-guard test files (`placementGuard.test.ts`, `titles.test.ts`, `modes.test.ts`). This is the single biggest testing gap — UI regressions (like the placement-trap bug, which was actually caught and fixed at the store/engine logic layer, not the UI) would not be caught by any existing automated test if the defect were purely in a `.vue` template or component wiring.
- **Performance / accessibility / responsive design**: not independently audited in this pass (would require opening Vue templates and running Lighthouse-style checks, out of scope for a read-only architecture sweep at this depth); `docs/DAILY_JOURNEY_PERFORMANCE_AUDIT.md` already exists in-repo and should be treated as the source of truth for performance if still current — not verified here.
- **Repo hygiene**: 18 stray compiled `*.vue.js` files are committed alongside their `.vue` sources (e.g. `src/views/SpeakingPracticeView.vue.js`, `src/App.vue.js`) — build artifacts accidentally checked into git, not imported by anything live, but repo clutter worth a cleanup pass. `ai-service/aaa.zip` is also an unexplained stray file sitting in that directory.
- **Legacy code still present**: the Ollama provider path (`providers.mjs`, `config.mjs` defaults) remains in the codebase though unreachable in production — safe to leave for local dev, but a candidate for removal if local-dev-without-cloud-access is no longer a workflow anyone uses.

## 8. Product Gap Analysis

| Proposed feature | Classification | Basis |
|---|---|---|
| Technical English Reading Lab | Can be extended | `ReadingView.vue` + `public/data/reading/` already exist; needs a technical-content manifest subset plus optionally new content, no architecture change. |
| Programming Assessment English | Requires new module (content) / extends existing engine | The assessment engine (`ai-service/assessment/engine.mjs` + banks) already supports multiple skills and item-bank-driven scoring; adding a programming-English skill means new item banks, not a new scoring architecture. |
| Technical Vocabulary | Can be extended | Vocabulary pipeline (manifest → batch JSON → `Word` type → SRS) is content-agnostic; a technical-vocabulary course is new `public/data/*` content plus a manifest entry. |
| Developer Communication | Already implemented (partial) / can be extended | `Engineering Lab` + `Prompt Workshop` already cover developer-specific scenarios and AI-graded answers; extending coverage is additive content + prompts, not new plumbing. |
| Technical Writing | Can be extended | `WritingView.vue` + `ai-service/prompts.mjs`'s `buildWritingEvaluationPrompt` pipeline already exists; a technical-writing genre is a new prompt variant/content set reusing `runGeneration()`. |
| Speaking Practice (technical contexts) | Can be extended | `SpeakingPracticeView.vue`/`GuidedSpeakingView.vue` + speech recognition/TTS pipeline are content-agnostic; new technical-topic content is additive. |
| Adaptive AI Tutor | Can be extended, with caveats | `ConversationView.vue`/`CoachView.vue` + the Journey planner's evidence-based weak-area logic already exist; "adaptive" beyond difficulty seeding (e.g. true per-turn curriculum branching) would need new planner logic, not new infrastructure. |
| Personalized Learning Path | Already implemented (partial) | `LearningPathView.vue` + `RoadmapTimeline.vue` + Journey planner's evidence-driven activity selection already constitute a personalized path; refinement is tuning, not a new system. |
| Professional English Progress Dashboard | Can be extended | `ProgressView.vue`'s aggregation pipeline (`computeIntelligence`, `buildSkillMeasurements`, etc.) already produces multi-dimension skill metrics; a "professional readiness" view is a new composition of existing computed data, not new architecture. |

No item in this list requires an architectural change. The closest to "new module" is Programming Assessment English, and even that reuses the existing adaptive-engine shape — it just needs its own item bank.

## 9. Missing Capabilities / Technical Debt (consolidated)

- No automated test coverage for the Vue UI layer (components/views/router beyond 3 router test files) — Section 6.
- Inconsistent persistence: one store (`immersiveProgress.ts`) and four services (`speech.ts`, `locale.ts`, `labExpressions.ts`, `missingVocabulary.ts`) bypass the shared versioned-storage/migration pattern — Section 4/7.
- No CI/CD pipeline at all; deploys are manual — Section 2.
- Legacy Ollama provider code path still present though dead in production — Section 5/7.
- Stray compiled `.vue.js` artifacts and an unexplained zip file committed to git — Section 7.
- Core drills are static/pre-authored content rather than AI-generated-on-demand; any goal requiring dynamically generated exercises needs a new generation+validation pipeline modeled on the existing writing-eval pattern — Section 6.
- No cross-skill "professional readiness" composite score exists yet for a developer-English dashboard — Section 6/8.

## 10. Recommended Implementation Roadmap (non-binding, for discussion)

This section is advisory, not a decision — flagging suggested sequencing only, since no implementation was authorized or performed in this task:

1. Add developer-English content to existing pipelines (vocabulary batches, reading sets, writing prompts) under the Engineering Lab content tree — lowest risk, no architecture touched.
2. Extend the assessment item banks with a programming-English skill category, reusing `engine.mjs`/`scoring.mjs` unchanged.
3. Add a technical-writing prompt variant to `ai-service/prompts.mjs` reusing `runGeneration()`.
4. Compose a "Professional Progress" view from existing `computeIntelligence`/`buildSkillMeasurements` outputs rather than building new aggregation logic.
5. Only after the above: consider closing the UI test-coverage gap for the views most changed by this work, and migrating `immersiveProgress.ts` onto `versionedStorage` for consistency.

---
All findings above were produced by direct inspection of source files, configs, and tests in this repository as of 2026-12-22, cross-checked against existing `docs/` where relevant (noting where docs matched or could not be verified). No source code was modified to produce this report.
