# Hard Words Memory Lab

## Scope

This feature touches exactly one page, one mode: `/listen-repeat`'s existing
**Hard Words** mode. **Lesson Words mode on the same page is completely
unchanged** — same `useListenRepeat` composable, same UI, same behavior.
Per an explicit product decision, the two modes were kept separate rather
than merging the new step-by-step flow into Lesson Words too.

No Dashboard, Daily Journey, curriculum, placement, or other module was
touched.

## Audit: what already existed, reused as-is

- **Hard Words data** — `stores/hardWords.ts` (unchanged) and
  `services/hardWordsLookup.ts`'s `resolveFullHardWords()` (unchanged),
  which resolves the learner's saved words to their full `Word` records
  (examples, synonyms, course/lesson) by scanning the manifest. This is
  the exact same lookup `ListenRepeatView.vue` already used for its old
  hard-mode playback — the Memory Lab receives the same resolved `Word[]`.
- **SRS** — `stores/wordProgress.ts`'s `recordCorrect`/`recordWrong`,
  unchanged. The Memory Lab calls these directly (with an `SrsEvidence`
  payload), exactly like every other exercise screen in the app — it does
  not read or write `WordProgress` any other way.
- **Learning evidence ledger** — never touched directly. `recordCorrect`/
  `recordWrong` already bridge into it via `writeEvidence()` internally
  (`stores/wordProgress.ts:56-69`) when given an `SrsEvidence` argument.
- **Persian meanings** — `services/vocabularyMeanings.ts`'s `getMeanings()`
  and `services/meaningRecall.ts`'s `meaningRecallTarget()`/
  `checkMeaningRecall()`, unchanged. These were already the authoritative,
  already-fixed multi-meaning source (see "SRS multi-meaning fix" comments
  in that file) — the Memory Lab uses them for display, recall validation,
  AND Persian audio, so there is exactly one source of truth across all
  three (brief §7's core requirement).
- **TTS** — `services/speech.ts`'s `speakAsync`/`stop`/`getSpeechRate` for
  English, `services/persianPronunciation.ts`'s `playPersianPronunciation`/
  `stopPersianPronunciation` for Persian. Both unchanged; the Lab calls
  them directly with its own rate/sequencing rather than reusing
  `useListenRepeat` (which auto-cycles 3× and isn't the right shape for a
  manual, step-gated flow).
- **Speech recognition** — `services/speechRecognition.ts` /
  `composables/useSpeakingPractice.ts`, unchanged, reused for Step 3.
- **`HardWordButton.vue`** — unchanged, reused as-is in the Lab's card.

Nothing here is a parallel vocabulary store, SRS engine, or evidence
ledger. Everything new is additive: two small Pinia stores'-worth of new
*state* (`memoryLabHistory.ts` for self-assessment/experiment logs — see
below) plus pure logic modules and two Vue components.

## New files

| File | Purpose |
|---|---|
| `src/services/hardWordsSession.ts` | Randomized, SRS-priority-aware session-pool building. See `docs/LISTEN_REPEAT_RANDOMIZATION.md`. |
| `src/services/memoryTechniques.ts` | Picks which of 5 memory techniques applies to each word occurrence. |
| `src/services/memoryLabQueue.ts` | Pure queue transitions for delayed repetition (bring a difficult word back later, never immediately). |
| `src/services/soundLabMath.ts` | Pure frequency/volume safety math for the Sound Lab. |
| `src/stores/memoryLabHistory.ts` | Self-assessment history + Sound Lab experiment observations — see "Evidence vs. self-assessment" below. |
| `src/composables/useMemoryLabSession.ts` | Wires the above into one session's live state; records real exercise evidence via the existing SRS. |
| `src/composables/useSoundLab.ts` | Web Audio oscillator lifecycle. See `docs/EXPERIMENTAL_SOUND_LAB.md`. |
| `src/components/vocabulary/HardWordsMemoryLab.vue` | The 7-step UI, mounted only when Hard Words mode is active. |
| `src/components/vocabulary/SoundLab.vue` | Collapsible Sound Lab section, rendered inside the Lab. |

## The 7 steps

1. **Recall** — the word (or its meaning, or audio, or a blanked context
   sentence — see Techniques below) with a meaning hidden until the
   learner taps Reveal. A "Play meanings" button speaks every meaning
   aloud, in the same order shown, with a pause between each.
2. **Listen** — Normal / Slow (fixed 0.6× rate, independent of the
   learner's global TTS rate setting) / Replay / Pause, all calling
   `speakAsync` directly with no auto-advance.
3. **Repeat** — optional speech recognition. If supported and used, the
   recognized transcript is shown next to the word with an honest label
   ("different from the word text — this is a transcript check, not a
   pronunciation judgment"); a real speaking-performance event is only
   recorded when a voice attempt actually happened, never for a skipped
   step. See `useMemoryLabSession.recordRepeatAttempt`.
4. **Meaning Recall** — one input box per verified meaning
   (`meaningRecallTarget().expectedCount`, never hardcoded to 1). A
   missing/blank box counts as incomplete, not "partially correct."
   Submitting always reveals every verified meaning, with its own
   "Play meanings" button.
5. **Context** — the word's first real example sentence, with the target
   word highlighted (`<mark>`) and its full Persian translation shown.
   Words with no example on file say so, rather than fabricating one.
6. **Independent Use** — write a sentence using the word. Checked by a
   simple, honest deterministic rule (does the sentence contain the word?
   — see "Evidence recording" below), never AI-graded. Has an explicit
   Skip button, since the brief allows this step to be optional.
7. **Memory Result** — the 5 self-assessment options from the brief.
   Choosing one both logs it (separately from evidence — see below) and,
   in Intensive mode, may requeue the word for delayed repetition, then
   advances to the next word.

## Memory techniques (brief §4)

Rather than building 5 entirely separate screens, Step 1 (Recall) renders
differently depending on the technique `services/memoryTechniques.ts`
picks for that occurrence:

- **Active recall** — show the word, hide the meaning.
- **Reverse recall** — show the Persian meaning(s) first, hide the word.
- **Audio recall** — a Play button before any text is shown; identify the
  word before revealing its spelling.
- **Context recall** — show the example sentence; explain the highlighted
  word's meaning in context before revealing it.
- **Sentence production** — skip the recall framing; the word is shown
  normally since the point of this occurrence is Step 6.

Selection order (`pickTechnique`): the learner's own last self-assessment
for THIS word always wins over rotation — "forgot" → active recall next;
"knew the meaning but couldn't pronounce it" → audio recall next; "knew
it but couldn't use it in a sentence" → sentence production next. With no
such signal, Quick sessions always use active recall (no time budget for
variety); Standard rotates through 3 techniques; Intensive rotates
through all 5, by occurrence index.

Multiple-meaning recall (brief §4.G) isn't a separate technique — Step 4
always asks for every verified meaning regardless of which technique
Step 1 used, so it's never silently narrowed to one.

Delayed repetition (brief §4.F) is a queue property, not a technique —
see `docs/LISTEN_REPEAT_RANDOMIZATION.md`.

## Evidence recording — real exercise results vs. self-assessment

The brief is explicit: "Record actual exercise evidence separately from
subjective self-assessment." This is enforced structurally, not just by
convention:

| Interaction | Recorded via | Store |
|---|---|---|
| Step 4 Meaning Recall submit | `wordProgressStore.recordCorrect/recordWrong(..., {mode:'recall', ctx:'memory-lab'})` | SRS + evidence ledger (existing bridge) |
| Step 6 Independent Use submit | same, `{mode:'production', ...}` | SRS + evidence ledger |
| Step 3 Repeat (voice attempt made) | `performanceStore.record({skill:'speaking', context:'everyday', ...})` | Performance store |
| Step 7 Memory Result | `memoryLabHistoryStore.recordAssessment(word, assessment)` | **New, separate store** — never read by SRS, evidence ledger, or mastery logic |

A learner can tap "I remembered it easily" on a word they never actually
answered correctly anywhere, and that self-report will never upgrade
their SRS status or evidence stage for that word. It only ever feeds
`pickTechnique`'s next-occurrence choice.

## Reused vs. new — summary

Reused unchanged: Hard Words store, hard-words-lookup resolver, SRS,
evidence ledger (via the existing bridge), `getMeanings`/`meaningRecall`,
TTS (English + Persian), speech recognition, `HardWordButton`.

New: randomization/queue/technique logic (pure, fully unit-tested), one
small self-assessment/experiment-log store, two composables, two Vue
components, and ~90 new i18n strings (EN+FA).

## Known limitations

- Session word pool is captured once at `startSession()` — if the
  learner adds/removes a hard word mid-session (e.g. in another tab),
  the active session doesn't pick it up until a new session starts. This
  matches how the old hard-mode playback also snapshotted its list.
- Step 6's "did the sentence use the word" check is a literal
  case-insensitive substring match — it cannot tell `run` from `running`
  apart, by design (no AI grading was requested or added here).
- Step 3's transcript comparison is exact-text only, explicitly not a
  pronunciation judgment, per the brief.
