# Known Limitations — English Upgrade

Genuine, unresolved limitations only. Nothing here is described as fixed or verified unless it actually was.

## 1. Reading and Listening path integration is content-complete but newly wired

Reading and Listening now appear as real Learning Path candidates (Stage 9 Final), backed by a new minimal completion-tracking store (`src/stores/contentProgress.ts`) rather than an established, long-running signal like Speaking's. The underlying content and CEFR metadata are real; the completion signal itself is new this stage.

**Impact:** low. Covered by 6 passing unit tests (`contentProgress.test.ts`) and one live end-to-end browser check, but has not accumulated real usage.
**Resolves when:** the feature has run in front of real learners for a while without surprises.

## 2. careerEvidence.ts / performance.ts assistance wiring is partial

`evidenceForInterviewAnswer` now skips performance-event recording for model-assisted and unknown-assistance interview answers (Stage 9 Final §5), matching the project's existing hint-skip convention. However, `performance.ts`'s `PerformanceEvent` type still has no `independent`/`assistance` field at all — the fix works by omission (don't record), not by a first-class field. Any future consumer of `performance.ts` that assumes "every recorded event is independent" is relying on a convention, not a type guarantee.

**Impact:** low today (no such consumer exists), but a latent trap for future code.
**Resolves when:** someone adds an explicit `assistance` field to `PerformanceEvent` itself, or the project accepts the omission convention permanently and documents it in the type.

## 3. AI Gateway integration tests: NOT RUN

A real, populated AI gateway credential exists in `.env.ai.local` (`AI_PROVIDER=cloud`, `https://ai.tetraflow.cloud/v1`). Per project memory, this is the upstream paid provider the project's own `ai-service` calls — not a disposable sandbox. The user was asked directly whether to spend real API quota/cost on live integration tests for Conversation Tutor, Writing evaluation, Engineering Lab, and Career interview evaluation; the user said no. These tests are marked **NOT RUN**, not PASS, per the brief's explicit instruction never to substitute a mock result for a real one.

**Impact:** the live AI round-trip (actual grammar correction quality, actual Persian translation quality, actual timeout/retry behavior against the real provider) is unverified in this environment. Everything *around* the AI call — request building, response validation, error-path UI, draft preservation, no-duplicate-record, no-fabrication — is verified, because those are exercised by the simulated-failure path and unit tests.
**Resolves when:** the user explicitly authorizes a live-gateway test run, or a disposable sandbox credential is provided.

## 4. VLC interruption issue — open, unreproduced

Unchanged since Stage 8.1/9. Needs: VLC version, OS audio stack (PulseAudio/PipeWire/ALSA), whether VLC was already playing when the browser TTS call fired, and the exact browser/OS combination where it was observed. No speculative audio-stack change has been made.

## 5. Writing/Lab/Interview history has no UI surface for "unknown" assistance

`interviewHistory.ts`'s `assistance: 'unknown'` for legacy records is stored correctly and never silently promoted to independent (confirmed by test and by a live-seeded record), but no current view actually displays the classification value at all — not even for `'independent'`/`'model'`. This was true before this stage and remains true.

**Impact:** cosmetic/informational only; no scoring or evidence correctness issue.
**Resolves when:** Learning History or Career view adds a visible badge for this field.

## 6. Engineering Lab Module: an answer is never saved if the AI gateway fails before any evaluation ever succeeds

By design (`EngineeringLabModuleView.vue`), nothing is written to `labAnswerHistory` until `result.source === 'ai'` succeeds — a deliberate "never fabricate, never half-write" choice. The text itself survives reload via the separate `lab.draftFor`/`setDraft` draft mechanism (confirmed in code), so it is not actually lost, but there is no history record of the failed attempt itself.

**Impact:** low — the learner's text is safe, just not logged as a failed attempt.
**Resolves when:** a product decision is made to log failed-evaluation attempts as a distinct history entry (not required by the current safety rules).

## 7. The legacy locale DOM bridge can accidentally translate unrelated text

`installLocaleDomBridge` (src/services/locale.ts) walks every text node in the document and applies `legacyExactTranslations`/`staticTranslations` by exact string match, with no scoping to the component that owns a given translation. This caused one real, now-fixed bug this stage (the writing-prompt genre label "technical" silently inheriting an unrelated `'technical': 'فنی'` dictionary entry meant for other UI copy). The underlying mechanism is unchanged — any future single-word legacy dictionary entry risks the same kind of accidental collision with unrelated dynamic content.

**Impact:** low-probability, silent, and would look exactly like "this one label randomly translated" when it happens.
**Resolves when:** the legacy bridge is scoped (e.g., an opt-out attribute) or retired in favor of explicit `t()` calls everywhere — a larger refactor not undertaken this stage, since it would touch many files for a latent risk rather than a live bug.

## 8. Learner-authored text is sent to an external AI gateway for evaluation

This is inherent to the product (writing, conversation, lab, and interview evaluation are AI-evaluated features presented to the learner as such), not a hidden leak, but it means learner-written English and Persian text leaves the device during those flows. All *progress/history* data remains local-only (localStorage); this limitation is about the AI-evaluation request body, not storage.
**Impact:** acceptable for the product's stated purpose; documented here so it's explicit rather than assumed.

## 9. No live multi-device / cross-browser matrix was tested

All browser verification this stage used headless Chromium at fixed viewport widths (1440/768/390px). No real mobile device, no Safari/Firefox, no touch-input testing occurred.
**Resolves when:** manual QA on real devices is performed before a wider release.
