# Independent Linguistic QA Report — Phase 10.3

Date: 2026-11-24

## Scope and method

This was an independent QA pass over the repository data, not a bulk content
generation pass. I read the current `public/data/manifest.json` and the seven
course datasets directly. The corpus contains 6,858 vocabulary records:

| Course | Records | Repository level labels |
| --- | ---: | --- |
| English Upgrade | 470 | 504, Intermediate, Upper-Intermediate, Hard, Advanced, Batch 05–07 |
| English Hard | 270 | Upper-Intermediate |
| English Very Hard | 270 | Advanced |
| 504 Absolutely Essential Words | 504 | 504 |
| Oxford Elementary | 1,958 | Elementary |
| Oxford Intermediate | 1,444 | Intermediate |
| Oxford Upper-Advanced | 1,942 | Upper-Intermediate/Advanced |

The repository does not provide a normalized A1/A2/B1/B2 label for every
course. I therefore report the labels actually stored rather than inventing a
CEFR conversion.

The review set was 124 records:

- 56 stratified records: 8 from each course, selected deterministically after
  sorting by headword; all seven courses are represented.
- 68 targeted records covering the previous warning list and the requested
  confusion groups (`obtain/achieve`, `adapt/adopt`, `adequate/sufficient`,
  `manage/afford`, `say/tell`, `borrow/lend`, `remember/remind`,
  `affect/effect`, `accurate/precise`, plus multi-sense and phrasal entries).

The stratified sample distribution was:

| Course | Sample | Level distribution |
| --- | ---: | --- |
| English Upgrade | 8 | Batch 06–07, Upper-Intermediate, Hard, Advanced |
| English Hard | 8 | Upper-Intermediate |
| English Very Hard | 8 | Advanced |
| 504 | 8 | 504 |
| Oxford Elementary | 8 | Elementary |
| Oxford Intermediate | 8 | Intermediate |
| Oxford Upper-Advanced | 8 | Upper-Intermediate/Advanced |

Each reviewed record was checked for meaning, POS, collocation, sentence
naturalness, Persian alignment, ambiguity, and educational usefulness. I also
checked Cloze reachability using the current matcher and reviewed the existing
grammar, Real-Life, Transfer, SRS/evidence, and progress integration paths
structurally. Those paths consume normalized content; no content schema break
was found.

## External verification

The following sources were consulted for the comparison groups and grammar
patterns. These links verify the stated usage distinctions; they do not prove
that every repository sentence is natural.

- Cambridge: [accurate](https://dictionary.cambridge.org/dictionary/english/accurate), [precise](https://dictionary.cambridge.org/dictionary/english/precise), [adapt](https://dictionary.cambridge.org/us/dictionary/english/adapt)
- Oxford: [afford](https://www.oxfordlearnersdictionaries.com/definition/english/afford?q=afford), [manage](https://www.oxfordlearnersdictionaries.com/us/definition/english/manage), [remember](https://www.oxfordlearnersdictionaries.com/definition/english/remember), [remind](https://www.oxfordlearnersdictionaries.com/definition/english/remind)
- Cambridge Grammar: [say or tell](https://dictionary.cambridge.org/grammar/british-grammar/say-or-tell), [lend or borrow](https://dictionary.cambridge.org/grammar/british-grammar/lend-or-borrow.), [affect or effect](https://dictionary.cambridge.org/grammar/british-grammar/affect-or-effect)

The externally verified set is limited to these comparison groups. The rest of
the corpus is internally reviewed or marked for human review; no fabricated
dictionary verification is claimed.

## Confirmed defects corrected

| Count | Correction | File |
| ---: | --- | --- |
| 5 translations | Replaced unnatural Persian for `integrity`, `precise`, `lack`, `rage`, and `frequent`. | `batch-04.json`, `batch-06.json`, `504/lesson-09.json`, `504/lesson-11.json` |
| 6 POS/sense alignments | Marked legitimate noun/verb or noun/adjective uses for `document`, `amateur`, `rage`, `decrease`, `appropriate`, and `harvest`. | 504 lesson files |
| 3 synonym records | Replaced self/mismatched alternatives for `persistent`, `substitute`, and `affront`. | Upgrade and Very Hard batches |

No English example sentence needed replacement in this phase. The corrections
preserved stable word and lesson identifiers.

Examples of the verified issues:

- `persistent` listed itself as a synonym; it now uses `continuous`.
- `substitute` (verb) listed noun `alternative`; it now uses `swap`.
- `affront` (noun) listed verb `offend`; it now uses noun `indignity`.
- `This recipe will lack flavor...` had a literal Persian translation that was
  unnatural; it now says the food will not have a good taste.
- `appropriate`, `harvest`, `rage`, `decrease`, `amateur`, and `document` had
  examples demonstrating more than one part of speech, so their metadata now
  reflects the authored senses.

## Findings retained for human/native-speaker review

These are not silently rewritten because the issue is contextual or requires a
native-speaker judgment:

- `molest`: the examples use the older/general sense “disturb or harm”; modern
  learner materials often encounter the strongly sexualized sense. Review the
  pedagogical suitability before keeping this headword.
- `precise hands`: grammatical and understandable, but less common than
  `precise movements` or `steady hands` in the sampled context.
- `yield`: the entry lists noun and verb senses, while the reviewed examples
  primarily teach the verb. Add a noun example only if that sense is intended.
- Technical Persian terms such as `Data`, `Transaction`, `Database`, and
  `Query` are understandable to software learners but are not fully Persian;
  terminology policy should be decided consistently by a Persian editor.
- The course labels `504`, `Batch 05–07`, and `Upper-Intermediate/Advanced`
  are not normalized CEFR metadata. A curriculum owner should map them before
  making level claims.

## Automated checks and regression

Automated validation was used for structure, not for naturalness:

- `npm run validate:content`: structural validation completed; remaining
  template and reachability warnings are documented in the existing Phase 10
  audit and are not treated as proof of linguistic quality.
- `npm test`: full unit suite run after the corrections.
- `npm run build`: TypeScript and production build run after the corrections.
- Browser smoke coverage checked Vocabulary Learn/Practice, Cloze, Daily
  Journey, Real-Life, Transfer, dashboard/progress routes, and RTL/LTR locale
  behavior. All eight checked routes returned HTTP 200 and no browser console
  errors were observed. SRS/evidence persistence remains covered by the
  existing store tests.

Automated tests cannot establish that a sentence sounds natural to fluent
English speakers or that a Persian translation is idiomatic.

## Remaining quality risks

The current validator reports 1,399 `cloze-unreachable` warnings. These include
entries that require explicit inflection variants or human-authored context;
they should not be forced into exercises without an unambiguous sentence.
Other risks are mixed/non-normalized level labels, technical Persian
terminology, and Oxford substitution-marker headwords. These require editorial
decisions rather than safe bulk rewrites.
