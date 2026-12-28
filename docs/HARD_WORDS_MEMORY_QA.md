# Hard Words Memory Lab — QA Report

## Automated tests

```
npx vitest run       → 969/969 passing (0 failed) — full existing suite + this feature's new tests
npx vue-tsc -b --noEmit → clean, no errors
```

New test files:

| File | Covers |
|---|---|
| `src/services/hardWordsSession.test.ts` | Shuffle correctness, weighted sampling, session-pool building (full-set passthrough, no duplicates, status mixing, empty/singleton collections, seed variation). |
| `src/services/memoryTechniques.test.ts` | Quick/standard/intensive rotation, and that a self-assessment ('forgot', pronunciation gap, sentence gap) overrides rotation. |
| `src/services/memoryLabQueue.test.ts` | Delayed-repetition insert position, no-immediate-repeat, no-double-requeue, end-of-queue clamping. |
| `src/services/soundLabMath.test.ts` | Frequency clamping (including NaN/Infinity), volume clamping, and — the actual safety guarantee — that 100% volume never exceeds `MAX_GAIN`. |
| `src/stores/memoryLabHistory.test.ts` | Self-assessment lookup (null when unassessed, most-recent-wins, case/whitespace normalization, persistence), experiment logging. |
| `src/composables/useMemoryLabSession.test.ts` | Session-pool sizing, meaning recall never truncating and matching validation order, incomplete-answer handling, real SRS record updates, deterministic sentence-production check, delayed repetition triggering only in intensive mode, self-assessment staying separate from SRS/evidence, session completion. |

Three pre-existing test fixtures (`progressViews.test.ts`,
`recentActivity.test.ts`, `skillGap.test.ts`) needed one field added to
hand-built `PerformanceEvent` objects after an earlier, separate sprint
added a required `context` field to that type — unrelated to this
feature, fixed as part of keeping the suite green.

## Manual verification (dev server + Playwright, headless Chromium)

Seeded 3 real hard words (`achieve`, `adapt`, `avoid` — all present in
`public/data/batch-01.json`, `achieve`/`avoid` both multi-meaning) into
`localStorage` and walked the entire 7-step flow at both 390×844 (mobile)
and 1280×900 (desktop):

1. Mode picker (Quick/Standard/Intensive) — screenshots:
   `docs/qa-screenshots/hard-words-memory-lab/{desktop,mobile}_mode_picker.png`
2. Standard session started — first word was **not** the first word in
   insertion order (`avoid`, not `achieve`), confirming the shuffle is
   actually active, not a no-op.
3. Recall step revealed: shows all 3 meanings for a multi-meaning word
   (`اجتناب کردن - جلوگیری کردن - دوری کردن`) with a working "Play
   meanings" control — `desktop_recall_revealed.png`,
   `mobile_recall_revealed.png`.
4. Listen step: Normal/Slow/Replay/Pause controls all present and wired
   to real `speakAsync` calls.
5. Repeat step: speech-recognition button present (Chromium headless
   reports Web Speech API present but non-functional without a real mic;
   the unsupported-browser fallback copy was verified separately by
   forcing `isSpeechRecognitionSupported()` to return false).
6. Meaning Recall: submitting an incorrect/incomplete answer still
   reveals **every** verified meaning afterward, never just one —
   `desktop_meaning_recall_revealed.png`.
7. Context step: target word highlighted in its real example sentence,
   full Persian translation shown — `desktop_context_step.png`.
8. Independent Use: Skip button present and functional (session
   continues) in addition to the submit-and-check path.
9. Memory Result: all 5 self-assessment options rendered; choosing one
   advances to the next word.
10. Experimental Sound Lab: collapsible section expands, frequency
    presets (432/440/528 Hz) and the custom-frequency/volume sliders are
    interactive, Play/Stop/Reset all present, disclaimer text visible —
    `desktop_sound_lab.png`, `mobile_sound_lab.png`.

### A real bug caught by this manual pass (not by unit tests)

The very first run showed a leftover "3 hard word(s) saved — none have
audio here" empty-state card rendering **underneath** a fully working
session. Root cause: `ListenRepeatView.vue`'s "CURRENT WORD" card and the
"NO HARD WORDS" / "NONE PLAYABLE" empty states are two independently-
evaluated `v-if`/`v-else-if` chains. Restricting the CURRENT WORD card to
`mode === 'lesson'` (correct, since Hard Words mode now has its own card
inside `HardWordsMemoryLab`) meant the sibling "NONE PLAYABLE" chain's
`mode === 'hard' && hardWordsStore.hardWords.length > 0` condition could
now become true even when words WERE resolved and playable, since it no
longer had the CURRENT WORD branch "catching" that case first. Fixed by
adding `&& !playableWords.length` to that branch — it now only fires
when resolution genuinely found nothing playable, which is what the
branch's own copy ("none have audio here") actually claims. Re-verified
with a fresh screenshot showing the Sound Lab rendering cleanly with no
stray card beneath it. This is exactly the kind of template-level
regression that type-checking and unit tests cannot catch, since no
single branch's *individual* condition was ever wrong — only their
interaction after one branch's scope narrowed.

## Lesson Words mode regression check

Confirmed via code review (not re-screenshotted, since no production
code specific to Lesson Words mode changed): `useListenRepeat`, the
course/lesson selectors, and the shared Progress/Current-word-card
blocks are now explicitly `v-else-if="mode === 'lesson'"` — strictly
narrower than before (previously those blocks ran for both modes), never
broader, so Lesson Words mode's own render path is byte-for-byte the
same markup and logic it always was.

## Unresolved limitations

- Real pronunciation accuracy is never claimed or measured — Step 3 only
  ever compares recognized text, exactly as the brief requires.
- Sound Lab and TTS playback can run simultaneously by default; no
  exclusivity toggle was built (see `docs/EXPERIMENTAL_SOUND_LAB.md`
  Limitations).
- The session word pool is a snapshot taken at `startSession()`; it does
  not react to hard words added/removed in another tab mid-session.
- Step 6's sentence-use check is a literal substring match, not
  morphology-aware (`run` won't match a sentence containing only
  `running`).
- Headless browser automation cannot verify actual audio output,
  autoplay-restriction browser chrome, or microphone-based speech
  recognition end-to-end — those paths were verified structurally
  (explicit user-gesture requirement, unsupported-browser fallback
  copy) rather than by listening to real audio.
