# Engineering Simulation — Scenario Design

Phase 2 of the Lab. Five scenarios ship live in `public/data/engineering-lab/scenarios/`.

## What a simulation is

A short, multi-step conversation with one AI character who stays in role. The learner is the engineer. The character reacts to **what the learner actually wrote** — it does not read from a script, and it does not grade.

Core rule: **the conversation cannot stall and cannot run forever.** Every step has `maxTurns`. The step ends when the objective is met, or when the turn budget runs out — and running out is recorded honestly as *not reached*, never papered over.

## Step model

| Field | Purpose |
|---|---|
| `objective` / `objectivePersian` | What the learner must achieve in this step. Shown pinned above the conversation, in both languages. |
| `aiOpening` | The in-character line that opens the step. |
| `expects` | `clarify · hypothesis · investigate · solution · respond-objection · explain · compare` — steers the character's behaviour, never a score. |
| `maxTurns` | Hard budget. On exhaustion the step moves on and lands in `incompleteSteps`. |
| `audience` | Who the learner is addressing. Tone and depth are judged against *this*, not an expert default. |
| `snippet` | Code or log the learner must react to. |
| `conceptIds` | Which author-verified concepts apply. **No concept → no technical judgement.** |
| `hint` / `hintPersian` | On request only. Using it marks the step assisted; it can never count as unaided. |

## The five scenarios

| # | id | AI role | Steps | What it trains |
|---|---|---|---|---|
| 1 | `api-incident` | teammate → manager | 4 | Narrow a problem down before proposing a fix; then defend the fix *including its cost* to a busy manager. |
| 2 | `code-review` | author of the change | 3 | Name a defect, justify why it matters in production (the author pushes back with "tests pass"), propose a concrete fix. Step 1 carries a real code snippet. |
| 3 | `architecture-debate` | engineering manager | 3 | Compare modular monolith vs microservices on concrete dimensions, state the trade-off *against your own preference*, and commit to a recommendation when told not to hedge. |
| 4 | `agent-instruction` | AI coding agent | 3 | Specify a task an agent can act on safely, then refuse to accept "all tests pass" as proof the requirement was met. |
| 5 | `incident-comms` | teammate / manager / PM / client | 4 | **One incident, four audiences.** Same facts, four registers. Each step sets a different `audience`; changing the facts to suit the listener is the failure mode being trained against. |

## How technical accuracy is judged

Each scenario declares `concepts[]` with author-verified `facts[]`. Those facts are the **only** rubric.

The gateway (`POST /api/ai/lab-scenario-turn`) enforces three things the model cannot talk its way around:

1. **No facts supplied → verdict forced to `cannot-judge`.** A step without `conceptIds` never produces a technical verdict, however confident the model sounds.
2. **Every claim must quote the learner.** A `wrong` claim whose text does not appear in the learner's own words is dropped before the response leaves the server.
3. **A negative verdict with nothing left behind it becomes `cannot-judge`.** If every claim was dropped as fabricated, the verdict has no evidence and is not recorded as a failure against the learner. (Found during Stage 4 browser QA; `partly` still stands when a genuine omission backs it.)

The character still replies normally when the verdict is withdrawn — honesty about judgement never breaks the conversation.

## What reaches the evidence ledger

Per completed step, written as **separate** items — never merged into one score:

| Axis | Key | Mode | Counts as independent? |
|---|---|---|---|
| Communication | `objective:engineering-lab/scenario/<id>#<step>` | `application` | Only if the hint was not used |
| Technical | `concept:<conceptId>` | `application` | Only on a `correct` verdict with facts present |
| Language | `lex:…` for target expressions used | `production` | As produced |

`cannot-judge` writes **no technical evidence at all**. A typed turn is never speaking evidence; a voice turn edited by hand reverts to text.

## Verified in the browser (Stage 4 QA)

Desktop EN + mobile FA, against the real gateway with a stubbed provider — 40/40 checks:

- Character opens first; goal and remaining turn budget pinned above the conversation.
- `objective-met` advances and pushes the next step's opening line.
- Turn exhaustion advances too, and says so: *"Out of turns for that part, so it moved on. It is recorded as not reached."*
- A step with no facts shows **no** technical pushback; a fact-backed step quotes the learner's own sentence back.
- Hint use is recorded as *not independent* in the ledger (verified in stored JSON, not inferred from the UI).
- Transcript survives reload and resumes mid-scenario.
- No horizontal overflow at 390 px; no console or page errors; Persian digits throughout the Persian UI.

## Open items

- The 25 technical facts are awaiting review in `docs/SOFTWARE_ENGINEERING_LAB_FACTS_REVIEW.csv`. They are the rubric, so an unreviewed fact is a wrong rubric.
- Scenarios 6–9 (SQL vs NoSQL, sync vs async, Redis vs DB cache, REST vs GraphQL) stay planned.
