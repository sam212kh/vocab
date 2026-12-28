# Engineering Communication — Assessment & Evidence

How the Lab decides what a learner can do, and what it refuses to claim.

## The one rule everything else follows

**Progress is evidence, not completion.** Finishing a module, opening a scenario, or reading a model answer changes nothing in the profile. Only work the learner produced, unaided, and that was actually checked, counts.

The practical consequence: a learner can click through every screen in the Lab and the profile will still say *Not assessed* for every dimension. That is the correct answer, not a bug.

## Five kinds of evidence

Every write to the ledger is one of these. The flags are what separate them — `independent` and `verified` are not decoration.

| # | Kind | Ledger shape | Counts toward a stage? |
|---|---|---|---|
| 1 | **Exposure** | `mode: 'view'`, `ok: null` | No. Seeing a phrase is not knowing it. |
| 2 | **Assisted success** | `independent: false` | No. Recorded in full, shown to the learner, never counted. Written when a hint was revealed, a sentence frame was used, or the Workshop reference prompt had already been seen. |
| 3 | **Unverified success** | `verified: false` | No. A self-check checklist is the learner marking their own work. |
| 4 | **Independent verified success** | `independent: true, verified: true, ok: true` | **Yes.** The only kind that does. |
| 5 | **Withheld judgement** | nothing written | Nothing. `cannot-judge` writes no evidence — not a pass, not a failure. |

Kind 5 is the one most systems get wrong. When the gateway cannot anchor a claim in the learner's own words, the honest record is *silence*, not a negative mark.

## Three axes, never merged

One answer produces up to three **separate** ledger items:

| Axis | Key prefix | What it means |
|---|---|---|
| Technical correctness | `concept:` | Judged only against author-verified `facts`. |
| Language quality | `lex:` + writing/speaking performance | Grammar and phrasing. |
| Communication | `objective:` | Structure, completeness, whether the trade-off was named. |

Fluent English that misses the point is not a technical pass. A correct point in broken English is not a language pass. The gateway prompt says this explicitly, and the UI renders the three in separate blocks so a strong one cannot visually absorb a weak one.

## What the gateway refuses to say

Enforced server-side, in `validation.mjs`, not left to the model:

1. **No author-verified facts → no technical verdict.** Forced to `cannot-judge`, however confident the model sounded.
2. **Every claim must quote the learner.** A `wrong` claim, or a prompt-dimension `met`/`partly`, whose text does not appear in the learner's answer is dropped before the response leaves the server.
3. **A negative verdict with nothing left behind it becomes `cannot-judge`.** If every supporting claim was dropped as fabricated, the verdict has no evidence and must not be recorded as a failure against the learner.
4. **A skipped dimension defaults to `cannot-judge`, never to a pass.** Silence is not approval.
5. **`needsHumanCheck`** when confidence is low or fewer than half the asked dimensions could be anchored — and the UI says so in words.

## The nine dimensions

Derived in `labProfile.ts` + `labDimensions.ts`. Nothing is stored; the profile is recomputed from the ledger each time it is opened.

| Dimension | Minimum mode to count | Evidenced by |
|---|---|---|
| Everyday English | `recall` | non-technical lesson expressions |
| Professional communication | `production` | lesson objectives, scenario and interview steps, daily tasks |
| Technical vocabulary | `recognition` | technical-track lesson expressions |
| Technical explanation | `production` | lesson and scenario concepts |
| Speaking | `production` | the same items — but only attempts whose `skill` was `speaking` |
| Listening | `recognition` | lessons that actually have a dialogue |
| Writing | `production` | Slack-message tasks, prompt work |
| Prompt engineering | `production` | Workshop dimensions, including daily prompt items |
| Working with AI agents | `application` | the agent-instruction scenario |

**The target is a floor, not an exact match.** Evidence at a harder mode counts toward an easier target — defending a decision under challenge (`application`) is not a failure to explain something unprompted (`production`). *(This was a real bug, found by the end-to-end walk: the match was exact, so a learner who completed four simulation steps and two interview steps read as "0 shown · 7 attempted". Fixed, with tests both ways.)*

**Speaking and writing filter by skill, not by item.** The same scenario step can evidence either, depending on whether the learner spoke or typed. A fully typed journey leaves Speaking at *Not assessed* — verified end-to-end.

### Status thresholds

- `unknown` — no independent verified evidence. Displayed as **"Not assessed"**, with the line *"You have not produced independent, checked work here yet. That is not the same as doing it badly."*
- `emerging` — shown once or twice.
- `established` — at least **three** independent verified demonstrations **and** a ≥50% ratio against items attempted. One lucky success is never `established`.

A dimension with no content mapped to it is labelled **"No content for this yet"** — a gap in the curriculum, named rather than blamed on the learner.

## The five-level concept ladder

Per technical concept, each level carries **its own** evidence:

| Level | Evidenced by |
|---|---|
| Understands it | `concept:` at recognition or recall |
| Knows the terms | `lex:` of that concept's expressions, at recognition |
| Explains with help | `concept:` production, assisted |
| Explains unaided | `concept:` production, independent |
| Defends a decision | `concept:` application, independent |

**A higher level never back-fills a lower one.** Defending a decision does not prove the learner recognises the terminology — that was simply never observed. This is the one place where the mode match stays exact, deliberately, and it is covered by a test named for it.

## Verified end-to-end

A single learner walked the whole Lab in one browser session, state carried across phases — simulation → interview → prompt workshop → daily challenge → profile. **40/40 checks passed**, every assertion read from stored state rather than from the screen:

- Four simulation steps wrote four `objective:` keys plus separate `concept:` evidence, all independent, all at `application`.
- Revealing a hint on interview step 1 recorded that step as **not independent**; step 2 was independent again.
- The Workshop wrote seven items for seven judged dimensions and **nothing** for the one returned `cannot-judge`.
- The daily challenge started the streak at 1 and recorded it against the local calendar day.
- The profile showed Professional communication and Prompt engineering as `established`, **Speaking as Not assessed** after an all-typed journey, and the concept ladders with `defends-decision` lit but `knows-the-terms` dark.

## What this assessment does not claim

- It does not produce a CEFR level, a score, or a percentage.
- It does not compare the learner to anyone else.
- It does not infer one dimension from another.
- It does not treat the model's judgement as fact: every technical verdict is labelled in the UI as coming from a model that can be wrong.
