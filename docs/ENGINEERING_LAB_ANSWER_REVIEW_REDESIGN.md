# Engineering Lab — Answer Review & Permanent Attempt History

## Status: already implemented, verified in this pass

This exact redesign — five-section answer review (A–E) plus a permanent,
append-only attempt history — was already built in this repository before this
session, left uncommitted. This document records what was audited, what was
verified end-to-end in a real browser, and what (if anything) needed changing.
Nothing in `src/` or `ai-service/` was modified for this task.

## 1. The five sections (`src/components/lab/LabAnswerFeedback.vue`)

- **A — Your Original Answer**: renders `originalAnswer` verbatim with
  `submittedAt` and `attempt` number. Caption: "Exactly as you submitted it —
  never changed, never replaced." Never derived from the evaluation.
- **B — Complete Correct Answer**: `evaluation.completeAnswer`, its own
  bordered/accent card, with copy-to-clipboard (Clipboard API with a
  `<textarea>` fallback) and `SpeechButton` playback. Empty string (model
  could not ground one) hides the section — never a fabricated fallback.
- **C — Corrections**: per-dimension status chips (grammar/vocabulary/
  naturalness/tone, structure/completeness/trade-offs) plus
  `evaluation.language.issues[]`, each with original → corrected, category,
  English explanation and Persian explanation.
- **D — Technical Explanation**: `evaluation.technicalExplanation`, Persian,
  inside a collapsible `<details>`.
- **E — Technical Vocabulary**: `evaluation.vocabulary[]`
  (`term`/`meaningPersian`/`contextPersian`/`example`), each entry rendered as
  `<p dir="ltr" lang="en">{{ term.term }}</p>` — the exact markup pattern the
  app-wide `GlobalVocabularyLookup.vue` (mounted once in `App.vue`, listens
  document-wide for selection/tap events on `lang="en"` text inside
  `p/li/article`) picks up automatically. No per-component opt-in needed;
  confirmed by reading the component's selector logic, not assumed from the
  pattern alone.

## 2. Permanent history (`src/stores/labAnswerHistory.ts`,
   `src/views/EngineeringLabAttemptsView.vue`)

- Versioned persistence via the shared `createVersionedRepository`
  (`STORAGE_KEY = 'english-upgrade-lab-answer-history'`, `STORAGE_VERSION = 1`).
  Same migration pattern as every other store in the app — no competing
  persistence system introduced.
- `addSubmission()` appends; `addEvaluation()` appends to that submission's
  own `evaluations[]`. Neither ever overwrites a prior entry. Each submission
  snapshots its own task title/prompt (bilingual) at submission time, so
  history reads correctly even if the underlying content changes later.
- `EngineeringLabAttemptsView.vue` ("My Lab Attempts — تاریخچه پاسخ‌های من",
  route `/engineering-lab/attempts`) lists every submission across every task,
  newest first, each expandable to the full A–E recap via the same
  `LabAnswerFeedback` component, `can-retry="false"` (read-only history, never
  re-scored).
- Wired into submission flows in both `EngineeringLabModuleView.vue` and
  `EngineeringLabDailyView.vue`: `addSubmission` → `addEvaluation` runs right
  after a successful AI response. On failure
  (`result.source !== 'ai'`), neither is called — the learner's text stays in
  the textarea and nothing is recorded, per the code's own comment: "Nothing
  recorded, nothing fabricated, text stays in the box."
- Reachable from the main Engineering Lab page (`EngineeringLabView.vue`) via
  a dedicated "My Lab Attempts" card, and from the router
  (`name: 'engineering-lab-attempts'`).

## 3. Backend contract (`ai-service/prompts.mjs`, `ai-service/validation.mjs`)

- `buildLabAnswerPrompt` (prompt version `lab-answer-v2`) explicitly asks for
  `completeAnswer`, `technicalExplanation`, `vocabulary` alongside the
  original three-axis evaluation (technical / language / communication).
- `validateLabAnswerResponse` enforces anti-fabrication rules already in
  place before this task: a `wrong` claim or `language.issues` entry is kept
  only if it quotes a substring of the learner's actual answer
  (`quotesAnswer()`); a technical verdict is only ever recorded when
  `ctx.hasFacts` is true (author-verified facts exist for that task) —
  otherwise it is forced to `'cannot-judge'`. `completeAnswer`/
  `technicalExplanation`/`vocabulary` are optional-at-the-wire and never
  synthesized server-side if the model didn't provide them.
- `ai-service/server.test.mjs` already carries 11 dedicated `lab-answer:`
  tests covering exactly the redesign's rule 4 ("never invent technical
  claims"): fabricated mistakes dropped, no verdict without facts, negative
  verdicts with no surviving evidence reconciled to `cannot-judge`, low
  confidence surfaced for human checking, older evaluations (pre-dating the
  `completeAnswer`/`technicalExplanation`/`vocabulary` fields) still validate.

## 4. Verification performed this pass

- `npx vue-tsc -b` — clean.
- `npx vitest run` — 126 files, 1326 tests, all pass.
- `npm run build` — succeeds.
- `npm run test:ai` — 139 tests, 0 failures (includes the 11 lab-answer
  tests above).
- Real-browser verification (headless Chromium, 390×844 mobile viewport,
  against the project's own already-running dev server on :5173, network
  route to `lab-evaluate-answer` intercepted with a canned response so no
  live AI-service port was touched):
  - Submitted an answer on `/engineering-lab/daily`; got back sections A–E
    exactly as specified, including the "YOUR ANSWER … never changed, never
    replaced" caption, a separate "complete correct answer" card with Copy,
    corrections with original→corrected and Persian why, collapsible
    Persian technical explanation, and vocabulary terms with Persian
    meaning/context/example.
  - Reloaded the page: the daily-task view correctly resets to a fresh input
    (by design — it is the task view, not the history view) while "Done for
    today" and the streak counter persisted.
  - Navigated to `/engineering-lab/attempts`: the submission was listed with
    attempt number and timestamp; expanding it showed the full A–E recap.
  - Reloaded `/engineering-lab/attempts` directly: the attempt was still
    there, confirming survival across refresh and navigation via
    `localStorage`.
  - One bug surfaced during this check, in my own test fixture, not the
    product: `isLabAnswerEvaluation()` (`src/services/labAnswerEvaluation.ts`)
    correctly requires `schemaVersion === 'lab-answer-v1'` (a response-shape
    version, distinct from the unrelated `lab-answer-v2` *prompt* version). My
    first canned response used the wrong constant and was correctly rejected
    client-side with "Your answer could not be reviewed. Nothing was
    recorded, and your text is still here." — which is itself a live
    demonstration that AI-response failures do not destroy submitted answers.
    Fixed the fixture, not the app, and re-verified.

## 5. Gaps found

None against the task's stated acceptance criteria. The one thing not
independently re-verified is the Persian-copy/locale-key completeness check
(`lab.fb.*`, `lab.attempts.*` keys) beyond what the existing passing test
suite already covers — the project's own copy-audit test already fails the
build if a static string is missing its Persian entry, and that suite is
green.
