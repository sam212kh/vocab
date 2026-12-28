# Software Engineering & AI Communication Lab — Architecture

Companion to `SOFTWARE_ENGINEERING_LAB_AUDIT.md`. Principle: **the Lab is content + thin orchestration over existing engines.** No new learning engine, progress system, vocabulary DB, AI gateway or assessment framework.

## 1. Module map

```
public/data/engineering-lab/
  manifest.json              tracks, modules (status: live|planned), scenario/challenge indexes
  track-a/<module>.json      lessons: expressions, dialogues, exercises, roleplay refs
  track-b/<module>.json
  track-c/<interview>.json   interview scripts (question, follow-ups, challenge)
  track-d/<module>.json      prompt-engineering lessons
  track-e/<workflow>.json
  scenarios/<id>.json        simulation definitions
  prompt-challenges/<id>.json
  daily/<id>.json            Today's Engineering Challenge items

src/types/engineeringLab.ts            content + state types
src/services/engineeringLabContent.ts  loaders (pattern: careerContent.ts)
src/services/labExpressions.ts         resolve expression → meanings (library | authored)
src/services/labEvidence.ts            pure: lab event → EvidenceInput[] + RecordPerformanceInput[]
src/services/labDimensions.ts          pure: ledger → 9 dimensions + 5-level understanding
src/services/labDaily.ts               pure: pick daily challenge from weaknesses
src/services/labSimulation.ts          scenario state machine (pure) + transport adapter
src/services/promptWorkshop.ts         request building, result mapping
src/stores/engineeringLab.ts           resume, drafts, scenario transcripts, daily state (capped)
src/views/EngineeringLab*.vue          Home, Track, Module, Scenario, PromptWorkshop, Interview, Daily
src/components/lab/*                   ExpressionCard, ScenarioStage, PromptEditor, PromptCompare, FeedbackAxes
ai-service/ (prompts/validation/server) three new endpoints (§4)
```

Routes (lazy, like all others): `/engineering-lab`, `/engineering-lab/:trackId`, `/engineering-lab/:trackId/:moduleId`, `/engineering-lab/scenario/:id`, `/engineering-lab/prompt-workshop[/:challengeId]`, `/engineering-lab/interview/:id`, `/engineering-lab/daily`. New `SectionMode` `'lab'` in `router/modes.ts`; sidebar section "Engineering Lab" in `AppSidebar.vue`; locale keys in `locale.ts`.

## 2. Reuse contract (what each Lab feature calls)

| Lab need | Calls | New code |
|---|---|---|
| Show expression + Persian meanings | `getMeanings()`, `ExpressionPresentation` | `labExpressions.ts` only picks the source |
| English / Persian audio | `speakAsync`, `SpeechButton`, Persian voice path | none |
| Save to Hard Words | `useHardWordsStore().add…`, `HardWordButton`, `source.module='engineering-lab'` | none |
| Recognition/recall items | `Exercise` union, `validateAnswer`, `ExercisePlayer` | content only |
| Own-sentence practice | `/evaluate-sentence`, `SentenceFeedback` | none |
| Messages/emails | `/evaluate-writing`, `WritingFeedback` | none |
| Voice input | `recognizeSpeech` | none |
| Free-text sim turns | `/chat` with `mode:'technical'`/`'workplace'`/`'interview'` + `RoleplayScenario` shape | scenario state on top |
| Interview answer feedback | `/interview-answer` pattern | extended into `/lab/evaluate-answer` |
| Mastery | `useLearningEvidenceStore` | `labEvidence.ts` mapping |
| Skill/context estimates | `skillProfile` with `context:'professional'` | none |
| Persist | `createVersionedRepository` | one store |
| Content gate | `contentValidation.ts` + `validate-content.mjs` | Lab rules |

## 3. Content model (key types)

```ts
type LabTrackId = 'communication' | 'technical' | 'interview' | 'prompting' | 'ai-dev'
interface LabModule extends ContentMetadata {      // reuse ContentMetadata (cefrLevel, domainTags:['technical'], objectives…)
  id: string; track: LabTrackId; title: string; titlePersian: string
  status: 'live' | 'planned'                       // planned = hidden, not counted
  file: string
}
interface LabExpression {
  id: string; english: string; context: string; contextPersian: string
  meaningSource: 'library' | 'authored'
  libraryWord?: string                             // library: resolved at runtime via vocabulary data
  meanings?: string[]                              // authored only; all senses kept, none dropped
  reviewed: boolean                                // validation fails if authored && !reviewed
  examples: Example[]                              // reuse vocabulary Example {english, persian}
  conceptIds?: string[]                            // technical concepts it expresses
}
interface LabConcept { id: string; term: string; facts: string[] /* author-verified claims used as rubric */ }
```

Lessons order is enforced by schema: `teach[] → check[] (exercises) → produce[] → apply[]`. The validator rejects a module whose first block is an exercise (Execution Rule 6: teach before testing). Why a separate manifest instead of a vocabulary course: vocabulary manifests are lesson-of-words; Lab units are heterogeneous (dialogue, scenario, prompt task). It still extends `ContentMetadata`, so tagging/validation/objective-index code applies.

`LabConcept.facts` is the **ground truth** supplied to the evaluator, so technical judging is anchored to author-checked statements and never to model memory alone.

## 4. AI gateway additions (same 4-part pattern per endpoint)

Each: prompt builder with `*_PROMPT_VERSION` in `prompts.mjs`, request + response validators in `validation.mjs`, a route in `POST_ROUTES`, a typed fn in `aiClient.ts`, tests in `server.test.mjs` with stubbed providers.

1. **`POST /api/ai/lab-evaluate-answer`** — input: task, concept facts, learner answer, mode (text/voice), explanationLanguage. Output has **independent axes**:
   `technical { verdict: correct|partly|incorrect|cannot-judge, accurate[], missing[], wrong[], confidence }`,
   `language { grammar, vocabulary, naturalness, tone, issues[] (with `explanationPersian`) }`,
   `communication { structure, completeness, tradeoffs, confidence }`,
   `naturalVersion`, `alternatives[]` (valid alternatives are never flagged), `followUp`.
   Rules in prompt + validator: axes never derive from one another; `technical` is judged only against supplied `facts` plus the model's well-established knowledge, and must return `cannot-judge` rather than guess; never invent learner experience.
2. **`POST /api/ai/lab-scenario-turn`** — scenario role (teammate/manager/interviewer/client), audience level, step objective, transcript. Returns the in-character reply (question, objection, clarification request) + hidden `stepStatus` (`objective-met | continue | needs-prompt`). Reuses the chat transport/validator style; separated only because it must emit `stepStatus` and obey step objectives.
3. **`POST /api/ai/evaluate-prompt`** — Prompt Workshop. Output: 10 dimension ratings (goal clarity, context, decomposition, constraints, technical specificity, acceptance criteria, expected output, testability, security, ambiguity), `missing[]`, `ambiguities[]`, `failureCases[]`, `improvedPrompt`, `improvements[] {change, why, whyPersian}`, overall. Provider-neutral: prompts never assume a specific coding assistant.

Failure behaviour (all three): reuse `AIClientError` codes and `aiErrorMessages`. On failure the UI shows the error, **keeps the learner's text**, offers retry, and offers a rubric **self-check checklist** labelled "not an evaluation". Self-check results record evidence with `verified:false` (never counts). No canned feedback, ever.

Because the gateway is already provider-pluggable and each model can judge differently, responses carry `meta.provider/model/promptVersion` (existing `meta` shape) and the UI displays the "AI-judged, may be wrong" note near the technical axis.

## 5. Simulation engine

Pure state machine in `labSimulation.ts`; transport is injected (testable without a gateway).

```
Scenario { id, role, audience, steps[], completionCriteria, concepts[] }
Step { id, objective, aiOpening, expects: ('clarify'|'hypothesis'|'investigate'|'solution'|'respond-objection'…)[], maxTurns }
State { scenarioId, stepIndex, turns[], status: 'active'|'completed'|'abandoned', startedAt }
```
Transitions: learner turn → `lab-scenario-turn` → reply + `stepStatus`. `objective-met` advances; `needs-prompt` surfaces a learner-visible nudge (a *hint* → evidence `independent:false`); `maxTurns` reached → advance with `incomplete`. State persists after every turn (resume = reopen the scenario). Scenario kinds from the brief map to content, not code: incident (1), code-review (2, snippet in step), architecture debate (3, challenge step), agent-instruction (4, delegates to Prompt Workshop evaluator), multi-audience incident comms (5, one step per audience, same facts, different register; evaluator receives `audience`).

Voice and text share one input component; voice sets `inputMethod:'voice'` + confidence. "Interrupt/clarify", "more concise/more detailed", "adjust tone" are learner-triggered **modifiers** appended to the next request, not separate engines. Alternative-phrasing and a Persian explanation come from the `lab-evaluate-answer` response.

## 6. Evidence mapping (Phase 9) — only the existing ledger

| Brief level | Ledger `mode` | flags |
|---|---|---|
| Recognition | `recognition` | verified, independent |
| Recall | `recall` | independent |
| Guided production | `production` | `independent:false` (hint/model/sentence-frame used) — recorded, never counts toward stage |
| Independent production | `production` | `independent:true`, `verified:true` (AI-verified; self-check is `verified:false`) |
| Real-world application | `application` | `ctx` = distinct scenario/challenge id (ledger already requires distinct contexts/days) |

**Technical correctness vs language quality are separate ledger items, not a combined score:**
- `lex:<expression>` → language item (can the learner use the phrase). `skill` set per activity.
- `concept:<conceptId>` → technical item (new `ItemKind 'concept'`; one-line type change + `normalizeKey` accepts `concept:`). Written only from `technical.verdict` (`cannot-judge` writes nothing).
- `objective:<module>#<id>` → communication objective, written from `communication` axis.

One answer therefore yields up to three independent records; a learner fluent but wrong gets language credit and a *failure* on the concept, and vice versa. Completion of a lesson writes **only** `view` entries (exposure), so completion alone can never create proficiency.

`labEvidence.ts` is pure and unit-tested like `careerEvidence.ts` / `conversationEvidence.ts`. Performance events also written with `context:'professional'` to keep Skill Profile and skill gap working.

## 7. Personalization (Phase 6) — derived read-model, no new profile

`labDimensions.ts` computes the nine dimensions from ledger + performance events; **nothing is stored or hardcoded**:

General English, Professional Communication → existing skill profile estimates (everyday / professional contexts). Technical Vocabulary → `lex:` items of Lab technical expressions. Technical Explanation → `concept:` items. Speaking Fluency / Listening / Writing → professional-context performance filtered by `skill`. Prompt Engineering, AI-Assisted Dev Communication → `objective:`/`concept:` items under tracks D/E.

Each dimension reports `unknown` when there is no independent verified evidence (same honesty contract as `SkillState.current === null`). Per concept the five-level ladder is derived: *understands* (concept `recognition`+), *recognizes terminology* (`lex` recognition), *explains with assistance* (`production`, `independent:false`), *explains independently* (`production`, independent), *defends in conversation* (`application` in a challenge step). Missing levels are shown as "not yet demonstrated", never assumed from a higher/lower one.

Starting point comes from `learnerProfile` (goals, `explanationLanguage`) and existing placement; there is no Lab placement test in v1 (Audit: Placement). First-run entry is a short Lab-exercise diagnostic recorded as ordinary evidence.

## 8. Daily Engineering Challenge (Phase 7)

`labDaily.ts` (pure): candidates = items from `daily/*.json`; score = weakness (low-confidence/contradicted/`failed` ledger items and dimensions that are `unknown`) + staleness − recently-seen; deterministic tie-break by date so reload is stable. State (`{date, itemId, draft, status}`) lives in `engineeringLab` store; unfinished draft is restored. 5–15 min via `estimatedDuration`. Optional: dashboard card links to it; no change to `journeyPlanner` in v1.

## 9. UX structure (Phase 8)

Lab Home = one "Next step" block (resume or the recommended item), five track rows with a single progress line each (evidence-derived, e.g. "3 of 12 expressions used independently"), Today's Challenge, Prompt Workshop entry. No stacked card grids. Scenario workspace: transcript left, task/objective pinned top on mobile, composer (text + mic) fixed bottom with safe-area padding. Prompt Workshop: editor → results panel; comparison is two columns ≥ md, tabs (Original / Improved / Diff) below. Use existing tokens, `PageHeader`, `StateBlock`, `BottomSheet`. Logical CSS properties (`ms-`, `ps-`, `text-start`) throughout for RTL; code, prompts and English terms rendered in `dir="ltr"` islands inside Persian pages. Visible focus rings, `aria-live` for streamed/AI results, keyboard operable editor, reduced-motion respected. UI copy reviewed with the `better-*` skills at the stage gate.

## 10. Staged delivery (each stage ends with tests run and reported; no commit without permission)

| Stage | Deliverable | Gate |
|---|---|---|
| 0 | These 3 docs; baseline `vitest`, `build`, `check:content` | docs reviewed by you |
| 1 | Types, manifest, loader, validation rules, `ItemKind 'concept'`, `labEvidence`, `labDimensions` (all pure, no UI) | unit tests; existing 1008 still green |
| 2 | Routes/nav/locale keys; Lab Home + Track/Module lesson player (teach→check→produce) with expression card (meanings, TTS, Hard Words, own sentence) | vitest + build + manual route walk |
| 3 | Gateway: `lab-evaluate-answer` + client + tests; answer-feedback UI (text, voice) | `npm run test:ai` |
| 4 | Simulation engine + scenarios 1–5 (content slice) | state-machine tests + gateway stub tests |
| 5 | Prompt Workshop + `evaluate-prompt` + challenges | `test:ai` + UI checks |
| 6 | Interviews (Track C), Daily Challenge | tests |
| 7 | Content slice completion, remaining docs, full QA incl. browser E2E | `SOFTWARE_ENGINEERING_LAB_QA.md` with real results |

Browser E2E: the repo has none; Stage 7 uses Playwright (`webapp-testing` skill) against `vite` + the gateway with a stub provider, as a dev-only tool, not a new app dependency unless you approve adding it.

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Fabricated/incorrect Persian glosses | provenance + `reviewed` gate + review CSV; library-first lookup |
| AI misjudging technical claims | author-supplied `facts`, `cannot-judge` outcome, visible disclaimer, never auto-fail on `cannot-judge` |
| Content scope (~80 units) | vertical slice; `planned` modules hidden and uncounted |
| localStorage growth (transcripts/drafts) | caps + prune, like evidence store |
| `locale.ts` growth (already 150 KB) | add a small Lab section; consider splitting later, out of scope |
| Regressions | additive changes only; touch points in existing code limited to: `types/evidence.ts` (`ItemKind`), `evidenceBridge.normalizeKey`, `router/*`, `AppSidebar`, `locale.ts`, `contentValidation`, `ai-service/{prompts,validation,server}.mjs`, `aiClient.ts` |
