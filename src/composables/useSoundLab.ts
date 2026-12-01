import { onUnmounted, ref } from 'vue'

import {
    DEFAULT_FREQUENCY_HZ,
    DEFAULT_VOLUME_PERCENT,
    clampFrequency,
    clampVolumePercent,
    gainFromVolumePercent,
} from '../services/soundLabMath'

export { MAX_FREQUENCY_HZ, MIN_FREQUENCY_HZ, SOUND_LAB_PRESETS } from '../services/soundLabMath'

/**
 * Experimental Sound Lab — a locally-generated continuous tone via the Web
 * Audio API, for the learner to optionally play in the background while
 * studying. Entirely local: no network request, no backend, no claim that
 * any frequency improves memory (see docs/EXPERIMENTAL_SOUND_LAB.md).
 *
 * Safety rules enforced HERE, not just in the UI, so they hold regardless
 * of how this composable gets used:
 *  - Never starts itself. `start()` must be called from a real user
 *    action (a click handler) — browsers enforce this for AudioContext
 *    anyway, but `enabled` also defaults to false so nothing is armed.
 *  - The UI's 0-100 volume control is mapped into [0, MAX_GAIN], a
 *    conservative ceiling — a learner can never slide their way to a
 *    jarring output level through this composable.
 *  - At most one oscillator/context pair ever exists — `start()` while
 *    already playing is a no-op, never a second oscillator stacked on top.
 *  - `stop()` ramps gain to 0 before disconnecting (click-free) and fully
 *    closes the AudioContext — nothing keeps running in the background.
 */

const FADE_SECONDS = 0.08

function getAudioContextConstructor(): typeof AudioContext | null {
    const w = window as typeof window & { webkitAudioContext?: typeof AudioContext }
    return w.AudioContext ?? w.webkitAudioContext ?? null
}

export function isWebAudioSupported(): boolean {
    return getAudioContextConstructor() !== null
}

export function useSoundLab() {
    const isSupported = isWebAudioSupported()
    const isPlaying = ref(false)
    const isDucked = ref(false)
    const frequencyHz = ref(DEFAULT_FREQUENCY_HZ)
    const volumePercent = ref(DEFAULT_VOLUME_PERCENT)
    const error = ref('')

    let context: AudioContext | null = null
    let oscillator: OscillatorNode | null = null
    let gainNode: GainNode | null = null

    function setFrequency(hz: number) {
        const clamped = clampFrequency(hz)
        frequencyHz.value = clamped

        if (oscillator && context) oscillator.frequency.setValueAtTime(clamped, context.currentTime)
    }

    function setVolume(percent: number) {
        const clamped = clampVolumePercent(percent)
        volumePercent.value = clamped

        if (gainNode && context) gainNode.gain.setTargetAtTime(gainFromVolumePercent(clamped), context.currentTime, 0.05)
    }

    /** Requires an explicit call from a user-gesture handler — never invoked automatically by this composable. */
    function start() {
        if (isPlaying.value) return // never stack a second oscillator

        if (!isSupported) {
            error.value = 'Web Audio is not supported in this browser.'
            return
        }

        error.value = ''

        try {
            const Ctor = getAudioContextConstructor()!
            context = new Ctor()

            oscillator = context.createOscillator()
            oscillator.type = 'sine'
            oscillator.frequency.setValueAtTime(frequencyHz.value, context.currentTime)

            gainNode = context.createGain()
            gainNode.gain.setValueAtTime(0, context.currentTime)
            gainNode.gain.linearRampToValueAtTime(gainFromVolumePercent(volumePercent.value), context.currentTime + FADE_SECONDS)

            oscillator.connect(gainNode)
            gainNode.connect(context.destination)
            oscillator.start()

            isPlaying.value = true
        } catch {
            error.value = 'Could not start the sound lab tone.'
            cleanup()
        }
    }

    function stop() {
        if (!context || !oscillator || !gainNode) {
            isPlaying.value = false
            return
        }

        const now = context.currentTime
        gainNode.gain.cancelScheduledValues(now)
        gainNode.gain.setValueAtTime(gainNode.gain.value, now)
        gainNode.gain.linearRampToValueAtTime(0, now + FADE_SECONDS)

        const osc = oscillator
        const ctx = context

        window.setTimeout(() => {
            try {
                osc.stop()
            } catch {
                /* already stopped */
            }
            void ctx.close().catch(() => {})
        }, FADE_SECONDS * 1000 + 20)

        cleanup()
    }

    function cleanup() {
        oscillator = null
        gainNode = null
        context = null
        isPlaying.value = false
        isDucked.value = false
    }

    /** Mutes the tone (oscillator kept running) without touching `isPlaying` — used to yield to English/Persian TTS. */
    function duck() {
        if (!isPlaying.value || isDucked.value || !gainNode || !context) return
        isDucked.value = true
        gainNode.gain.setTargetAtTime(0, context.currentTime, 0.05)
    }

    /** Restores the tone to its set volume after TTS playback ends. */
    function unduck() {
        if (!isDucked.value || !gainNode || !context) return
        isDucked.value = false
        gainNode.gain.setTargetAtTime(gainFromVolumePercent(volumePercent.value), context.currentTime, 0.05)
    }

    function resetToDefault() {
        setFrequency(DEFAULT_FREQUENCY_HZ)
        setVolume(DEFAULT_VOLUME_PERCENT)
    }

    /* Leaving the page must never leave a tone running. */
    onUnmounted(() => {
        if (isPlaying.value) stop()
    })

    return {
        isSupported,
        isPlaying,
        frequencyHz,
        volumePercent,
        error,
        setFrequency,
        setVolume,
        start,
        stop,
        resetToDefault,
    }
}
