# Software Engineering Lab — QA Report

Date: 2026-12-02. Every number below is a run, not an estimate.

## Automated suites

```
vitest        1176 passed / 1176   failed 0   (106 files)
test:ai         71 passed /   71   failed 0
vue-tsc       clean
npm run build ok
check:content 8 errors, 893 warnings — all pre-existing, none from Lab content
```

The 8 `example-template-repeated` errors and the `cloze-unreachable` warnings predate this work and come from the existing vocabulary data. The Lab added no new errors.

## End-to-end journey — 40/40

One learner, one browser session, state carried across phases via a storage-state file. The gateway ran for real with a stubbed provider, so every request went through the actual validators.

| Phase | Checks | Result |
|---|---|---|
| Simulation (`api-incident`, all 4 steps) | 9 | pass |
| Interview (`interview-senior-backend`, hint then 2 steps) | 6 | pass |
| Prompt Workshop (`laravel-endpoint`) | 6 | pass |
| Daily Challenge (`compare-choices`) | 8 | pass |
| Profile | 11 | pass |

Assertions read **stored state**, not the screen, wherever a claim was about what got recorded.

What it proved:

- Four simulation steps → four `objective:` keys + separate `concept:` evidence, all independent, all `application`.
- A revealed hint made that step **not independent**; the next step independent again.
- The Workshop wrote 7 items for 7 judged dimensions and **0** for the `cannot-judge` one.
- The daily challenge marked done, started the streak at 1, and said plainly that a redo will not count twice.
- The profile showed Professional communication and Prompt engineering `established`, **Speaking "Not assessed"** after an all-typed journey, and concept ladders with the top level lit and lower levels dark.

## Per-stage browser QA

Desktop EN (1280×900) + mobile FA (390×800), real gateway, stubbed provider.

| Stage | Checks | Result |
|---|---|---|
| 4 — Simulations | 40 | pass |
| 5 — Prompt Workshop | 56 | pass |
| 6 — Interviews + Daily | 48 | pass |

Every stage also asserted: no horizontal overflow at 390 px, no console or page errors, Persian digits throughout the Persian UI.

## Defects found and fixed

All of these were found by testing, not by reading the code.

| # | Stage | Defect | Severity |
|---|---|---|---|
| 1 | 4 | Lab home rendered the empty state before scenarios, so simulations were invisible | blocking |
| 2 | 4 | Persian UI printed Latin digits ("بخش 2 از 4") unlike the rest of the app | correctness |
| 3 | 4 | **A negative technical verdict survived even when every claim backing it was dropped as fabricated** — recording a failure against the learner on evidence that had been discarded | honesty |
| 4 | 4 | Scenario validation was unreachable when the module manifest was absent; three tests had been passing vacuously | test integrity |
| 5 | 5 | Wire type `id: string` vs domain `PromptDimensionId` could write orphan ledger keys | correctness |
| 6 | 6 | Planned interviews were filtered out before the kind split, so the 8-type roadmap rendered as one row | visible |
| 7 | 6 | Every scenario row repeated its section's description as its subtitle | copy |
| 8 | 7 | **Dimension targets matched the evidence mode exactly**, so `application` work counted nothing toward a `production` target — a learner who finished 4 simulation steps and 2 interview steps read as "0 shown · 7 attempted" | honesty |

Defects 3 and 8 are the two that mattered: both would have shown the learner a claim the system could not support.

Three test-harness bugs were also corrected rather than worked around: a stale Persian assertion, a selector that matched the sidebar instead of the page, and a stub that put `naturalVersion` under `language` when the lab schema has it at the top level. The gateway was right to reject that stub.

## What is NOT covered

Stated plainly, because a QA report that only lists passes is not a QA report.

- **No real provider was called.** Every run used a stubbed provider. The honesty rules are enforced server-side and were exercised, but no claim is made here about any specific model's behaviour.
- **Four teaching modules are `status: 'planned'`** and unreachable, pending Persian gloss review (`SOFTWARE_ENGINEERING_LAB_GLOSS_REVIEW.csv`). The Lab currently ships simulations, one interview, the Workshop and the daily challenge — no lesson content.
- **25 technical facts are unreviewed** (`SOFTWARE_ENGINEERING_LAB_FACTS_REVIEW.csv`). They are the rubric the gateway judges against, so an unreviewed fact is a wrong rubric.
- **Voice input was not exercised end-to-end** — the browser speech API is not available in headless Chromium. The *code path* is covered by unit tests (a typed turn never counts as speaking; editing a transcript by hand reverts it to text), and the profile check confirms Speaking stays unassessed after a typed journey. But no real speech was recognised in any run.
- **No accessibility audit** beyond keyboard-reachable controls, ARIA labels on inputs, and `role="status"`/`role="alert"` on live regions. No screen-reader pass was done.
- **Prompt Workshop feedback is not persisted** — a reload keeps the attempt history and the unlocked reference, but loses the last feedback panel. The evidence survives in the ledger.
- **Single-session only.** No test covers two devices, or the ledger growing past its prune threshold.

## Preserved functionality

The Lab is additive. Changes to existing files were confined to: one line in `types/evidence.ts` (a new `ItemKind`), one helper in `evidenceBridge.ts`, one call in `contentValidation.ts`, two lines in `locale.ts`, new routes and titles, one sidebar entry, and one `modes.ts` path. The full suite of 1176 tests — the great majority of which predate this work — passes.
