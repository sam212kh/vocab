# Prompt Engineering Curriculum

Track D of the Lab, plus the Prompt Workshop (Phase 3).

## The claim this curriculum makes

Prompting is **requirement communication**. An instruction an agent can act on safely is the same instruction a competent junior engineer could act on safely: it states the outcome, supplies the context the reader cannot guess, names what must not change, and says how the result will be checked.

That claim has a consequence the evaluator enforces: **no credit for vocabulary.** A prompt that says "you are an expert senior architect, think step by step" and nothing else scores `missing` on almost every dimension. A short prompt that an agent could act on beats a long one it could not.

## The ten dimensions

Each is a question about whether another party could act, never about whether a phrase is present.

| id | Question |
|---|---|
| `goal` | Could a reader build the wrong thing from this? |
| `context` | Is the background a reader would otherwise guess (stack, versions, existing patterns, current state) actually supplied? |
| `specificity` | Are requirements concrete, or do they lean on "better", "clean", "fast"? |
| `constraints` | Is it clear what must NOT change? |
| `acceptance` | Is "done" checkable by someone other than the author? |
| `scope` | Is the work bounded enough to finish and to review? |
| `format` | Is the shape of the expected result stated, where shape matters? |
| `examples` | Where the requirement is hard to state abstractly, is an example given? |
| `edge-cases` | Are failure modes, empty states and exceptional inputs named? |
| `verification` | Does the author say how they will check the result, rather than accepting it? |

A challenge declares which dimensions apply to it. A dimension that cannot apply is **never scored** — validation rejects a challenge that names an unknown one, because the gateway would silently drop it and the learner would be judged on nothing.

## The five tiers

Every ladder shows the same task instructed five ways. The learner sees the ladder only after submitting.

| Tier | What it adds |
|---|---|
| `vague` | — the baseline. Every decision that matters is left to the reader. |
| `structured` | The goal and the shape of the result. |
| `context-rich` | The codebase facts the reader cannot guess. |
| `specified` | What must not change, and a checkable definition of done. |
| `agent-workflow` | Review points before and after the edit: plan first, diff and tests after. |

The ladder is the teaching device for "prompting is not keywords": nothing is added between rungs except *information a reader needed*.

## Write-first, enforced

The reference prompt and the ladder are **locked until the learner has submitted at least one prompt**, because reading a good prompt and then writing teaches recognition, not production.

Enforcement is structural, not a convention:

- `referenceUnlocked()` is the single gate; the locked content is not rendered, so it is not in the DOM to be read.
- A draft does not unlock it. Only a submission that was actually reviewed does — a failed gateway call leaves the lock closed.
- Corrupt or hand-edited storage is sanitised to "no submissions yet": the fallback is that the learner still writes first.
- Revealing is one-way and recorded. After it, attempts are still recorded but **never counted as independent**.

## Challenges

| Challenge | Level | Dimensions judged | Status |
|---|---|---|---|
| Create a Laravel API endpoint | Foundation | goal, context, specificity, constraints, acceptance, scope, format, verification | live, with full 5-tier ladder |
| Investigate a failing test | Practitioner | goal, context, specificity, constraints, scope, verification, edge-cases | live |
| Refactor a service without changing behaviour | Practitioner | goal, context, constraints, acceptance, scope, verification, edge-cases | live |
| Optimize a slow SQL query | Practitioner | goal, context, specificity, constraints, acceptance, verification, edge-cases | live |
| Audit a repository | Advanced | — | planned |
| Implement a feature with strict acceptance criteria | Advanced | — | planned |
| Write tests before implementation | Advanced | — | planned |

Each live challenge teaches one failure mode of delegation, not just one task:

- **Laravel endpoint** — an agent will invent the auth rule if you do not state it.
- **Failing test** — "make the test pass" is the wrong goal; the instruction has to forbid repair before diagnosis.
- **Safe refactor** — untested code cannot be refactored safely, so the prompt must order the work: characterisation tests first.
- **Slow query** — asking for a prediction before the fix exposes whether the reasoning is real or improvised afterwards.

## What the evaluator may and may not say

`POST /api/ai/evaluate-prompt`, prompt version `prompt-eval-v1`, temperature 0.2.

The gateway enforces four things rather than trusting the model:

1. **Only the asked dimensions are returned.** A dimension the model volunteered uninvited is dropped.
2. **`met` and `partly` must quote the learner.** A quote that does not appear in their prompt downgrades the verdict to `cannot-judge` and clears the quote — the model was praising text that does not exist.
3. **A skipped dimension defaults to `cannot-judge`, never to a pass.** Silence is not approval.
4. **`needsHumanCheck`** is set when fewer than half the asked dimensions could be anchored, and the UI says so.

The reference prompt is **never sent to the model**, so the learner is not graded against a hidden model answer — only against whether their own instruction communicates its requirement.

## Evidence

One ledger item per judged dimension: `objective:prompt-workshop/<challengeId>#<dimensionId>`, mode `production`, skill `writing`.

- `cannot-judge` writes **nothing** — neither a pass nor a failure.
- `partly` is recorded as not-ok: half a requirement is a requirement an agent can misread.
- After reveal, `independent: false`.

These keys feed the `prompt-engineering` Lab dimension. As everywhere else, `established` needs three independent verified demonstrations and a ≥50% ratio — one good prompt is `emerging`.

## Track D teaching modules

The 20 Track D modules listed in the curriculum plan remain **planned**. The Workshop ships the practice half of Track D; the teaching half (explicit lessons on context engineering, structured outputs, tool calling, injection awareness) is authored content that has not been written yet, and is not shown as live.

## Verified (Stage 5 QA)

Desktop EN + mobile FA against the real gateway with a stubbed provider — 56/56 checks. Specifically verified, in stored state rather than by appearance:

- Locked content is absent from the DOM before submission; a draft does not unlock it; no reveal button exists yet.
- Seven evidence items written for seven judged dimensions; **nothing** for the `cannot-judge` one.
- A `missing` dimension recorded with `ok: false`; the first attempt `independent: true`, the post-reveal attempt `independent: false`.
- The learner's own words quoted back in the feedback.
- State survives reload; earlier versions kept.

Full suites at the end of Stage 5: **1126 vitest passed, 71 gateway tests passed, `vue-tsc` clean, build ok, `check:content` no new errors.**

## Known gap

The evaluation itself is not persisted: after a reload the learner sees their attempt history and the unlocked reference, but not the last feedback panel. The evidence is in the ledger, so nothing is lost from progress — only the on-screen explanation. Worth fixing if learners ask for it; not worth duplicating model output into storage pre-emptively.
