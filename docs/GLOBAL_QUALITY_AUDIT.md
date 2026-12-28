# Global Learning UX, Localization, Vocabulary and Audio Audit

## Repository scope

The router currently exposes these learner-facing routes:

`/`, `/courses/:courseId`, `/courses/:courseId/lessons/:lessonId`, `/lessons`,
`/practice`, `/meaning-recall`, `/quiz`, `/cloze`, `/listen-guess`, `/matching`,
`/listen-repeat`, `/hard-words`, `/speaking-practice`, `/review`, `/session`,
`/profile`, `/skills`, `/grammar`, `/reading`, `/writing`, `/listening`,
`/guided-speaking`, `/ai-settings`, `/conversation`, `/coach`, `/immersive`,
`/real-life`, `/career-english`, `/daily-journey`, `/onboarding`, `/placement`,
`/learning-path`, and `/progress`.

The audit inspected the shared shell, locale service, audio controls, vocabulary
presentation, Hard Words store, and every route component above. Learning content
remains English/Persian content and is not translated as interface copy.

## Findings and changes

### Localization

- The application uses `useLocale().t()` for explicit keys and a legacy DOM
  bridge for exact, whole-text compatibility translations.
- The bridge performs exact equality matching and does not perform substring
  replacement. Dynamic UI patterns such as `Step 1 / 4` and `Expression 1 of 5`
  now have anchored pattern handling; arbitrary lesson titles and learner text
  are left untouched.
- Shared audio and Hard Words controls now use explicit locale keys, so labels,
  titles and status messages switch immediately between English and Persian.
- Common labels used across learning, practice, writing, speaking and career
  screens were added to the exact translation dictionary.

### Multi-meaning vocabulary

- `getMeanings()` remains the single source of truth and returns every distinct
  authored meaning; there is no fixed three-meaning display cap.
- `ExpressionPresentation` now renders all returned meanings rather than the
  raw combined meaning string.
- `WordMeaningsBlock` continues to render verified meanings, examples and
  optional usage metadata consistently.

### Persian audio

- Persian playback now explicitly requests the configured neural/Piper provider
  and the configured Persian voice (`VITE_TTS_PERSIAN_VOICE`, default
  `fa_IR-gyro-medium`). It no longer follows the English system-voice choice.
- English playback behavior remains unchanged.
- Audio failures use a localized user-facing message while provider diagnostics
  stay internal.

### Save unfamiliar words

- `WordMeaningsBlock`, used by Review, Practice, Session, Meaning Recall, Hard
  Words and related vocabulary views, now includes the shared Hard Words save
  control.
- Existing deduplication and persisted source metadata are reused; no second
  saved-word store was introduced.

## Limitations requiring follow-up

- A completely arbitrary word in free-form learner text has no verified Persian
  meaning or vocabulary record, so it is not silently saved as a verified word.
  The current save action covers vocabulary records and contextual lookup
  entries. A future “save selected text” flow must preserve the empty/unverified
  state explicitly.
- Some route-specific prose is still authored directly in Vue templates. The
  exact dictionary now covers shared/high-frequency UI, but a full component-by-
  component key migration is still required to certify zero untranslated UI
  strings on every route.
- Persian TTS still requires the production TTS endpoint and configured Piper
  voice; local fallback cannot synthesize Persian when that service is offline.

