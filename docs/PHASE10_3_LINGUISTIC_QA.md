# Phase 10.3 — Independent Linguistic QA & Content Validation

Date: 2026-11-25

## 0. Before reading this: what "previous work" actually means here

This phase's brief asked to inspect `docs/VOCABULARY_AUDIT.md`,
`docs/VOCABULARY_CORRECTIONS.md`, and `docs/CLOZE_QUALITY_AUDIT.md`.
`docs/VOCABULARY_AUDIT.md` **does not exist** in this repository — it's not
being silently skipped, it was never created. The other two exist and were
read. A fourth, directly relevant document that the brief did not name also
exists and was found and read: **`docs/LINGUISTIC_QA_REPORT.md`**, dated the
same day, which is *itself* titled "Independent Linguistic QA Report — Phase
10.3" and already reviewed 124 records with 5 of its own corrections. That
work is real (its corrections — e.g. `persistent`'s self-referential
synonym, `substitute`'s mismatched synonym — were confirmed still present in
the current files) and is treated below as prior work to build on, not
duplicate.

Also discovered mid-session: 9 git commits (115 files) landed between the
previous Cloze-quality pass and this one, including a full replacement of
the Cloze matching engine (`src/services/clozeMatching.ts`, Unicode-aware
phrase matching with an explicit `clozeVariants` field, replacing a literal
`\bheadword\b` regex) and further synonym-placeholder fixes. `hard/batch-07`,
`08`, `09.json` show evidence of being rewritten by two different,
apparently uncoordinated sessions in sequence. This QA evaluated the content
as it exists right now, not any particular version's history.

## 1. Courses reviewed

All 7: English Upgrade, 504 Absolutely Essential Words, English Hard,
English Very Hard, Oxford Word Skills — Elementary, Oxford Word Skills —
Intermediate, Oxford Word Skills — Upper-Intermediate/Advanced.

## 2. Total vocabulary entries

**6,858 words** across the 7 courses (Upgrade 470, Hard 270, Very Hard 270,
504 504, Oxford Elementary 1,958, Oxford Intermediate 1,444, Oxford
Upper-Advanced 1,942).

## 3. Total examples in the datasets

**9,886 examples** (3 per word for Upgrade/Hard/Very Hard/504 = 4,542; 1 per
word for all three Oxford tiers = 5,344).

## 4. Number of examples automatically screened

**All 9,886**, via `npm run validate:content` (the project's deterministic
validator, extended this session — see §9) and `npm run report:cloze` (the
project's own Cloze-reachability report, which simulates the real matching
engine word-for-word).

## 5. Number manually reviewed

**156 words** (≈ 2.3% of the corpus), reviewed end-to-end (every dimension
in §6, not just automated screening) by four independent reviewers, one per
course group. This is a sample, not a census — see §6 for methodology and
do not read any claim below as "every example was checked by a human."

## 6. Sampling methodology

Four separate review passes, each run by a fresh reviewer with explicit
instructions **not** to assume the prior work was correct:

| Reviewer | Scope | Sample size | Method |
| --- | --- | ---: | --- |
| A | English Upgrade (12 files) | 45 | All "mandatory priority" words previously flagged as judgment calls (`commit`, `substitute`, `yield`, `integrity`, `persistent`, several compound/hyphenated headwords) + a stratified sample across all 12 files including the 2 files reported as never needing a rewrite (`batch-03`, `batch-04`, used as a control group) |
| B | 504 (42 files) | 30 | 12 mandatory priority words (previously flagged judgment calls) + 18 systematic words from every 5th lesson file, spanning noun/verb/adjective/adverb |
| C | English Hard + Very Hard (18 files) | 38 | All 20 words whose `pos` field was corrected in the previous phase (highest-risk items) + 18 systematic words, including from the twice-rewritten `hard/batch-07-09.json` |
| D | 3 Oxford tiers (300 files, 5,344 words) | ~40-44 (see note) | 3 mandatory priority checks (previously-fixed Persian translations) + a systematic sample across unit numbers 01/15/30/45/60/75/90/99 in each of the 3 tiers, prioritizing phrasal-verb/multi-word headwords |

**Note on reviewer D's count**: its own report states "sample size: 40" but
its per-tier breakdown (12 Elementary + 12 Intermediate + 19 Upper-Advanced)
sums to 43. This document reports the breakdown sum, not the reviewer's
headline number, and is flagging the discrepancy explicitly — exactly the
kind of self-reported-number mismatch this phase exists to catch, including
in its own reviewers.

**Total reviewed: 156 words** (45 + 30 + 43 + 38, using the reconciled
count above).

Risk-weighting rationale: every word that was part of a prior correction,
pos-fix, or flagged judgment call was included by name (not sampled
randomly), guaranteeing those highest-risk items got checked. Breadth
sampling then filled out coverage across untouched content, different parts
of speech, and all three Oxford CEFR-ish tiers.

## 7. Number approved

**143 / 156** (92%).

## 8. Number corrected

**9**, all fixed in place this session (small targeted edits, not file
rewrites):

| Word | File | Problem |
| --- | --- | --- |
| `challenge` | `504/lesson-09.json` | `pos` said noun; an example used the verb sense |
| `menace` | `504/lesson-10.json` | `pos` said noun; an example used the verb sense |
| `frequent` | `504/lesson-11.json` | `pos` said adjective; an example/miniContext used the verb sense |
| `panic` | `504/lesson-19.json` | `pos` said noun; "Don't panic" is verb |
| `venture` | `504/lesson-26.json` | `pos` said verb; an example/miniContext used the noun sense |
| `amateur` | `504/lesson-08.json` | predicative "looked a bit amateur" isn't a real collocation (that's "amateurish") |
| `disdain` | `hard-v2/batch-02.json` | a verb-use example contradicted the (correct) noun `pos` |
| `pull out` | `oxford/upper-advanced/unit-27.json` | example circularly misdescribed the vehicle sense |
| `probe` | `oxford/upper-advanced/unit-45.json`¹ / `unit-56.json` | `impose sth (on/upon sb)` omitted its required complement; `probe`'s example was a bare duplicate of its own miniContext |

¹ `impose sth (on/upon sb)` lives in `unit-45.json`, not `unit-56.json` —
listed together above for brevity; see `docs/VOCABULARY_CORRECTIONS.md` for
the exact per-file table.

Full detail (before/after, exact file) is recorded in
`docs/VOCABULARY_CORRECTIONS.md` under "Phase 10.3 corrections."

## 9. Number requiring human review

**4**, deliberately left unfixed because the issue needs an editorial or
native-speaker judgment call rather than a correctness fix:

- **`molest`** (504): all 3 examples use the older, general "disturb/bother"
  sense (confirmed via Merriam-Webster as "somewhat old-fashioned"),
  internally consistent and grammatically correct — but in current usage
  this word overwhelmingly means sexual abuse. Whether a modern learner app
  should teach only the dated sense, add a usage note, or drop the headword
  is a product decision, not a grammar bug.
- **`bribe`** (English Upgrade, `batch-12.json`): `pos` is declared
  "noun/verb" but all 3 examples demonstrate only the noun sense. Not wrong,
  just incomplete relative to its own declared metadata.
- **`rival`** (504, `lesson-14.json`): a prior session reordered its
  examples to "fix" Cloze matching; direct inspection of
  `src/services/clozeMatching.ts`/`ClozeView.vue` shows the Cloze builder
  already scans *all* examples for a match, so the reorder was never
  actually load-bearing. Harmless, but the original justification was
  imprecise — noted for the record.
- **`care for sb`** (Oxford Intermediate, `unit-30.json`): its example uses
  "take care of" rather than the literal headword "care for." Dictionary
  comparison confirms the two are near-synonymous for physical caregiving,
  so this is acceptable but doesn't model the exact target collocation.

## 10. Common linguistic problems found

Across all 156 reviewed words, the dominant pattern was **`pos`/example
mismatch for genuinely dual-sense words** (6 of 9 corrections): a word
legitimately has both a noun and a verb sense (or similar), the `pos` field
only recorded one, and at least one example used the other. This is a
metadata-granularity problem, not a sentence-quality problem — the
sentences themselves were almost always fine. The second pattern (2 of 9)
was a definitional/circular example sentence in Oxford Upper-Advanced that
restated the headword's dictionary gloss instead of showing it in natural
use. One case (`amateur`) was a genuine wrong-collocation error
(predicative use of a word that should be "amateurish" in that slot) — the
exact class of bug this entire multi-phase effort originally set out to
fix, found by independent review *after* two previous "complete" passes.

No cases of wrong verb-preposition patterns, incorrect inflected forms, or
unnatural-but-grammatical collocations were confirmed in the sample beyond
what's listed above — the earlier phases' mechanical-template rewrite
appears to have genuinely eliminated that class of problem for the 4
courses it targeted (Upgrade, 504, Hard, Very Hard), and the 3 Oxford tiers
were already hand-authored and held up well under independent review.

One stylistic finding reported as "not an error, but worth a conscious
decision": English Upgrade's `batch-03`/`batch-04` (the two files never
touched by any rewrite) code-switch technical jargon into Persian in 112
examples combined (e.g. `"Transactionها به حفظ یکپارچگی Database کمک
می‌کنند"`), a pattern that doesn't occur in any other batch. Grammatically
valid and plausibly realistic for Iranian-developer speech, but it's a real
inconsistency across the course that a Persian content editor should decide
on deliberately rather than it persisting by accident.

## 11. External verification sources used

25 real external lookups across the 4 reviewers (Cambridge Dictionary,
Oxford Learner's Dictionaries, Merriam-Webster, Collins, plus 2 comparison
sources — a legal-dictionary site for "concurrent sentences" and
SpanishDict's comparison page for "care for" vs. "take care of"). **Every
reviewer independently reported that direct `WebFetch` requests to
Cambridge/Oxford/Merriam-Webster returned HTTP 403** (bot-blocked); all
verification was therefore done via `WebSearch`, reading the dictionary
content surfaced in search snippets/result pages rather than fetching the
dictionary page directly. This is disclosed rather than glossed over,
per this phase's explicit instruction not to fabricate or overstate external
verification. Confirmed via this method: `substitute`, `yield`,
`concurrent`, `tentative` (Upgrade); `molest`, `amateur`/`amateurish`,
`frequent`, `panic`, `venture` (504); `pull out`, `care for`/`take care of`,
`bring about`, `get hold of`, `with regard to` (Oxford); `alacrity`,
`disdain`, `daunt`, `corroborate`, `evince`, `harangue`, `meander`,
`temerity`, `parsimonious`, `anachronism` (Hard/Very Hard).

## 12. CEFR issues identified

None confirmed. Oxford's three tiers were specifically checked for
level-appropriateness (vocabulary complexity, sentence length, idiom
density) and found consistent with their stated tier (Elementary = A1-A2
concrete/simple; Intermediate = B1-B2; Upper-Advanced = legitimately
B2-C1/C2). The structural caveat already on record stands: **English
Upgrade, Hard, Very Hard, and 504 do not carry normalized CEFR labels** —
only free-text course/level strings (e.g. "504", "Upper-Intermediate",
"Advanced"). No CEFR levels were invented or changed this session, per the
brief's explicit instruction not to.

## 13. Persian translation issues identified

5 of the 9 corrections in §8 touched Persian (whenever the English example
changed, its Persian was rewritten to match — `amateur`, `disdain`,
`pull out`, `probe`, `impose`). No case of a Persian translation
contradicting its English sentence's actual meaning was found in the
sample beyond those already-corrected ones. The `batch-03`/`batch-04`
code-switching pattern noted in §10 is a register/consistency issue, not an
accuracy one.

## 14. Remaining limitations

- **156/6,858 words (2.3%) were human-reviewed.** The other 97.7% passed
  only deterministic/automated screening (§4). This document does not claim
  — and the brief explicitly forbids claiming — that automated checks prove
  linguistic quality.
- **No direct dictionary-page fetch succeeded** (§11) — all external
  verification went through search-result snippets, a weaker form of
  confirmation than reading the dictionary page itself.
- **4 confirmed-ambiguous items remain genuinely unresolved** (§9) —
  intentionally not auto-fixed.
- **`docs/VOCABULARY_AUDIT.md` does not exist** in this repository; this
  report could not "review" a document that was never created.
- **~892 words (mostly Oxford multi-word/phrasal entries) remain
  cloze-unreachable** even after the new matching engine — see
  `scripts/cloze-coverage.mjs` output; each would need an explicit
  `clozeVariants` entry or a rewritten example to become reachable. Not
  addressed this session (would be new content authoring, which the brief
  explicitly says not to do indiscriminately).
- **Concurrent, uncoordinated editing of this repository by multiple
  sessions was observed** (§0). Nothing in this pass detected actual data
  loss from it, but it's a process risk worth the team's attention
  independent of content quality.
- No systematic second-pass review of the ~5,344 Oxford words beyond the
  43 sampled was performed.

## 15. Automated checks added this session (Phase 9)

Extended `src/services/contentValidation.ts`:

- Replaced the `cloze-unreachable` check's literal `\bheadword\b` regex with
  the actual app matching logic (`findClozeMatch` from
  `src/services/clozeMatching.ts`, including authored `clozeVariants`), and
  taught it to recognize intentionally-unreachable placeholder headwords
  (`sth`/`sb`/slash alternatives) so they're no longer misreported as a
  content gap. This brought the warning count for this check down from a
  stale 1,399 to the accurate 892 (matching `scripts/cloze-coverage.mjs`'s
  891 + the handful of post-fix regressions reconciled above).
- Added `example-duplicate-within-word`: a word repeating the identical
  sentence across its own 3 examples (0 instances found in the current
  corpus — a clean result, not a missing check).
- Added 4 new test cases (`contentValidation.test.ts`, now 48 tests in that
  file) covering the `clozeVariants`-aware match, the placeholder exclusion,
  and the new duplicate-within-word check.

## 16. Test results

- `npm run validate:content`: 8 errors (all 8 are documented, accepted
  Oxford-Elementary pedagogical number/date/food/profession pattern-practice
  sentences, not the templating bug — see `docs/CLOZE_QUALITY_AUDIT.md` §8),
  892 warnings (891 structural cloze-unreachable + 1 pre-existing unrelated
  `cefr-inconsistent`).
- `npm test` (vitest): **774/774 pass**, 63 files.
- `npm run test:assessment`: **19/19 pass**.
- `npm run test:ai`: **50/50 pass**.
- `npm run test:tts`: **6/6 pass**.
- `npm run build` (`vue-tsc -b && vite build`): clean, no type errors, build
  succeeds.
- Browser regression (Playwright against the Vite dev server, headless
  Chromium): all 7 courses' Cloze view (`upgrade`, `hard`, `hard-v2`, `504`,
  `oxford-elementary`, `oxford-intermediate`, `oxford-upper-advanced`) plus
  Practice and the Learn/Lesson view loaded with zero console errors at both
  a mobile viewport (390×844) and a desktop viewport (1280×800).

## 17. Summary table

| Metric | Value |
| --- | ---: |
| Courses reviewed | 7 / 7 |
| Total words | 6,858 |
| Total examples | 9,886 |
| Examples automatically screened | 9,886 (100%) |
| Words manually reviewed | 156 (2.3%) |
| Approved | 143 |
| Corrected | 9 |
| Needs human review | 4 |
| External dictionary lookups performed | 25 |
| Automated-check regressions fixed (Phase 9) | 1 (stale cloze-unreachable count) |
| New automated checks added | 2 (duplicate-within-word, clozeVariants-aware reachability) |

No git commit, push, or deployment was performed, per the brief.
