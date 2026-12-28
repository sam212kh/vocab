# Phase 23 — Stage 1: Placement Assessment Architecture Audit

**Stage type:** audit + plan only. No application behaviour was changed by this stage.
**Date:** 2026-12-05
**Verified baseline at audit time:** `npx vitest run` → 112 files / 1194 tests pass · `npm run test:assessment` → 19 pass · `npx vue-tsc -b` → clean.

Related existing documents: `docs/PHASE_23_ADAPTIVE_PLACEMENT.md` (earlier contract — partly stale, see §10), `docs/PHASE11_PLACEMENT_ASSESSMENT.md`, `docs/PLACEMENT_INTEGRATION_REPORT.md`, `docs/ADAPTIVE_LESSON_SELECTION.md`.

---

## 1. Existing placement assessment

### 1.1 Component map

| Concern | File | Responsibility |
|---|---|---|
| Route | `src/router/index.ts` (`/placement`, `meta.focusLayout`) | Mounts `PlacementView`; `/learning-path` mounts `LearningPathView` |
| View | `src/views/PlacementView.vue` | Whole learner-facing flow: intro, per-item rendering for 8 item types, submit/feedback, pause/resume, per-skill result cards. Drives skills sequentially from `PLACEMENT_SKILLS` |
| Transport | `src/services/assessmentClient.ts` | Typed fetch client for `/api/assessment/*`; 15 s timeout, maps failures to `AIClientError`; no retry |
| Server module | `ai-service/assessment/routes.mjs` | HTTP module mounted by `ai-service/server.mjs` at `/api/assessment/*`; owns bank loading, per-IP rate limit (60/min), start/next/answer/pause/resume/complete/result |
| Algorithms | `ai-service/assessment/engine.mjs` | Pure adaptive selection, evidence aggregation, ladder estimate. Single source of truth |
| Answer keys + sanitization | `ai-service/assessment/scoring.mjs` | `scoreAnswer` (canonical answers live only here), `sanitizeItem` (seeded shuffles, strips keys) |
| Session state | `ai-service/assessment/sessions.mjs` | One JSON file per session under `ai-service/.assessment-state/`, atomic tmp+rename, boot-time reload, global `recentExposure` over last 5 completed sessions |
| Item banks | `ai-service/assessment/banks/{vocabulary,grammar,reading,listening}.json` | Server-only item banks |
| Shared typings | `ai-service/assessment/engine.d.mts`, re-exported by `src/services/{assessmentItemSelector,cefrEstimator,assessmentScoring}.ts` | Frontend/vitest use the *same* engine code, not a port |
| Result wording | `src/services/placementSummary.ts` | `describeEstimate` → strengths/weaknesses strings; defines `PLACEMENT_SKILLS` and `NOT_YET_ASSESSED_SKILLS` |
| Overall policy | `src/services/adaptivePlacement.ts` | `computeOverallPlacement` — weakest-sufficiently-assessed-skill bound, never an average |
| Client history | `src/stores/assessments.ts` | Append-only session mirror (`english-upgrade-assessments`, v1, cap 50); stores no answer keys |
| Profile writes | `src/stores/skillProfile.ts` | `recordAssessed`, `recordAssessedOverall`, `recordVerified`, `setStrengthsAndWeaknesses`, `setLearningStart` |
| Domain types | `src/types/assessment.ts`, `src/types/skillProfile.ts`, `src/types/cefr.ts` | Item/answer/result/profile contracts |
| Entry points | `src/views/OnboardingView.vue` (final step), `src/views/ProfileView.vue`, `src/views/LearningPathView.vue` | Links into `/placement` |

### 1.2 Question generation and selection

There is no generation: banks are hand-authored, and `selectNextItem` picks from them. Rules (`engine.mjs`):

- Start at `selfReportedLevel`, documented fallback `DEFAULT_START_LEVEL = 'B1'`.
- Two consecutive correct at the current level → step up; two wrong → step down (`recordAnswer`).
- At the current level, prefer the **least-answered item type**; ties break by ascending item id → fully deterministic.
- Cross-session exposure is a *soft* constraint: if excluding recently seen items empties the pool, they become eligible again.
- Level fallback order is current level, then nearest neighbours, down before up at equal distance.
- Terminates at `DEFAULT_ITEM_BUDGET = 18` answered items or when no item remains anywhere on the ladder.

### 1.3 Item types

`multiple-choice`, `fill-blank`, `short-answer`, `translation`, `dictation`, `grammar-correction`, `sentence-ordering`, `matching`, `reading-comprehension`, `listening-comprehension` are all scored in `scoring.mjs` and rendered in `PlacementView.vue`. There is **no open-ended (AI-scored) item type** — `writing` and `speaking` are declared skills in `routes.mjs`/`SkillName` but have no bank and no evaluation path.

### 1.4 Scoring

Server-side only. Choice types compare to `correctIndex`; text types normalize (lowercase, punctuation stripped, digit separators preserved) and accept a 1-edit Levenshtein distance unless `type === 'grammar-correction'` or the item sets `exactMatch: true`; a digit-sequence guard prevents tolerance from bridging different numbers. `sentence-ordering` and `matching` map displayed indexes back through the server-held `presentation` map. Number-word equivalence ("ten" ≡ "10") is deliberately not implemented — banks must list variants.

### 1.5 Level assignment

`aggregateEvidence` builds a per-level row (`asked`, `correct`, `accuracy`, `itemTypes`, `sufficient`, `verdict`). A level is `sufficient` only at `asked ≥ 6` **and** `≥ 2` distinct item types. Verdicts: `untested`, `under-sampled`, `held` (≥ 0.7), `failed` (< 0.4), `borderline` otherwise.

`estimateLevel` takes the **highest held level**; confidence starts at 0.5 and is adjusted by item count (≥ 9), type coverage (≥ 3), and the verdict of the level above, then clamped to `[0.2, 0.8]`. No held level → `level: null`, `evidenceQuality: 'insufficient'` — insufficient evidence is a first-class outcome, never a guess. Every result carries the note "not a certified CEFR examination".

### 1.6 Completion criteria

Server-driven: `advance()` completes the session as soon as `selectNextItem` returns null. `PlacementView.finishCurrentSkill` therefore calls `/complete` only defensively and swallows the expected 409.

### 1.7 Results screen

`PlacementView` `phase === 'result'` renders one card per `PLACEMENT_SKILLS` entry (level or "Not enough evidence yet", a confidence phrase, strengths/weaknesses from `describeEstimate`), a "Not yet assessed" card for writing/speaking, and a roadmap next-step card from `src/services/roadmap.ts`. There is **no learning-start selection on this screen** — that lives on `/learning-path`.

### 1.8 Persistence and storage keys

- Server: `ai-service/.assessment-state/session-<uuid>.json` (56 files present at audit time; no expiry or GC).
- Browser: `english-upgrade-assessments` (v1, session mirror), `english-upgrade-skill-profile` (v1, `SkillProfile`), both through `src/persistence/versionedStorage.ts` (`{ __version, data }` envelope, pre-envelope data migrated with `storedVersion: null`).
- Full key inventory (29 keys) is in §8.3 — the two above are the only ones placement writes.

### 1.9 Assessment history and progress tracking

`assessments.ts` keeps `administered` summaries and final results, append-only, newest-first via `completedSessions`, `latestEstimate(skill)`, `resumableSession`. `skillProfile.skills[skill].history` keeps a parallel `AssessmentResult[]` written by `recordEstimate`. These are two histories of the same event with different shapes (see §8, P2-6).

### 1.10 CEFR definitions

Three independent declarations exist: `src/types/cefr.ts` (`CefrLevel`, `CEFR_LEVELS`), `ai-service/assessment/engine.mjs` (`CEFR_LADDER`), `src/services/adaptivePlacement.ts` (`LEVELS`), plus local copies in `src/views/LearningPathView.vue` (`CEFR_BANDS`), `src/services/placementSummary.ts` (`ORDER`), `src/services/writingCurriculum.ts` / `speakingCurriculum.ts` (`BAND_ORDER`, A1–B2 only). All agree on ordering; the duplication is a maintenance risk, not a defect.

### 1.11 AI Gateway integration

**None.** `routes.mjs` is explicitly provider-independent and `assessmentClient.ts` only borrows `AIClientError` from `aiClient.ts`. Placement today is 100% deterministic.

### 1.12 Error handling and offline behaviour

`assessmentClient` maps abort → `timeout`, network failure → `gateway-unreachable`, non-2xx → `bad-request` with the server message. `PlacementView` funnels every failure into `phase = 'error'` with one "Back to intro" action. Consequences: a mid-test network blip loses the in-memory item but **not** server state (the session stays answerable, and `resumableSession` can find it); there is no retry, no queued answer, and no offline mode. `/start` returns 503 with a clear message when a bank is empty.

### 1.13 Does it measure proficiency?

Partly, and honestly within its limits.

- **Genuinely measured:** receptive/semi-productive vocabulary and grammar control up to B2, by multi-type items with a real adaptive ladder, explicit sufficiency gates, a capped confidence and an honest `null`. This is a sound *placement* instrument for two skills.
- **Not measured:** productive writing, speaking/pronunciation, and — in practice — reading and listening (§2.2 / P0-1). No open-response, no AI-judged item, no latency or partial-credit modelling, no calibration. `difficulty` (1–5) is stored and never used except as documentation.

So: **deterministic multiple-choice-plus-text measurement of two skills, correctly labelled, extended with two skills that cannot currently return a level, and two skills with no path at all.**

---

## 2. Existing AI infrastructure

### 2.1 Map

| Concern | File | Notes |
|---|---|---|
| Gateway | `ai-service/server.mjs` (1076 lines) | 11 POST routes + `/api/ai/health`, `/providers`, `/models`; mounts the assessment module |
| Providers | `ai-service/providers.mjs` | `ollama` (local), `cloud` (OpenAI-compatible Tetra AI Gateway), plus a test provider under `NODE_ENV=test` |
| Config | `ai-service/config.mjs` | Env-only; refuses to boot if any `VITE_*` var holds a key/secret/token; per-feature routing |
| Model routing | `ai-service/models.mjs` | `FEATURES` = conversation, grammar, writing, exercise_generation, reading_analysis, vocabulary, **assessment**; `FEATURE_CAPABILITY` maps assessment → `decision`; catalog fetched from `GET /v1/models` and cached (`AI_MODEL_CATALOG_TTL_MS`, default 5 min); unknown price ⇒ treated as paid so a free→paid fallback is blocked unless `AI_ALLOW_PAID_FALLBACK=1` |
| Decisions API | `ai-service/decisions.mjs` + `handleDecision` | APInex/JEV structured classification (`state` + typed `questions` → typed answers). Separate base URL and credential; no silent fallback to a chat model |
| Prompts | `ai-service/prompts.mjs` (745 lines) | Versioned builders (e.g. `WRITING_EVALUATOR_PROMPT_VERSION`) + `buildRepairPrompt` |
| Validation | `ai-service/validation.mjs` (1385 lines) | Request *and* response validators per feature; `extractJson`; writing evaluation additionally verifies each quoted sentence actually occurs in the learner's text |
| Browser boundary | `src/services/aiClient.ts` | The only module that talks to `/api/ai/*`; typed errors via `AIClientError`, messages in `src/services/aiErrorMessages.ts` |
| Feature clients | `writingEvaluation.ts`, `sentenceEvaluation.ts`, `labAnswerEvaluation.ts`, `conversationService.ts`, `promptWorkshopService.ts`, `grammarErrorAnalysis.ts` | Each validates/maps before use |

### 2.2 Shared generation pipeline (`runGeneration`)

Provider resolve → catalog check (cloud) → per-feature routing with a hard capability gate → model allowlist → generate → **model-level fallback inside the same provider** (capability-matched, paid-fallback-blocked) → **explicit cross-provider fallback only when `body.allowFallback === true` and `AI_FALLBACK_PROVIDER` is set**, surfaced as `fallbackUsed: true` → bounded JSON repair (`AI_MAX_REPAIR_ATTEMPTS`, default 1) → schema validation; unvalidatable output returns 502 `invalid-model-output` and the learner's text is never lost.

Limits: body 64 KiB, learner submission 8000 chars, model output 60 000 chars, request timeout 90 s (per-feature overridable), AI rate limit 10/min per IP, assessment rate limit 60/min per IP. Logging is metadata-only — no submissions, no credentials.

### 2.3 How AI can be integrated safely

| Target | Recommended path | Constraint |
|---|---|---|
| Writing assessment | New `POST /api/ai/assess-writing` in `server.mjs` using `runGeneration({ feature: 'writing' })` with a *new* rubric validator in `validation.mjs` | Reuse the existing sentence-grounding check; clamp every score server-side; emit per-dimension evidence, never a bare level |
| Speaking assessment | Same shape, feature `conversation`, input = browser transcript | A transcript is not pronunciation evidence. Result must be `not_assessed` when `isSpeechRecognitionSupported()` is false, and must be labelled transcript-derived when it is true |
| Open-ended vocabulary items | Extend `scoring.mjs` with an `open-response` type whose verdict is fetched by `routes.mjs` from the gateway, with a deterministic fallback to `acceptedAnswers` matching | Keep the bank answer key authoritative; AI may only *add* credit, never remove it, and a provider failure must degrade to deterministic scoring |
| Grammar error analysis | Already exists (`src/services/grammarErrorAnalysis.ts` + `feature: 'grammar'`); route placement's grammar-correction misses through it for *feedback only* | Must not alter the objective correct/incorrect verdict |
| Personalized feedback | Prose generation from the already-computed deterministic result | Never let prose carry a level or a score that the deterministic layer did not produce |

The `assessment` feature is already declared as `capability: 'decision'`, so classification-style placement work (error category, level band, item difficulty) has a wired, validated, non-chat home in `handleDecision`. **No new gateway is needed.**

---

## 3. Learning evidence architecture

| Concern | File |
|---|---|
| Ledger store | `src/stores/learningEvidence.ts` (`english-upgrade-learning-evidence`, v1, cap 3000 items, 6 h view-dedupe) |
| Derivation | `src/services/evidenceEngine.ts` (`summarizeItem`, `EVIDENCE_RULES`, Wilson bounds) |
| Key normalization / bridge | `src/services/evidenceBridge.ts`, `src/services/evidenceMigration.ts` |
| Types | `src/types/evidence.ts` |
| Gap analysis | `src/services/skillGap.ts`, `src/types/skillGap.ts` |
| Skill profile | `src/stores/skillProfile.ts`, `src/types/skillProfile.ts` |
| SRS | `src/stores/wordProgress.ts`, `src/services/spacedRepetition.ts`, `src/services/retention.ts` |
| Analytics events | `src/stores/performance.ts` |
| Journey evidence | `src/services/journeyEvidence.ts`, `src/stores/journey.ts` |

**Design (sound, and the right foundation):** the ledger stores *facts* (`EvidenceEntry`: time, `mode` ∈ view/recognition/recall/production/application, `ok`, `independent`, `verified`, `ctx`, `skill`, `q`) and never a verdict. Verdicts are derived on read: a five-rung ladder (`exposed → recognized → recalled → produced → applied`, plus a derived `retained`), with assisted and unverified successes counted but *excluded* from stage advancement and confidence, contradiction detection that lowers the ladder, and a Wilson lower bound for confidence. `analyzeSkillGaps` turns the same facts into 10 dimensions with `insufficient` as an explicit classification (≥ 8 independent observations over ≥ 2 days before any claim).

**Does it support six independent skill levels?**

The *evidence* does: `EvidenceEntry.skill` is a `SkillName`, and the 10 gap dimensions cover all six skills (`vocabRecognition`, `vocabRecall`, `sentenceConstruction`, `grammarAccuracy`, `listening`, `reading`, `writing`, `speakingFluency`, `naturalExpression`, `contextualUsage`).

The *level model* does not. Concretely:

1. **No evidence → CEFR mapping exists.** `skillGap` yields accuracy percentages and classifications; nothing converts them into a `CefrLevel`. There is no "current skill level" service.
2. **`recordObserved` is dead code.** `grep` across `src/` finds zero callers outside `skillProfile.test.ts`, so `SkillState.current` is only ever written by (a) learner self-report in `SkillsView.vue`, (b) `recordVerified` from `PlacementView.vue`.
3. **`current` therefore holds the assessed level, not the evidence-derived level** — the exact collapse Phase 23 must undo. Worse, a self-report in `SkillsView` can overwrite a verified placement estimate in the same field.
4. **`contexts.{everyday,professional}` is a second, orthogonal axis** already in the model; the six-skill work must not conflict with it.
5. **Provenance is per-entry but not per-skill-level.** `AssessedSkillEstimate` carries `assessmentId`, `evidenceQuality` and `status`; `ProficiencyEstimate` carries only `source` + `confidence` — no item count, no observation window, no "why".
6. **SRS is deliberately separate** (`wordProgress`) and must stay so; evidence reads it, never the reverse.

No duplicate evidence system is needed. What is missing is a **read-only projection** `evidence + gaps → per-skill CefrLevel | null + confidence + reason`.

---

## 4. Curriculum and content

### 4.1 Inventory (measured, not estimated)

| Skill | Source | Count | CEFR metadata |
|---|---|---|---|
| Vocabulary | `public/data/manifest.json` → `public/data/batch-*.json`, loader `src/services/vocabulary.ts` | 7 courses, **372 lessons** | **0 lessons carry `cefrLevel`.** Course-level only: `oxford-elementary` A1-A2, `oxford-intermediate` B1, `oxford-upper-advanced` B2-C1; `upgrade`, `hard`, `hard-v2`, `504` have **none** |
| Grammar | `public/data/grammar/manifest.json` (+17 topic files) | 17 topics | All tagged: A1 ×4, A2 ×6, B1 ×5, B2 ×2. **No C1/C2** |
| Reading | `public/data/reading/manifest.json` | 5 passages | All tagged: A1 1, A2 1, B1 2, B2 1. **No C1/C2** |
| Listening | `public/data/listening/manifest.json` | 9 activities | All tagged: A1 2, A2 3, B1 2, B2 2. **No C1/C2** |
| Speaking | `public/data/speaking/manifest.json` | 11 topics | All tagged, but 2 are **ranges** (`A2-B1`, `B1-B2`). **No C1/C2** |
| Writing | `public/data/writing/manifest.json` | 11 prompts | All tagged, 4 are **ranges**. **No C1/C2** |
| Other | `real-life/` (scenarios), `career/`, `conversation/scenarios.json`, `transfer/patterns.json`, `immersive/`, `engineering-lab/` | — | Domain/skill tags, no uniform CEFR |
| Assessment banks | `ai-service/assessment/banks/` | vocabulary 48, grammar 48, reading 6, listening 6 | vocab/grammar: A1–B2 ×12 each, 4 item types. reading/listening: **1 item per level × 1 type**, A1–C2 |

Prerequisites: only `grammarCurriculum.ts` synthesises them, and only as a linear chain (`prerequisiteIds = [previous topic]`) from a hardcoded `preferred` id order. No content file declares prerequisites. Lesson progression is positional (`findNextLesson` in `guidedLearning.ts`, `CourseView`'s unlock logic). Completion tracking lives in `wordProgress`, `grammarProgress`, `journey`, `realLifeProgress`, `immersiveProgress`, `engineeringLab` — per-domain, not in one place.

Validation: `scripts/validate-content.mjs`, `src/services/contentValidation.ts` (42 KB), `src/services/labContentValidation.ts`, `tests/contentIntegrity.test.ts`, `tests/manifestIntegrity.test.ts`, plus `npm run report:*` scripts. CEFR completeness is **not** one of the validated invariants.

### 4.2 Can the content support six independent paths?

| Skill | Verdict |
|---|---|
| Vocabulary | **No, not by level.** 372 lessons, zero lesson-level CEFR tags. `LearningPathView` currently coerces every untagged lesson to `A1` (§5.2), so a "level-appropriate" vocabulary path is fiction today |
| Grammar | **Yes**, A1–B2, with a synthesised linear prerequisite chain |
| Reading | Thin but honest: 5 passages ≈ 1 per level |
| Listening | Thin but honest: 9 activities |
| Speaking | Partially: 11 topics, ranges need resolving to a single rung |
| Writing | Partially: 11 prompts, ranges need resolving |
| Any skill above B2 | **No.** No C1/C2 content exists anywhere in the app |

### 4.3 Content lacking CEFR / difficulty metadata

1. All 372 vocabulary lessons (no `cefrLevel`).
2. 4 of 7 vocabulary courses (`upgrade`, `hard`, `hard-v2`, `504`) — no course-level tag either.
3. Speaking/writing range tags (`A2-B1`, `B1-B2`) — not a single rung, so adaptive selection cannot use them directly.
4. `real-life`, `career`, `conversation`, `transfer`, `immersive`, `engineering-lab` content — domain-tagged, not CEFR-tagged.
5. Reading/listening assessment bank items — valid `cefrLevel`, but only one item and one type per level, below the engine's own sufficiency bar.

---

## 5. Learning path and recommendation systems

### 5.1 Map

| System | File(s) | Signal it uses |
|---|---|---|
| Guided vocabulary lesson flow | `src/services/guidedLearning.ts` | Evidence ladder + `wordProgress`. **Level-blind** (correctly — it is within-lesson) |
| Grammar order | `src/services/grammarCurriculum.ts` | Hardcoded `preferred` topic order + `profile.skills.grammar.current?.level` as a ceiling filter |
| Reading / writing / speaking order | `readingCurriculum.ts`, `writingCurriculum.ts`, `speakingCurriculum.ts` | Authored `cefrLevel` + `difficulty` only; **no learner signal at all** |
| Daily Journey | `src/services/journeyPlanner.ts` (+ `journeyContent.ts`, `journeyEvidence.ts`, `learningIntelligence.ts`, `src/views/JourneyView.vue`) | `PlannerInput`: due SRS words, new words, due grammar, themes, mistakes, `weakSkills`, `stageCounts`, evidence. **`PlannerInput` contains no CEFR field** |
| Dashboard recommendations | `src/services/learningRecommendation.ts` | Goals, due work, mistakes, observed skill summaries. Level-blind |
| Initial lesson | `src/services/lessonSelection.ts` | Bookmark → **verified vocabulary level** → self-reported level → "choose a course". The only module that genuinely routes by assessed level, via `LEVEL_BAND_COURSE` (A1/A2→elementary, B1/B2→intermediate, C1/C2→upper-advanced) |
| Personalized six-track path | `src/services/personalizedPath.ts` + `src/views/LearningPathView.vue` | `learningStart` + `assessed` + `current` + weaknesses + prerequisites. Pure and already six-track-shaped |
| Practice / Listen & Repeat / Hard Words / SRS | `PracticeView`, `ListenRepeatView`, `HardWordsView`, `wordProgress`, `spacedRepetition`, `hardWordsSession` | Scheduling + evidence only. Level-blind by design |
| Coach context | `src/services/learnerContext.ts` | Collapses six skills into one `level` (`skills.vocabulary.current ?? skills.speaking.current`) |

### 5.2 Findings

- **Uses learner proficiency:** `lessonSelection.ts`, `grammarCurriculum.nextGrammarLesson`, `personalizedPath.ts`, `learnerContext.ts`.
- **Fixed curriculum ordering:** vocabulary lesson order (`journeyContent.ts`: "first lessons in manifest order with unstudied words"), grammar `preferred` list, reading/writing/speaking curricula, the thematic roadmap (`roadmap.ts`).
- **Skill-specific personalization is possible** — `personalizedPath.ts` already accepts six independent `PathSkillInput`s — but is **not realised**: `LearningPathView` only builds candidates for vocabulary and grammar, so reading/listening/speaking/writing tracks always render "No mapped content yet".
- **Mastered content cannot be skipped:** `LearningPathView` passes `completedIds: []` and `masteredIds: []` literally. Every completed lesson still appears as `next`. (`guidedLearning.masteredElsewhere` does skip *within* a lesson, which is a good model to copy.)
- **Weak skills can already receive extra practice independently** via `skillGap` → `journeyPlanner` R4 and `learningRecommendation` — but driven by accuracy dimensions, not by level.
- **Level coercion bug:** `LearningPathView` computes `level: (lesson.cefrLevel?.split('-')[0]) ?? 'A1'` and no lesson has `cefrLevel`, so all 372 vocabulary lessons collapse to A1. Combined with `floor = rank(learningStart)`, a learner who starts at B1 sees an **empty** vocabulary track.
- **`nextGrammarLesson` compares CEFR strings lexicographically** (`topic.cefrLevel <= level`). Correct by accident for single rungs; meaningless for a range tag.

### 5.3 Exact integration points for Phase 23

| # | Point | Change |
|---|---|---|
| I1 | `src/services/personalizedPath.ts` | Keep as the single path engine; add `currentLevel` sourced from evidence, real `completedIds`/`masteredIds`, due-review and weakness boosts |
| I2 | New `src/services/pathCandidates.ts` | Build candidates for **all six** skills from the real manifests (grammar, reading, listening, speaking, writing + vocabulary once tagged). Removes manifest-walking from the view |
| I3 | New `src/services/currentSkillLevel.ts` | Pure `evidence + gaps + SRS → Record<SkillName, { level, confidence, reason, status }>`. The missing projection from §3 |
| I4 | `src/types/journey.ts` `PlannerInput` + `src/views/JourneyView.vue` | Add optional `skillTargets?: Partial<Record<SkillName, CefrLevel>>`; filter candidate sources at the caller, leave `planJourney`'s rules untouched |
| I5 | `src/services/lessonSelection.ts` | Read `learningStart` first, then assessed, then self-report; stop reading `current` as a proxy for the assessed level |
| I6 | `src/services/grammarCurriculum.ts` | Take an explicit target level instead of reaching into `profile.skills.grammar.current` |
| I7 | `src/services/learnerContext.ts` | Send six per-skill levels instead of one collapsed level |
| I8 | `src/stores/skillProfile.ts` | Add an `observed` field (or route `recordObserved` into it) so `current` stops meaning "assessed" |
| I9 | `ai-service/assessment/banks/` + `routes.mjs` | Add writing/speaking task descriptors and real reading/listening banks |

---

## 6. The three-level architecture

### 6.1 Where each concept stands today

| Concept | Intended meaning | Today |
|---|---|---|
| **Assessed level** | Latest placement result | ✅ `SkillState.assessed: AssessedSkillEstimate` (level, confidence, status, evidenceQuality, recordedAt, assessmentId, notes) + `SkillProfile.assessedOverall`. Written only by `PlacementView` via `recordAssessed` / `recordAssessedOverall`. Never overwritten by learning progress |
| **Learning start level** | The learner's chosen entry point | ⚠️ `SkillProfile.learningStart: { level, mode: 'recommended' \| 'beginner' \| 'manual', chosenAt }` exists and persists; the only writer is `LearningPathView.chooseStart`. It is **global, not per-skill**, and `personalizedPath` is its only reader |
| **Current skill level** | Evolving, evidence-derived proficiency per skill | ❌ Does not exist. `SkillState.current` is written by placement (`recordVerified`) and by self-report (`SkillsView`), so it is a mixture of assessed and self-reported, and the one field two different sources race for |

### 6.2 Recommended representation

Extend `SkillState` — do not add a store:

```ts
interface SkillState {
  skill: SkillName
  assessed: AssessedSkillEstimate | null        // placement snapshot, immutable per attempt
  observed: ObservedSkillEstimate | null        // NEW: evidence-derived current level
  selfReported: ProficiencyEstimate | null      // NEW: the learner's own guess, kept apart
  current: ProficiencyEstimate | null           // DEPRECATED compatibility read (see below)
  contexts: Record<LearningContext, ProficiencyEstimate | null>
  history: AssessmentResult[]
  strengths: string[]
  weaknesses: string[]
}

interface ObservedSkillEstimate {
  level: CefrLevel | null
  confidence: number            // capped, same convention as the engine
  status: 'not_assessed' | 'provisional' | 'assessed'
  observations: number
  distinctDays: number
  windowDays: number
  derivedAt: number
  /** Which dimensions/items produced it — provenance, not prose. */
  basis: { dimension: string; estimate: number; observations: number }[]
}

interface SkillProfile {
  skills: Record<SkillName, SkillState>
  learningStart: LearningStartSelection | null                      // global default
  learningStartBySkill: Partial<Record<SkillName, LearningStartSelection>>  // NEW, optional override
  assessedOverall: AssessedSkillEstimate | null
  createdAt: number
  updatedAt: number
}
```

Update rules, each with exactly one writer:

- `assessed` ← placement/skill-check completion only. Append the attempt to `history`; never mutate a prior snapshot.
- `observed` ← a scheduled projection (`currentSkillLevel.ts`) over the evidence ledger + gap report. Pure function of evidence; recomputable, so a corrupted value is never load-bearing.
- `selfReported` ← `SkillsView` / onboarding only. Can never raise a path ceiling above what `assessed`/`observed` supports.
- `learningStart` ← learner choice only. **Writing it must touch nothing else** — add a store test asserting that `setLearningStart` leaves `assessed`, `observed`, `history`, `wordProgress`, `grammarProgress` and the evidence ledger byte-identical.
- `current` is kept for one release as a derived read (`observed ?? assessed ?? selfReported`) so `lessonSelection`, `grammarCurriculum`, `learnerContext` and `LearningPathView` keep compiling; each is then migrated to an explicit field and `current` is removed with a `STORAGE_VERSION` bump.

Persistence: same key `english-upgrade-skill-profile`, `STORAGE_VERSION 1 → 2`. The migration must (a) move a `current` with `source === 'verified'` into `assessed` if `assessed` is null, (b) move a `current` with `source === 'self-reported'` into `selfReported`, (c) leave `observed` null — absence of evidence is not evidence of A1.

**The B2-assessed-starting-at-A1 requirement** then holds by construction: `assessed.level = 'B2'` is untouched, `learningStart = { level: 'A1', mode: 'beginner' }` sets the path floor, and `personalizedPath` must be changed so the ceiling comes from `learningStart` + a bounded look-ahead rather than `Math.max(start, assessed, current)` — today's `targetFor` would re-expand the window to B2 and defeat the choice.

---

## 7. Adaptive assessment methodology

Build on `engine.mjs`; do not fork it.

1. **Initial difficulty.** Keep `selfReportedLevel`, fallback B1. For a *retake*, seed from the previous `assessed.level` for that skill, one rung down (an entry level, not a verdict), and record the seed in the result.
2. **Progression.** Keep the two-in-a-row step rule for objective items. For open-ended items (writing/speaking), step on the rubric band, not on a single score, and never step up on one task.
3. **Minimum evidence.** Objective: keep `MIN_ITEMS_PER_LEVEL = 6` / `MIN_TYPES_PER_LEVEL = 2`. Productive skills: at least **2 independent tasks of 2 kinds** per claimed level — one task can never establish a level. Reading/listening banks must reach the same bar (hence P0-1).
4. **Question selection.** Keep least-answered-type-first with id tie-breaks and soft exposure avoidance. Add a per-level cap so one type cannot dominate a level, and keep `difficulty` as a documented within-level tie-break so the field stops being decorative.
5. **Confidence.** Keep the documented heuristic clamped to `[0.2, 0.8]`, reported separately from the level. For open-ended items, multiply in an AI-agreement factor only when ≥ 2 rubric dimensions agree; a single AI score must not raise confidence.
6. **Stopping criteria.** Stop at the item budget; or when a level is `held` and the level above is `failed` (a real ceiling); or when the bank is exhausted. Add a floor rule: never stop before one level has `sufficient` evidence unless the bank cannot supply it — in which case return `null`, not a guess.
7. **Skill-specific scoring.** Six independent estimates, each with its own evidence table. Overall level stays `computeOverallPlacement` (weakest sufficiently assessed skill, provisional while any skill is missing) — never an average.
8. **Inconsistent answers.** `borderline` (0.4–0.7) already models this: it lowers confidence and adds an explicit note. Add a "non-monotonic profile" note when a lower level fails while a higher one holds, and refuse to award the higher level in that case.
9. **Insufficient evidence.** `level: null` + `evidenceQuality: 'insufficient'` must stay a first-class, learner-visible outcome with a clear reason ("reading has only 1 question per level").
10. **Provisional results.** `AssessmentStatus = 'provisional'` already exists and is already derived from `evidenceQuality` in `PlacementView`. Move that derivation into a pure, tested service rather than leaving it inline in a view.
11. **CEFR boundaries.** Hold ≥ 0.7, fail < 0.4. **C1/C2 must require positive evidence at the ceiling** — with no C1/C2 bank items for vocabulary/grammar and no C1/C2 content anywhere, C1/C2 must be reported as *unreachable with the current content*, not merely untested.
12. **Objective + AI together.** Objective scoring remains the spine and the only thing that can establish a level. AI evaluation (a) scores productive tasks against a rubric whose numeric bounds are clamped server-side, (b) supplies feedback prose, (c) may *add* credit on open vocabulary items but never remove it. A provider failure degrades to `not_assessed` for that task and never invalidates objective evidence already collected.

**Honesty constraint (non-negotiable, already honoured by the code):** every result keeps the note "internal estimate from a self-administered assessment — not a certified CEFR examination". Nothing in Phase 23 may present it as accreditation.

---

## 8. Risks

### P0 — critical architectural blockers

| id | Finding | Evidence |
|---|---|---|
| **P0-1** | **Reading and listening placement can never return a level.** Banks hold 1 item per level and 1 item type; the engine requires ≥ 6 items and ≥ 2 types per level. Simulated with *all answers correct*: `listening administered=6 level=null quality=insufficient`, `reading administered=6 level=null quality=insufficient`. Meanwhile `PlacementView` tells the learner the test "covers vocabulary, grammar, reading and listening today" | `banks/reading.json`, `banks/listening.json`, `engine.mjs` `MIN_ITEMS_PER_LEVEL`, `PlacementView.vue` intro copy |
| **P0-2** | **No evidence-derived current skill level exists.** `recordObserved` has zero callers; `SkillState.current` is written by placement and by self-report. The three-level model cannot be built until `current` is split | `skillProfile.ts`, `SkillsView.vue`, `PlacementView.vue:278` |
| **P0-3** | **Vocabulary path generation is level-blind and silently wrong.** 0 of 372 lessons carry `cefrLevel`; `LearningPathView` defaults them to A1, so any `learningStart` above A1 yields an empty vocabulary track | `public/data/manifest.json`, `LearningPathView.vue` candidate builder |
| **P0-4** | **`learningStart` cannot actually lower the path.** `personalizedPath.targetFor` takes `max(start, assessed, current)` as the ceiling, so a B2-assessed learner choosing A1 keeps a B2 ceiling — the headline Phase 23 requirement fails | `personalizedPath.ts:59-60` |
| **P0-5** | **Writing and speaking have no assessment path at all** — declared skills in `routes.mjs` and `SkillName`, no bank, no item type, no AI route; `/start` returns 503 | `routes.mjs` `SKILLS`, `banks/` |

### P1 — required before implementation

- **P1-1** C1/C2 is unreachable: no C1/C2 items in the vocabulary/grammar banks and no C1/C2 content anywhere. Max assessable level is **B2** (simulated: vocab/grammar all-correct → B2, confidence 0.6). The UI offers A1–C2 in the learning-start selector.
- **P1-2** `completedIds: []` / `masteredIds: []` are hardcoded in `LearningPathView`, so mastered content is never skipped.
- **P1-3** Four of six path tracks are permanently empty because candidates are built only for vocabulary and grammar.
- **P1-4** Self-report can overwrite a verified placement estimate in `SkillState.current` (same field, two writers, no precedence rule).
- **P1-5** Speaking/writing content carries range tags (`A2-B1`, `B1-B2`); adaptive selection needs a single rung.
- **P1-6** `PlacementView.vue` (20 KB) and the `LearningPathView` learning-start section are **entirely unlocalized** — no `useLocale`, and the strings are absent from `locale.ts`, so the DOM bridge cannot translate them either. Verified absent: "Start placement test", "Learning start", "Choose where your path begins", "Not enough evidence yet", "Resume test".
- **P1-7** `ProfileView.vue:230` still says placement covers "the two skills", contradicting `PLACEMENT_SKILLS` (four). Copy and configuration have diverged.
- **P1-8** No AI-rubric response schema exists yet in `validation.mjs`; writing/speaking assessment must not ship before one, with server-side score clamping.
- **P1-9** `PlacementView` has a single terminal error state and `assessmentClient` has no retry; a transient failure mid-test ends the run even though the server session is still answerable.

### P2 — improvements

- **P2-1** `ai-service/.assessment-state/` has no expiry or GC (56 session files at audit time); sessions accumulate indefinitely.
- **P2-2** A session id is an unauthenticated capability: anyone holding the UUID can answer that session. Acceptable for the documented single-user deployment; a blocker for multi-user.
- **P2-3** `recentExposure` is global, not per-learner (documented in `sessions.mjs`) — same constraint.
- **P2-4** CEFR ladders are declared in six places (§1.10); consolidate on `src/types/cefr.ts` + `engine.mjs`.
- **P2-5** `item.difficulty` is validated and stored but never used in selection.
- **P2-6** Two parallel assessment histories (`assessments.ts` sessions vs `skillProfile.skills[*].history`); define one as authoritative for display.
- **P2-7** `STORAGE_VERSION` for `skill-profile` stayed at 1 while `assessed` / `learningStart` / `assessedOverall` were added. The migrator is defensive so no data is lost, but the version no longer identifies the shape — bump it as part of §6.
- **P2-8** `learnerContext.ts` collapses six skills into one level for the Coach.
- **P2-9** `AnswerFeedback.vue` uses `role="status"` (good) but the placement choice buttons are `aria-pressed` buttons rather than a radiogroup, and `matching` uses a bare `<select>` per row with no group label.
- **P2-10** Persian mode sets `documentElement.dir = 'rtl'` globally; `PlacementView` sets `dir="ltr"` on reading/fill-blank/correction text but **not** on `multiple-choice` prompts and option buttons, so English options render in an RTL context.
- **P2-11** `nextGrammarLesson` compares CEFR levels as strings; breaks on range tags.
- **P2-12** `estimateLevel` recomputes evidence on every call and `LearningPathView.personalizedPath` rebuilds 372+ candidates inside a `computed` on every profile change — fine today, worth memoizing before six tracks multiply it.

### P3 — optional later

- **P3-1** Partial credit and response-latency signals (both already captured as `timeSpentMs`).
- **P3-2** Item-level analytics to retire miscalibrated bank items.
- **P3-3** Per-skill learning-start overrides (`learningStartBySkill`) in the UI, not just the model.
- **P3-4** Export/import of assessment history.
- **P3-5** Pronunciation evidence beyond transcript text.

### 8.1 Data migration risks

The `skillProfile` v1 → v2 split is the only risky migration. `sanitizeSkillState` drops any `SkillState` it cannot parse and falls back to the default for that skill, so a careless shape change **silently erases a learner's assessed history**. Mitigations: keep every existing field readable, add fields only, write the migration tests before the migration, and test (a) pre-`contexts` profiles, (b) profiles with `current.source === 'verified'`, (c) profiles with `assessed` already present, (d) corrupt/partial envelopes.

### 8.2 Compatibility and duplicate-store risks

Adding a second "level" store, a second assessment engine in the browser, or a second evidence ledger would all create silent divergence. The audit's architectural answer is: one engine (`engine.mjs`), one ledger (`learningEvidence`), one profile (`skillProfile`), one path engine (`personalizedPath`), one gateway (`server.mjs`). New behaviour arrives as **pure projections** over those.

### 8.3 Stores and keys that Phase 23 must not disturb

`english-upgrade-word-progress`, `-learning-evidence`, `-performance-events`, `-journey`, `-grammar-progress`, `-hard-words`, `-mistakes`, `-learning-position`, `-real-life-progress`, `-immersive-progress`, `-engineering-lab`, `-conversations`, `-writing-history`, `-saved-answers`, `-saved-expressions`, `-memory-lab-history`, `-interview-history`, `-gamification`, `-session-settings`, `-ai-settings`, `-learner-profile`, `-missing-vocabulary`, `-locale`, `-tts-*`. Phase 23 writes only `-skill-profile` and `-assessments`.

### 8.4 Tests at risk

Green baseline: 112 vitest files / 1194 tests, 19 node assessment tests, clean `vue-tsc`. Most exposed:
`src/stores/skillProfile.test.ts`, `src/stores/assessments.test.ts`, `src/services/personalizedPath.test.ts`, `src/services/adaptivePlacement.test.ts`, `src/services/placementSummary.test.ts`, `src/services/assessmentEngine.test.ts`, `src/services/lessonSelection.test.ts`, `src/services/grammarCurriculum.test.ts`, `src/services/skillGap.test.ts`, `src/services/journeyPlanner*.test.ts`, `src/services/learningRecommendation.test.ts`, `src/services/locale.test.ts`, `tests/manifestIntegrity.test.ts`, `tests/contentIntegrity.test.ts`, `ai-service/assessment/{assessment,banks}.test.mjs`, `ai-service/server.test.mjs`, `tests/gatewaySecrets.test.ts`.

Note `banks.test.mjs` hardcodes `PILOT_SKILLS = ['grammar', 'vocabulary']` with `MIN_ITEMS_PER_LEVEL = 12`, `MIN_TYPES_PER_LEVEL = 3` — reading and listening are **not** covered by it. Extending that constant list is the cheapest way to make P0-1 a failing test before fixing it.

---

## 9. Staged implementation plan

Every stage ends green on: targeted tests → `npx vitest run` → `npm run test:assessment` → `npm run test:ai` → `npx vue-tsc -b` → `npm run check:content` → `npm run build`.

### Stage 1 — Architecture audit *(this document)*
Deliverable: this file. No behaviour change. Also lands the failing-test additions that pin the P0s: extend `banks.test.mjs` to cover reading/listening, and add a `manifestIntegrity` assertion that every vocabulary lesson has a `cefrLevel` (expected to fail until Stage 2).

### Stage 2 — Domain model, migrations and content metadata
- Split `SkillState.current` into `assessed` / `observed` / `selfReported` per §6.2; bump `skill-profile` to v2 with migration tests for all four legacy shapes.
- Add `learningStartBySkill` to the model (UI optional until Stage 6).
- Add `src/services/currentSkillLevel.ts` (pure evidence → per-skill level projection) and wire `recordObserved` to it.
- Tag vocabulary lessons with `cefrLevel` in `public/data/manifest.json`, resolve speaking/writing range tags to a single rung with a documented `cefrRange` kept alongside, and add CEFR completeness to `scripts/validate-content.mjs`.
- Fix P0-4: `personalizedPath` ceiling derives from `learningStart` + bounded look-ahead, not `max(...)`.

### Stage 3 — Adaptive assessment engine for six skills
- Author real reading and listening banks (≥ 12 items, ≥ 3 types per level, A1–B2) and raise them to the `banks.test.mjs` bar.
- Add C1/C2 vocabulary/grammar items, or make C1/C2 explicitly "not assessable with current content" in both the engine notes and the UI.
- Add writing/speaking task descriptors to the bank format plus the matching `AssessmentItem`/`SanitizedAssessmentItem` variants.
- Extend `estimateLevel` with the non-monotonic-profile rule, the productive-skill minimum (2 tasks × 2 kinds), retake seeding, and `difficulty` as a within-level tie-break.
- Add the per-level type cap to `selectNextItem`.

### Stage 4 — Structured AI evaluation
- Add `validateWritingAssessmentResponse` / `validateSpeakingAssessmentResponse` to `ai-service/validation.mjs`: required skill, rubric dimensions, per-dimension score, confidence, evidence quotes, weaknesses, next steps; clamp and reject out-of-range scores.
- Add `POST /api/ai/assess-writing` and `POST /api/ai/assess-speaking` through the existing `runGeneration` pipeline (features `writing` / `conversation`); add versioned prompt builders in `prompts.mjs`.
- Wire open-response items in `scoring.mjs` so AI may only add credit, with deterministic fallback on provider failure.
- Provider failure, timeout and `invalid-model-output` must each yield `not_assessed` for that task and leave objective evidence intact. Add server tests for all three using the existing test provider (`AI_TEST_FAILURE`).

### Stage 5 — Results and learning-start selection
- Move the inline `status` derivation out of `PlacementView` into a pure, tested results service (overall policy, per-skill levels, confidence, strengths, weaknesses, insufficient-evidence reasons).
- Add Recommended / Beginner (A1) / manual A1–C2 selection to the results screen itself, with a visible statement that the choice does not change assessment history.
- Add the store test that `setLearningStart` leaves assessed snapshots, observed estimates, completed lessons, grammar progress and SRS state byte-identical.

### Stage 6 — Personalized path engine
- Add `src/services/pathCandidates.ts` covering all six skills from the real manifests.
- Feed real `completedIds` / `masteredIds` from `wordProgress`, `grammarProgress`, `journey`, `realLifeProgress` and the evidence ledger (reuse `guidedLearning.masteredElsewhere`'s bar).
- Add due-review and confirmed-weakness boosts; every item keeps a cited reason (evidence / prerequisite / goal / due review).
- Rebuild `LearningPathView` as a thin view-model over the engine; memoize candidate construction.

### Stage 7 — Daily Journey and continuous evidence
- Add `skillTargets` to `PlannerInput`; filter candidate sources in `JourneyView`, leaving `planJourney`'s R1–R8 rules untouched.
- Feed per-skill levels into `learnerContext` (six levels, not one).
- Distinguish exposure / assisted / independent / verified in recommendation and dashboard copy.
- Add a retake / skill-check flow that updates `assessed` without restarting the path.

### Stage 8 — UI, localization, accessibility and verification
- Localize `PlacementView` and the learning-start UI with explicit `t()` keys; add them to `locale.ts` and assert coverage in `locale.test.ts`.
- Fix the RTL/LTR boundary: `dir="ltr"` on every English item prompt and option.
- Accessibility: radiogroup semantics for choice items, grouped labels for matching, `aria-live` progress announcements, visible focus, 44 px targets.
- Fix the stale `ProfileView` copy; add resume/progress affordances and a retry on transient assessment errors.
- Verify on desktop and mobile: provider failure, speech recognition unavailable, empty bank, existing-user migration, and all three learning-start choices.

### Definition of done
1. Six independent assessment tracks, each able to reach a level or to say honestly why it cannot; answer keys never leave the server.
2. Assessed, learning-start and current(observed) levels are separate persisted concepts with one writer each, and a B2-assessed learner can start at A1 with no change to assessed history, completed lessons, grammar progress or SRS state.
3. Every path recommendation cites evidence, prerequisite, goal or due review.
4. AI failure and absent speech recognition produce `not_assessed`, never an invented level.
5. C1/C2 is either backed by real items and content or explicitly reported as unreachable.
6. All gates green, plus desktop and mobile browser verification.

---

## 10. Corrections to `docs/PHASE_23_ADAPTIVE_PLACEMENT.md`

That document is largely accurate but three statements no longer hold:

1. "`banks/` currently contains only `vocabulary.json` and `grammar.json`" — `reading.json` and `listening.json` now exist (6 items each, below the engine's sufficiency bar; `reading.json` is still untracked in git).
2. "`placementSummary.ts` explicitly exposes only `vocabulary` and `grammar`" — `PLACEMENT_SKILLS` is now `['vocabulary', 'grammar', 'reading', 'listening']`.
3. "`skillProfile.ts` … does not yet separate assessed level, learning-start level, and current evidence-derived skill level" — `assessed`, `assessedOverall` and `learningStart` have since landed. What is still missing is the **evidence-derived current level** (P0-2), which is the harder half.

Its Stage 1 ("domain model and migrations") is therefore partly complete, and its claim that `LearningPathView` "is not yet a six-track personalized path" is now half-true: the six-track engine exists, but only two tracks receive candidates and both of the path's level inputs are broken (P0-3, P0-4).
