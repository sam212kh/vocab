# Experimental Sound Lab

## What this is, and isn't

A locally-generated, continuous background tone the learner can
optionally play through their device's normal speaker while using the
Memory Lab. **It is explicitly not presented as a proven memory aid** —
the UI disclaimer and every piece of copy says "experimental presets,
not claims of scientifically proven memory enhancement," per the brief.
It is isolated from SRS/mastery scoring entirely: nothing it does can
change a word's status, priority, or evidence stage.

## Implementation: Web Audio API, no backend

`src/composables/useSoundLab.ts` builds one audio graph — a single
source node → one `GainNode` → `context.destination` — entirely
client-side. No network request, no server component, no dependency on
`ai-service`/`tts-service`. This satisfies the brief's "do not send audio
to an external service," "do not require a backend" directly — there is
no code path that could send this audio anywhere.

### Three tone types, one gain chain

| Tone type | Source node | Notes |
|---|---|---|
| Continuous | one `OscillatorNode` (sine) at `frequencyHz` | the original steady tone |
| Isochronic | the same oscillator, plus a square-wave `OscillatorNode` (LFO) summed into `gainNode.gain` | turns the tone on/off at `pulseRateHz`; never a second tone layered on top, only the existing gain's AudioParam is modulated |
| Ambient | one looping `AudioBufferSourceNode`, buffer filled with filtered noise (`createNoiseBuffer`) | "Rain" (pink noise), "Ocean" (brown/red noise), "Wind" (white noise) — **synthesized locally, never a recording or fetched asset** |

Switching between Continuous and Isochronic rebuilds only the LFO graph
in place — the carrier oscillator is never stopped. Switching into or
out of Ambient swaps the source node type, which Web Audio can't do
in-place, so that transition does a quick `stop()` + `start()`.

### Safety rules, and where each is enforced

| Rule | Enforcement |
|---|---|
| Off by default | `isPlaying` starts `false`; `start()` is never called automatically anywhere in the composable or the components that use it. |
| Explicit user action required | `SoundLab.vue`'s Play button is the only caller of `start()`. Browsers also independently block `AudioContext` creation/resume outside a user gesture — this is enforced twice over. |
| Conservative volume | The UI's 0–100% slider never maps 1:1 to raw gain. `services/soundLabMath.ts`'s `gainFromVolumePercent()` scales into `[0, MAX_GAIN]` where `MAX_GAIN = 0.25` — **100% on the slider is still a quiet tone**, not "full volume." This ceiling lives in a pure function specifically so it's unit-tested (`soundLabMath.test.ts`) independent of any UI slider that could theoretically be miscalibrated later. |
| No duplicate oscillators | `start()` is a no-op while `isPlaying` is already true — there is only ever one oscillator/context pair. |
| Stop is immediate and clean | `stop()` ramps gain to 0 over 80ms (click-free), then stops the oscillator and fully closes the `AudioContext` — nothing is left suspended or running. |
| Cleanup on navigation | Both `useSoundLab` itself and `SoundLab.vue` register `onUnmounted` hooks that call `stop()` if still playing — leaving the Hard Words page (switching to Lesson Words mode, or navigating elsewhere) always stops the tone. |
| No interference with TTS playback | `SoundLab.vue` exposes `pauseForSpeech()`/`resumeAfterSpeech()`; the parent (`HardWordsMemoryLab.vue`) calls these around every English/Persian TTS playback (`isPlayingAudio`, `isPlayingMeanings`, and the Just Listen loop's `isPlaying`). `shouldDuckForSpeech()` (`soundLabMath.ts`, unit-tested) decides to duck **unless** the learner has checked "Keep playing during word pronunciation too" (`allowSimultaneousPlayback`, off by default) — exactly matching "do not play tones during English pronunciation playback unless the user explicitly enables simultaneous playback." Ducking mutes gain (`duck()`/`unduck()` in `useSoundLab.ts`) without stopping the source or touching `isPlaying`, so resuming is instant and click-free. |
| Surviving mobile audio-session suspension | Separately from our own gain-based ducking: several mobile browsers suspend the whole `AudioContext` the instant `speechSynthesis.speak()` starts, as if TTS had taken exclusive ownership of the device's one audio session — this happens below our code, gain untouched, source still "running" but silent. When "Keep playing during word pronunciation too" is on, `SoundLab.vue` runs a 200ms interval calling `resumeIfSuspended()` for as long as the tone is playing, so the context gets resumed within ~200ms of any such suspension rather than staying silenced indefinitely (see Limitations — this is a mitigation, not a guarantee, since the browser/OS controls audio focus, not this code). |
| Unsupported browsers | `isWebAudioSupported()` checks for `window.AudioContext`/`webkitAudioContext` up front; `SoundLab.vue` shows a plain "not supported" message instead of a broken control set. `start()` also independently guards and sets an error message if called anyway. |
| Frequency bounds | `clampFrequency()` clamps to `[20, 2000]` Hz and falls back to the default for non-finite input (`NaN`/`Infinity`) — a custom-frequency input box can't produce an inaudible or absurd value. Isochronic pulse rate is separately clamped by `clampPulseRate()` to `[1, 40]` Hz. |

### Frequency and volume can change while playing

`setFrequency`/`setVolume` call `oscillator.frequency.setValueAtTime` /
`gainNode.gain.setTargetAtTime` directly on the live nodes — no
stop/restart needed, so dragging the sliders is smooth.

## Presets

432 Hz, 440 Hz, 528 Hz (`SOUND_LAB_PRESETS`), plus a free `20–2000` Hz
range slider for a custom frequency (Continuous/Isochronic only). All
three presets are plain data — nothing in the code treats any of them
as "the good one." Ambient mode instead offers three noise colors
(`NOISE_COLORS`: Rain/Ocean/Wind), also plain data with no "best"
option implied.

## Experiment tracking (`src/stores/memoryLabHistory.ts`)

A learner can optionally log, per listening session: the frequency used,
duration, whether they felt focused, how many words they remembered
independently, and whether they'd use that setting again. This is stored
in `SoundLabExperimentEntry` records — **free-form observations only**.
Nothing aggregates these into a "best frequency" score, a recommendation,
or any claim; `recordExperiment()` just appends the entry as-is. This
directly satisfies "do not automatically label any frequency as
effective" and "do not present subjective observations as scientific
conclusions" — there is no code anywhere that reads `experiments` back
to draw a conclusion.

## Why the composable itself isn't unit-tested

`useSoundLab.ts` directly touches `window.AudioContext`, which does not
exist in this project's node-based Vitest environment (see
`vitest.config.ts`, `environment: 'node'`) — matching the existing
convention for `services/speech.ts` and `services/speechRecognition.ts`,
neither of which has a test file either. The actual SAFETY-relevant
logic (frequency/volume clamping, the gain ceiling) was extracted into
`services/soundLabMath.ts` specifically so it has real unit tests
independent of the browser API wrapper; the wrapper itself was verified
by manual Playwright interaction (see
`docs/HARD_WORDS_MEMORY_QA.md`) — Play/Stop, frequency presets, the
volume slider, and Reset were all exercised against the live page.

## Limitations

- Playwright's headless Chromium cannot usefully verify actual audible
  output or real autoplay-restriction UI chrome; those checks were
  structural (code never calls `start()` without a click handler; the
  composable's own guard covers the unsupported-browser case) rather
  than audio-level assertions.
- The Just Listen passive player (see `docs/LISTEN_REPEAT_RANDOMIZATION.md`)
  ducks the Sound Lab for the *entire* continuous-playback loop, not just
  the instants speech is actually audible — simpler and still safe, but
  more conservative than the step-flow's per-utterance ducking.
- Ambient noise buffers are generated fresh on every `start()`
  (2 seconds, looped) rather than cached — negligible CPU cost, but worth
  knowing if profiling shows otherwise on very low-end devices.
- Mobile audio-focus arbitration (which app/API "owns" the speaker at a
  given instant) is controlled by the browser/OS, not by web page code.
  The 200ms resume-polling above is a best-effort recovery, not a fix —
  on a browser that fully tears down or mutes background `AudioContext`
  nodes during speech (rather than merely suspending them), no page-level
  code can keep the tone continuously audible underneath TTS. This was
  not verified against a real device in this sprint; headless Chromium
  does not reproduce OS-level audio-session behavior.
