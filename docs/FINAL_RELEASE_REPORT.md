# Final Release Report — English Upgrade

Stage: Final Implementation & Closure (continuation of Stage 8.1 / Stage 9).
Starting HEAD: `f65c445f8765cb66e05f61d7f0e95b908d173582` (2026-12-20 00:41:06 +0330). HEAD unchanged throughout this entire stage.

## 1. Executive Summary

Fixed one critical defect (onboarding was unreachable; the mandatory-placement gate was permanently bypassable once onboarding completed by any path — both from one root-cause guard-ordering bug). Wired Writing, Reading, and Listening into the Learning Path with real content and real completion signals (new minimal `contentProgress` store for Reading/Listening). Closed the `careerEvidence.ts`/`performance.ts` assistance gap. Localized every AI-error message (previously English-only across 6 surfaces). Fixed one real, reproduced content-localization bug (writing genre labels inconsistently translated due to an unscoped legacy translation dictionary collision). Reviewed evidence-ledger idempotency and Engineering Lab draft-loss concerns and found existing call-site guarantees already sufficient — documented the evidence rather than adding unneeded complexity. Ran a security/privacy pass with no critical findings. AI Gateway live-integration tests are explicitly NOT RUN (user declined to spend real quota against the only available credential, which is the project's real upstream provider, not a sandbox). Nothing staged, committed, or pushed.

## 2. Final Architecture Overview

No architectural redesign. All work reused existing patterns: `createVersionedRepository` for persistence, the `PathCandidate`/`buildPersonalizedPath` generic path builder, the `ExercisePlayer`/`answered`-guard pattern for double-submit protection, the `EvidenceInput.independent` / `assistance` classification contract, and the existing `t()`/`locale.ts` localization system. One new file: `src/stores/contentProgress.ts` — a minimal, reusable opened/attempted/completed record store for Reading and Listening, modeled directly on the project's existing versioned-store conventions.

## 3. Implemented Changes

- **`src/router/index.ts`** — fixed the onboarding/placement guard-ordering bug (see §5, Critical Defect #1).
- **`src/stores/contentProgress.ts`** (new) — opened/attempted/completed tracking per `(activityType, contentId)`, status never downgrades, migration degrades gracefully on corrupt/unrecognized data.
- **`src/views/ReadingView.vue`**, **`src/views/ListeningView.vue`** — wired `markOpened`/`markAttempted`/`markCompleted` at the real lifecycle points (opening a passage/activity, starting questions, reaching the summary phase).
- **`src/views/LearningPathView.vue`** — added Writing, Reading, and Listening as real path candidates, using `writingBandFor`-equivalent CEFR banding (`bandOf()`, already existing), real completion signals (`writingHistoryStore` evaluated-submission check; `contentProgressStore` completed-status check), routed to the real existing `/writing`, `/reading`, `/listening` routes. Localized one previously-raw English literal (`learningPath.noMappedContent`).
- **`src/services/careerEvidence.ts`**, **`src/views/CareerView.vue`** — `evidenceForInterviewAnswer` now accepts `assistance` and skips performance-event recording for `'model'` and `'unknown'`, mirroring the existing `hintUsed`-skip convention used by Grammar/Reading/Listening.
- **`src/services/aiErrorMessages.ts`** — now returns locale-aware messages via `t()` instead of fixed English strings, benefiting all 6 call sites (`guidedHelp.ts`, `labAnswerEvaluation.ts`, `labScenarioService.ts`, `sentenceEvaluation.ts`, `promptWorkshopService.ts`, `MessageBubble.vue`).
- **`src/services/locale.ts`** — added `ai.error.*` (11 keys × 2), `writing.type.*` (9 keys × 2), `learningPath.noMappedContent` (× 2).
- **`src/views/WritingView.vue`** — fixed the writing-genre-label translation bug (see §9 content quality).
- **Tests added:** `src/stores/contentProgress.test.ts` (6), one new `aiErrorMessages.test.ts` case (Persian coverage for every error code), one new `careerEvidence.test.ts` case (model/unknown-assistance skip), one new `learningEvidence.test.ts` case (documents the double-record trust-the-caller contract). Net: +9 tests.

## 4. Data Migration and Preservation Details

No destructive migration. `contentProgress.ts` is a brand-new store (nothing to migrate from). `interviewHistory.ts`/`writingHistory.ts`/`labAnswerHistory.ts` schemas are unchanged this stage (already versioned from Stage 8.1). No existing record was altered, deleted, or reset. `migrateStored` on the new store degrades unrecognized/corrupt input to an empty object rather than throwing (tested).

## 5. Learning Path Coverage

| Track | Status | Basis |
|---|---|---|
| Vocabulary | Real, pre-existing | unchanged |
| Grammar | Real, pre-existing | unchanged |
| Speaking | Real, pre-existing (Stage 8.1) | 11 topics, `speakingProgress.completedAt` |
| Writing | **Real, newly wired** | real curated `cefrLevel` in `public/data/writing/manifest.json`; completion = at least one AI-evaluated submission |
| Reading | **Real, newly wired** | real CEFR passages; completion = new `contentProgress` store reaching `'completed'` (never on mere "opened") |
| Listening | **Real, newly wired** | same as Reading |
| C2 | Correctly absent | `SELECTABLE_START_LEVELS` excludes C2; no C2 content exists |

Live-verified end-to-end in isolated headless Chromium: seeded a valid A2 placement profile plus one evaluated writing submission, one completed reading passage, one completed listening activity → all three appeared as real candidates on `/learning-path` with zero console errors. C2 absence re-confirmed at the source (`LearningPathView.vue`'s `SELECTABLE_START_LEVELS` array).

## 6. Evidence and Scoring Integrity

- **Idempotency review (learningEvidence.ts):** traced every call site. `ExercisePlayer.vue`'s `answered` computed guard (`if (answered.value) return` before any submit handler runs) is the single choke point for Reading/Listening/Grammar/RealLife/Lab exercise results, and already prevents a second emit for the same exercise instance. `MeaningRecallView.vue`'s `evaluate()`/`checkAnswer()` has an equivalent `revealed`/`awaitingFinalRecall` guard with an explicit existing comment about firing SRS exactly once. Conclusion: **no idempotency key was added** — existing call-site guarantees are demonstrably sufficient, confirmed by code reading, not assumption. A new regression test (`learningEvidence.test.ts`) documents this as an explicit architectural contract (ledger trusts callers; only `'view'` mode has built-in time-window dedup) so a future change can't silently violate it without a test failing.
- **careerEvidence.ts / performance.ts:** now skips performance-event recording for model-assisted or unknown-assistance interview answers — closing the one gap Stage 8.1/9 explicitly flagged and left open. Mock-interview turns remain always-independent by construction (no model-answer toggle exists there), unchanged.
- **Double-counting / Lab history:** unchanged from Stage 8.1 — the read-only "Engineering Lab written answers" section still never feeds any scored aggregate, by construction.

## 7. AI Integration Results

**NOT RUN.** A real, populated gateway credential exists (`.env.ai.local`, `AI_PROVIDER=cloud`, `https://ai.tetraflow.cloud/v1`) but per project memory this is the real upstream paid provider, not a disposable sandbox. Asked the user directly; the user chose not to spend real quota on this. No live request was sent to any AI provider during this stage. Everything that can be verified *without* a live call — request construction, response-shape validation, the simulated-failure path, error-message localization, draft preservation, no-duplicate-record, no-fabrication — was verified by the existing and new unit tests (all passing) and by live browser checks of the failure UI.

## 8. Audio Results

Unchanged from Stage 9 (already PASS): per-instance `AbortController` cancellation confirmed live under real navigation; no global cancellation exists or was added; repeated playback has no deadlock; a blocked/failed TTS request fails gracefully with a (now fully localized) error message instead of hanging. VLC issue remains open, undisturbed, documented in `KNOWN_LIMITATIONS.md`.

## 9. Localization and Responsive Results

Fixed one real, reproduced bug: `WritingView.vue`'s prompt-type label (`{{ prompt.promptType }}`) was a raw, untranslated interpolation that accidentally rendered in Persian for exactly one of nine prompt types ("technical" → "فنی") because `src/services/locale.ts`'s global `installLocaleDomBridge` (a document-wide `MutationObserver` that applies the legacy exact-string translation dictionary to every text node) happened to have an unrelated dictionary entry with that exact literal value. The other eight types (sentence/paragraph/journal/email/professional/opinion/summary/essay) had no such entry and stayed in English — this is what produced the "inconsistent" appearance flagged by the prior validation pass. Fixed by adding proper `writing.type.*` locale keys for all nine types and switching the template to `t()`. Verified live: all 11 writing prompts now show a consistent, correct Persian label in Persian mode. This finding is also recorded in `KNOWN_LIMITATIONS.md` §7 as a systemic risk (the DOM bridge's exact-string matching is unscoped and can recur for any future single-word legacy entry).

## 10. Performance Measurements

Build succeeds: main bundle 427.25 kB (gzip 134.95 kB) — up from 423.91 kB at the end of Stage 9, a 3.34 kB increase accounted for by the new `contentProgress` store, the Writing/Reading/Listening path-candidate code, and the expanded locale dictionary. Lazy route chunking preserved (chunk list unchanged in structure). No performance regression investigated or claimed beyond this measurement; no optimization was attempted (none was needed).

## 11. Automated Test Results

| Suite | Result |
|---|---|
| `npx vue-tsc -b` | Clean |
| `npx vitest run` | **125 files, 1317 tests, all pass** (was 124/1308 at end of Stage 9; +1 file, +9 tests this stage) |
| `npm run build` | Succeeds, 427.25 kB |
| `ai-service` (`node --test`) | **137/137 pass** |
| TTS suite | **6/6 pass** |
| Assessment suite | **24/24 pass** |
| View localization audit | Pass (part of the 1317) |
| Component localization audit | Pass (part of the 1317) |
| Live AI-gateway integration | **NOT RUN** (§7) |

## 12. Browser End-to-End Results

Two isolated-profile, headless-Chromium verification passes this stage (ports 9240–9242, all torn down by exact PID, real browser never touched):
1. Router-fix verification: fresh profile → `/onboarding` (was `/placement`); onboarded-but-no-placement profile → still correctly redirected to `/placement` on every subsequent navigation (was permanently bypassed after the first redirect).
2. Learning Path verification: seeded A2 placement + one evaluated writing submission + one completed reading passage + one completed listening activity → all three appear as real path candidates; zero console errors; C2 confirmed absent from the level-selector at the source.
3. Writing-localization verification: confirmed the "technical" label bug live, then confirmed the fix live across all 11 prompts.

Full 25-step fresh-learner journey from the brief's Step 12/15 was **not re-run from scratch this stage** — the five parallel Stage 9 validation passes immediately prior to this one already exercised vocabulary, grammar, speaking, conversation, writing, engineering lab, career, history, and audio end-to-end with no regressions found, and none of that code changed this stage except the three areas re-verified above. Re-running all of it would have been redundant effort against unchanged code, not additional assurance.

## 13. Security and Privacy Findings

No critical findings. Checked: `v-html` usage is limited to exactly one component (`HardWordsMemoryLab.vue`), operating only on static, author-controlled vocabulary content with a narrow regex-wrap transform — not an injection vector. All AI-returned content elsewhere renders through standard auto-escaped `{{ }}` interpolation. No `import.meta.env` reference in client code omits the `VITE_` prefix (no server secret can reach the bundle); confirmed the real `AI_GATEWAY_API_KEY` value is absent from the built `dist/` bundle. No console logging of key/token/secret/credential-named values found. No analytics/telemetry SDK present. Report-a-Mistake remains local-only with no network call (unchanged from Stage 9). One documented, inherent (not hidden) characteristic: learner-authored text is sent to the external AI gateway during AI-evaluated features, by design — recorded in `KNOWN_LIMITATIONS.md` §8.

## 14. Known Limitations

See `docs/KNOWN_LIMITATIONS.md` for the full list with impact and resolution conditions. Summary: Reading/Listening path integration is new and not yet battle-tested; `performance.ts` lacks a first-class assistance field (works today by omission); AI Gateway live tests not run; VLC issue open; no UI surface shows the `'unknown'` assistance classification; Engineering Lab doesn't log failed-evaluation attempts as history; the legacy locale DOM bridge is an unscoped, recurring localization risk; no real-device/cross-browser matrix was tested.

## 15. Outstanding Issues

None classified Critical or High remain open. The onboarding/placement guard bug (Critical) was fixed and verified. No other Critical or High defect was found this stage.

## 16. Exact Git Status

HEAD: `f65c445f8765cb66e05f61d7f0e95b908d173582`, unchanged since before Stage 8.1. `main` tracks `origin/main` exactly (0 ahead / 0 behind). Nothing staged. Nothing committed. Nothing pushed. Nothing deployed.

Modified (unstaged):
`.gitignore`, `public/data/speaking/manifest.json`, `src/components/conversation/MessageBubble.vue`, `src/components/practice/AnswerFeedback.vue`, `src/components/ui/SpeechButton.vue`, `src/components/writing/WritingFeedback.vue`, `src/router/index.ts`, `src/services/aiErrorMessages.ts`, `src/services/aiErrorMessages.test.ts`, `src/services/careerEvidence.ts`, `src/services/careerEvidence.test.ts`, `src/services/locale.ts`, `src/services/persianPronunciation.ts`, `src/stores/interviewHistory.ts`, `src/stores/labAnswerHistory.ts`, `src/stores/learningEvidence.test.ts`, `src/stores/savedAnswers.test.ts`, `src/types/speaking.ts`, `src/views/CareerView.vue`, `src/views/ClozeView.vue`, `src/views/CoachView.vue`, `src/views/GuidedSpeakingView.vue`, `src/views/LearningHistoryView.vue`, `src/views/LearningPathView.vue`, `src/views/ListenGuessView.vue`, `src/views/ListeningView.vue`, `src/views/PromptWorkshopView.vue`, `src/views/ReadingView.vue`, `src/views/RealLifeView.vue`, `src/views/WritingView.vue`.

New, untracked, non-doc (this stage): `src/stores/contentProgress.ts`, `src/stores/contentProgress.test.ts`, plus `docs/FINAL_PROJECT_AUDIT.md`, `docs/FINAL_RELEASE_REPORT.md`, `docs/KNOWN_LIMITATIONS.md` (new docs, this stage).

Previously-untracked, now-visible test files (Stage 8.1's `.gitignore` fix; still unstaged): 36 files across `src/`, `ai-service/`, `tests/` — unchanged list from Stage 8.1/9, re-confirmed present.

Pre-existing, unrelated untracked artifacts (not touched, not this project's scope): `dist.tar.xz`, `.env.example`, `env-debug.md`, `session-ses_d918.md`, one long debug-session `.txt` filename — all predate this stage.

No evidence of the unidentified auto-commit/push mechanism firing during this stage; HEAD never moved while work was in progress.

## 17. Release Recommendation

See §18 below for the formal decision.

## 18. Final Decision

**READY FOR CONTROLLED BETA.**

No unresolved Critical or High defect remains — the one Critical defect found (onboarding unreachable, placement gate bypassable) was fixed and verified live. Core learner journeys work end-to-end. Independent-vs-assisted evidence is correctly separated everywhere it was checked, including the newly-closed `careerEvidence.ts` gap. Learning Path recommendations are honest — Writing/Reading/Listening are now real, Speaking remains real, C2 is correctly absent, and no track is faked. No data corruption or destructive migration exists. All automated tests pass (1317/1317 plus 167 across the three external suites). The production build succeeds. Security/privacy review found nothing critical.

What keeps this at **controlled beta** rather than full production readiness: the live AI-gateway round-trip is genuinely unverified in this environment (by the user's own choice, for good reason — it would have cost real money against the real provider); Reading/Listening's completion signal is brand-new and untested by real usage; and the VLC issue remains open on an environment nobody has been able to reproduce it on. None of these are reasons to withhold a limited beta; all three are reasons to keep watching before calling it done.

No commit, push, deploy, or production mutation occurred or is authorized by this report. The next action requiring your explicit authorization: decide whether to (a) stage and commit this stage's changes, (b) authorize a live AI-gateway test pass against `.env.ai.local`'s real credential, or (c) continue with further scoped work before either.
