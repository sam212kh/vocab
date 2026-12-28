# Software Engineering & AI Communication Lab — Curriculum Plan

Status legend: **S** = in the first vertical slice (fully authored, `status:'live'`). **P** = planned, registered in the manifest as `status:'planned'`: hidden from learners and excluded from progress until fully authored and validated. Nothing is shown half-built.

## Lesson shape (every live module)

1. **Teach** — goal, why it matters, 6–10 essential expressions (English, all verified Persian senses, context, natural examples, English + Persian audio, save-to-Hard-Words).
2. **Check** — recognition, then recall exercises (existing Exercise types). Only after teaching.
3. **Listen** — short dialogue with TTS, comprehension item.
4. **Speak/Write (guided)** — model sentence frames. Evidence recorded as *assisted*.
5. **Produce (independent)** — own sentence/answer, no frames; AI-evaluated on separate technical / language / communication axes.
6. **Apply** — role-play or scenario step with an unscripted follow-up.
7. **Review** — feedback summary, improved version, retry, weak expressions queued to Hard Words.

Completion = all steps attempted. **Progress = evidence** (independent verified production/application), never completion.

## Track A — Professional English Communication (15 modules)

| # | Module | Status | Key communicative targets |
|---|---|---|---|
| 1 | Introducing Yourself as a Software Engineer | S | role, stack, years, current focus, 30-second intro |
| 2 | Explaining Your Technical Experience | S | past achievements, scope/impact, "I led / contributed to" |
| 3 | Daily Stand-up Meetings | S | yesterday/today/blockers, concise status |
| 4 | Sprint Planning | P | scope, capacity, commitments |
| 5 | Task Estimation | P | ranges, uncertainty, assumptions |
| 6 | Asking Technical Questions | P | clarify, narrow down, provide context |
| 7 | Explaining Technical Problems | P | symptom → cause → impact |
| 8 | Reporting Bugs | P | steps, expected vs actual, environment |
| 9 | Discussing Deadlines | P | feasibility, risk, negotiation |
| 10 | Giving and Receiving Feedback | P | soften, specify, accept |
| 11 | Disagreeing Professionally | P | "I would approach this differently" |
| 12 | Explaining Delays | P | cause, recovery plan |
| 13 | Communicating with Product Managers | P | trade-offs in product terms |
| 14 | Communicating with Clients | P | non-jargon, expectation setting |
| 15 | Writing Professional Messages and Emails | P | Slack/email register; uses `/evaluate-writing` |

Seed expressions (from the brief, to be verified/glossed): *Let me clarify that · From an architectural perspective… · There is a trade-off here · We should investigate the root cause · I would approach this differently · The main bottleneck appears to be… · We need to make this backward-compatible · Let's break this task down · I need more context before making a decision.*

## Track B — Technical Communication (20 modules)

Goal per module: **explain → compare alternatives → state trade-offs → answer a follow-up → defend a decision**. Each module has a `LabConcept` with author-verified `facts` used as the technical rubric.

| # | Module | Status | | # | Module | Status |
|---|---|---|---|---|---|---|
| 1 | Explaining an API | S | | 11 | Event-Driven Architecture | P |
| 2 | Explaining Database Design | P | | 12 | Queues and Background Jobs | P |
| 3 | SQL Queries and Indexing | S | | 13 | Redis and Caching | P |
| 4 | REST and GraphQL | P | | 14 | Docker and Deployment | P |
| 5 | Laravel Architecture | P | | 15 | Performance Optimization | P |
| 6 | Object-Oriented Programming | P | | 16 | Debugging and Troubleshooting | P |
| 7 | SOLID Principles | P | | 17 | Security Issues | P |
| 8 | Design Patterns | P | | 18 | System Design | P |
| 9 | Modular Monoliths | P | | 19 | Architecture Decision Records | P |
| 10 | Microservices | P | | 20 | Technical Debt and Refactoring | P |

Slice rationale: API and SQL/indexing are needed by Scenario 1 (API performance incident). Modular-monolith vs microservices (9/10) is promoted into the slice **only as Scenario 3**, not as full modules.

## Track C — Engineering Interviews (8 interview types)

Each interview = scripted ladder: question → learner answer → follow-up → clarification request → challenge/disagreement → feedback → improved answer → retry. Evaluated on three separate axes plus trade-off ability.

Built on the **same engine as the simulations** — `labSimulation.ts` and `/api/ai/lab-scenario-turn`, with `kind: 'interview'` in the scenario manifest. Track C adds content and extra validation, not a second engine.

All eight types are registered and **shown to the learner as a roadmap**: the seven unwritten ones appear greyed, marked "Not written yet", and carry no file so they cannot be opened. Hiding them would have made the list look arbitrarily short.

| Interview | Status |
|---|---|
| Senior Backend Engineer | S — live, 5-step ladder |
| PHP/Laravel Developer | P |
| Software Architect | P |
| System Design | P |
| Database and Performance | P |
| Problem Solving | P |
| Behavioral Interviews | P (builds on existing `data/career/behavioral.json` STAR content, reused not duplicated) |
| Remote Engineering Team | P (builds on existing `data/career/remote.json`) |

Validation refuses to call something an interview unless it earns the name: `interview-no-clarify`, `interview-no-challenge` and `interview-no-tradeoff` reject a ladder that never asks the candidate to clarify, never disagrees, or never asks for a trade-off. `interview-tradeoff-facts` rejects a trade-off step with no verified facts behind it, since trade-off ability would then never be judged.

The live ladder: **question → follow-up → clarification → challenge → trade-off.** The clarification step exists to train one specific thing — being asked to clarify is not being told you are wrong, and the objective is to restate a correct point more precisely rather than abandon it under pressure.

## Track D — AI Prompt Engineering (20 modules)

Taught as requirement communication, not keywords. Each module contrasts five prompt tiers on the same task: **vague → well-structured → context-rich → specification with acceptance criteria → iterative agent workflow**.

| # | Module | Status | | # | Module | Status |
|---|---|---|---|---|---|---|
| 1 | How LLMs Interpret Instructions | S | | 11 | Structured Outputs | P |
| 2 | Writing Clear Instructions | S | | 12 | Tool Calling | P |
| 3 | Context Engineering | S | | 13 | Retrieval-Augmented Generation | P |
| 4 | Role and Task Definition | P | | 14 | AI Agents | P |
| 5 | Constraints and Requirements | S | | 15 | MCP Concepts and Workflows | P |
| 6 | Output Format Specification | P | | 16 | Evaluating AI Responses | P |
| 7 | Examples and Few-Shot Prompting | P | | 17 | Hallucination Detection | P |
| 8 | Breaking Large Tasks into Smaller Tasks | P | | 18 | Security and Prompt Injection Awareness | P |
| 9 | Multi-Step Workflows | P | | 19 | Building Reusable Prompt Templates | P |
| 10 | Prompt Iteration and Refinement | P | | 20 | Prompting for Software Development | P |

Detail in `PROMPT_ENGINEERING_CURRICULUM.md`.

**Correction after Stage 5:** the teaching modules above are **all planned**, not S. Stage 5 shipped the *practice* half of Track D — the Prompt Workshop with four live challenges and the five-tier ladder — not the lessons. The table's S marks were a plan, and the plan changed: the Workshop turned out to carry the teaching load for tiers and dimensions, so authoring four parallel lessons would have duplicated it. Lessons stay planned until there is content they add.

## Track E — AI-Assisted Software Development (15 workflows)

Tool-independent (applies to ChatGPT, Claude, Cursor, Copilot, agents): no provider name appears in lesson logic. Every workflow ends with a **verification step** the learner must describe (run tests, read the diff, check edge cases, security review); accepting output without one is marked as a gap.

| Workflow | Status |
|---|---|
| Understanding an unfamiliar codebase | S |
| Reviewing AI-generated code | S |
| Bug investigation | P |
| Writing implementation plans | P |
| Repository auditing | P |
| Feature development | P |
| Refactoring | P |
| Unit and integration testing | P |
| Code review | P |
| Security review | P |
| Documentation generation | P |
| Database migrations | P |
| API implementation | P |
| Debugging failed tests | P |
| Breaking large tasks into safe phases | P |

## Simulations (Phase 2) — slice

| # | Scenario | Status | Roles / audiences |
|---|---|---|---|
| 1 | API Performance Incident | S | AI = teammate then engineering manager |
| 2 | Code Review | S | AI = author of the change; snippet in step |
| 3 | Architecture Discussion (modular monolith vs microservices; others P: SQL vs NoSQL, sync vs async, Redis vs DB cache, REST vs GraphQL) | S (1 of 5 comparisons) | AI challenges reasoning |
| 4 | AI Agent Instruction | S | evaluated by the Prompt Workshop evaluator |
| 5 | Production Incident Communication | S | engineering team / technical manager / product manager / non-technical client, same facts |

## Prompt Workshop challenges (Phase 3)

Learner writes first; the recommended prompt is locked until a submission exists. Difficulty: Foundation → Practitioner → Advanced.

| Challenge | Level | Status |
|---|---|---|
| Create a Laravel API endpoint | Foundation | S |
| Investigate a failing test | Practitioner | S |
| Refactor a service without changing behavior | Practitioner | S |
| Optimize a slow SQL query | Practitioner | S |
| Audit a repository | Advanced | P |
| Implement a feature with strict acceptance criteria | Advanced | P |
| Write tests before implementation | Advanced | P |

## Daily Engineering Challenge pool (Phase 7)

Types: explain a concept · answer a teammate's question · write a Slack message · review a small snippet · improve a weak prompt · explain a production bug · compare two architecture choices. **Shipped: 14 items, 2 per type, 5–9 minutes each.**

No new gateway endpoint. Each kind routes to an evaluator that already exists:

| Kind | Evaluator | Rubric it carries |
|---|---|---|
| explain-concept, answer-question, review-snippet, compare-choices | `/api/ai/lab-evaluate-answer` | author-verified `concept.facts` |
| slack-message, explain-bug | `/api/ai/lab-evaluate-answer` | `audience` — these are judged on register |
| improve-prompt | `/api/ai/evaluate-prompt` | dimensions borrowed from a named Workshop challenge |

Validation (`daily-concept`, `daily-audience`, `daily-prompt-challenge`) rejects an item carrying none of these, because it would be shown to the learner and then silently returned as `cannot-judge`.

Selection rules, all pure and tested:
- **Today's item never changes.** Chosen once, persisted immediately; reloading or failing an evaluation does not reroll it into something easier.
- **Nothing repeats until the pool is exhausted**, so 14 items last 14 days before any cycle restarts.
- **Local calendar day, not UTC** — the learner's "today" is the one on their own clock.
- **Streaks are recomputed, never incremented blindly.** Finishing twice in a day counts once; a missed day resets to 1; a stale streak displays as 0 without erasing the stored record.

## Slice size summary

| Track | Live | Planned |
|---|---|---|
| A | 3 | 12 |
| B | 2 | 18 |
| C | 1 interview (live ladder) | 7 registered, shown as unwritten |
| D | 0 lessons (4 Workshop challenges) | 20 lessons, 3 challenges |
| E | 2 | 13 |
| Scenarios | 5 | 4 further comparisons |
| Prompt challenges | 4 | 3 |
| Daily items | 14 (2 per type) | — |

The engine, UI, gateway, evidence and QA are built for the **whole** curriculum; only content authoring is staged. Adding a module later = a JSON file + validation pass + flipping `status` to `live`.

## Content authoring rules

1. Persian meanings: library words resolved via `getMeanings` at runtime; other phrases only via reviewed authored glosses (see Audit Open Question 1). No machine-generated glosses ship unreviewed.
2. Technical `facts` are short, checkable statements (e.g. what an index trades off), each reviewed before use as a rubric.
3. Examples are realistic engineering situations; no fabricated company/person data.
4. Every module declares objectives with ids (feeds `objectives-index`), `estimatedDuration`, `cefrLevel` range (free-form like existing content), `domainTags:['technical']` or `['business']`.
5. Provider-neutral wording in Tracks D/E.
