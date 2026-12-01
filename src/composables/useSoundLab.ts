import { onUnmounted, ref } from 'vue'

import {
    DEFAULT_FREQUENCY_HZ,
    DEFAULT_NOISE_COLOR,
    DEFAULT_PULSE_RATE_HZ,
    DEFAULT_VOLUME_PERCENT,
    clampFrequency,
    clampPulseRate,
    clampVolumePercent,
    gainFromVolumePercent,
} from '../services/soundLabMath'
import type { NoiseColor, ToneType } from '../services/soundLabMath'

export {
    DEFAULT_NOISE_COLOR,
    MAX_FREQUENCY_HZ,
    MAX_PULSE_RATE_HZ,
    MIN_FREQUENCY_HZ,
    MIN_PULSE_RATE_HZ,
    NOISE_COLORS,
    PULSE_RATE_PRESETS,
    SOUND_LAB_PRESETS,
} from '../services/soundLabMath'
export type { NoiseColor, ToneType } from '../services/soundLabMath'

/**
 * Experimental Sound Lab — a locally-generated sound via the Web Audio API,
 * for the learner to optionally play in the background while studying.
 * Entirely local: no network request, no backend, no audio files, no claim
 * that any frequency or tone type improves memory
 * (see docs/EXPERIMENTAL_SOUND_LAB.md).
 *
 * Three tone types:
 *  - continuous: a steady sine tone at `frequencyHz`.
 *  - isochronic: that same tone, turned on/off at `pulseRateHz` — done by
 *    summing a square-wave LFO into the main gain's AudioParam, never by
 *    stacking a second oscillator onto the signal path.
 *  - ambient: a looping noise texture ("Rain"/"Ocean"/"Wind") synthesized
 *    locally from filtered noise — never a recording, never fetched.
 *
 * Safety rules enforced HERE, not just in the UI, so they hold regardless
 * of how this composable gets used:
 *  - Never starts itself. `start()` must be called from a real user
 *    action (a click handler) — browsers enforce this for AudioContext
 *    anyway, but `isPlaying` also defaults to false so nothing is armed.
 *  - The UI's 0-100 volume control is mapped into [0, MAX_GAIN], a
 *    conservative ceiling — a learner can never slide their way to a
 *    jarring output level through this composable. The isochronic LFO only
 *    redistributes that same ceiling between on/off, never above it, and
 *    every noise buffer is normalized before that same ceiling applies.
 *  - At most one source/context pair ever exists — `start()` while already
 *    playing is a no-op, never a second source stacked on top.
 *  - `stop()` ramps gain to 0 before disconnecting (click-free) and fully
 *    closes the AudioContext — nothing keeps running in the background.
 *  - `duck()`/`unduck()` mute/restore the sound without touching `isPlaying`
 *    — used so it yields to English/Persian TTS instead of layering under
 *    it, per the "don't make speech unintelligible" requirement.
 */

const FADE_SECONDS = 0.08
const RAMP_TIME_CONSTANT = 0.05
const NOISE_BUFFER_SECONDS = 2

function getAudioContextConstructor(): typeof AudioContext | null {
    const w = window as typeof window & { webkitAudioContext?: typeof AudioContext }
    return w.AudioContext ?? w.webkitAudioContext ?? null
}

export function isWebAudioSupported(): boolean {
    return getAudioContextConstructor() !== null
}

/** Filtered-noise textures, generated fresh each start — no recordings, no fetched assets. */
function createNoiseBuffer(context: AudioContext, color: NoiseColor): AudioBuffer {
    const length = Math.floor(context.sampleRate * NOISE_BUFFER_SECONDS)
    const buffer = context.createBuffer(1, length, context.sampleRate)
    const data = buffer.getChannelData(0)

    if (color === 'wind') {
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    } else if (color === 'rain') {
        // Paul Kellet's refined pink-noise filter — an airy, "rain"-like texture.
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1
            b0 = 0.99886 * b0 + white * 0.0555179
            b1 = 0.99332 * b1 + white * 0.0750759
            b2 = 0.96900 * b2 + white * 0.1538520
            b3 = 0.86650 * b3 + white * 0.3104856
            b4 = 0.55000 * b4 + white * 0.5329522
            b5 = -0.7616 * b5 - white * 0.0168980
            data[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362
            b6 = white * 0.115926
        }
    } else {
        // Leaky-integrator brown/red noise — a deep, "ocean"-like rumble.
        let lastOut = 0
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1
            lastOut = (lastOut + 0.02 * white) / 1.02
            data[i] = lastOut
        }
    }

    let peak = 0
    for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(data[i]))
    if (peak > 0) for (let i = 0; i < length; i++) data[i] /= peak

    return buffer
}

export function useSoundLab() {
    const isSupported = isWebAudioSupported()
    const isPlaying = ref(false)
    const isDucked = ref(false)
    const frequencyHz = ref(DEFAULT_FREQUENCY_HZ)
    const volumePercent = ref(DEFAULT_VOLUME_PERCENT)
    const toneType = ref<ToneType>('continuous')
    const pulseRateHz = ref(DEFAULT_PULSE_RATE_HZ)
    const noiseColor = ref<NoiseColor>(DEFAULT_NOISE_COLOR)
    const error = ref('')

    let context: AudioContext | null = null
    let oscillator: OscillatorNode | null = null
    let noiseSource: AudioBufferSourceNode | null = null
    let gainNode: GainNode | null = null
    let lfo: OscillatorNode | null = null
    let lfoGain: GainNode | null = null

    function teardownModulation() {
        if (lfo) {
            try {
                lfo.stop()
            } catch {
                /* already stopped */
            }
            lfo.disconnect()
        }
        lfo = null

        if (lfoGain) lfoGain.disconnect()
        lfoGain = null
    }

    /** (Re)builds the isochronic LFO graph, or tears it down otherwise — the active source itself is untouched. */
    function rebuildModulation() {
        if (!context || !gainNode) return

        teardownModulation()

        if (toneType.value === 'isochronic') {
            lfo = context.createOscillator()
            lfo.type = 'square'
            lfo.frequency.setValueAtTime(clampPulseRate(pulseRateHz.value), context.currentTime)

            lfoGain = context.createGain()
            lfoGain.gain.setValueAtTime(0, context.currentTime)

            lfo.connect(lfoGain)
            lfoGain.connect(gainNode.gain)
            lfo.start()
        }

        applyVolume()
    }

    /** The only place a live gain value gets written — respects ducking and splits the ceiling between base/LFO for isochronic. */
    function applyVolume(timeConstant = RAMP_TIME_CONSTANT) {
        if (!context || !gainNode || isDucked.value) return

        const now = context.currentTime
        const target = gainFromVolumePercent(volumePercent.value)

        if (toneType.value === 'isochronic') {
            const half = target / 2
            gainNode.gain.setTargetAtTime(half, now, timeConstant)
            lfoGain?.gain.setTargetAtTime(half, now, timeConstant)
        } else {
            gainNode.gain.setTargetAtTime(target, now, timeConstant)
        }
    }

    function setFrequency(hz: number) {
        const clamped = clampFrequency(hz)
        frequencyHz.value = clamped

        if (oscillator && context) oscillator.frequency.setValueAtTime(clamped, context.currentTime)
    }

    function setVolume(percent: number) {
        volumePercent.value = clampVolumePercent(percent)

        if (isPlaying.value) applyVolume()
    }

    /**
     * Can be changed while playing. Continuous <-> isochronic just rebuilds
     * the LFO graph in place (the carrier oscillator never stops). Crossing
     * into/out of ambient swaps the underlying source node, which Web Audio
     * can't do in place — so that case does a quick stop+start instead.
     */
    function setToneType(type: ToneType) {
        const crossesAmbientBoundary = isPlaying.value && (type === 'ambient') !== (toneType.value === 'ambient')

        toneType.value = type

        if (crossesAmbientBoundary) {
            stop()
            start()
        } else if (isPlaying.value) {
            rebuildModulation()
        }
    }

    function setPulseRate(hz: number) {
        pulseRateHz.value = clampPulseRate(hz)

        if (lfo && context) lfo.frequency.setValueAtTime(pulseRateHz.value, context.currentTime)
    }

    /** Changing the noise color rebuilds the buffer, so it restarts playback (if ambient audio is currently active). */
    function setNoiseColor(color: NoiseColor) {
        noiseColor.value = color

        if (isPlaying.value && toneType.value === 'ambient') {
            stop()
            start()
        }
    }

    /** Requires an explicit call from a user-gesture handler — never invoked automatically by this composable. */
    function start() {
        if (isPlaying.value) return // never stack a second source

        if (!isSupported) {
            error.value = 'Web Audio is not supported in this browser.'
            return
        }

        error.value = ''

        try {
            const Ctor = getAudioContextConstructor()!
            context = new Ctor()

            gainNode = context.createGain()
            gainNode.gain.setValueAtTime(0, context.currentTime)
            gainNode.connect(context.destination)

            if (toneType.value === 'ambient') {
                noiseSource = context.createBufferSource()
                noiseSource.buffer = createNoiseBuffer(context, noiseColor.value)
                noiseSource.loop = true
                noiseSource.connect(gainNode)
                noiseSource.start()
            } else {
                oscillator = context.createOscillator()
                oscillator.type = 'sine'
                oscillator.frequency.setValueAtTime(frequencyHz.value, context.currentTime)
                oscillator.connect(gainNode)
                oscillator.start()
            }

            isPlaying.value = true
            rebuildModulation()
            applyVolume(FADE_SECONDS)
        } catch {
            error.value = 'Could not start the sound lab audio.'
            cleanup()
        }
    }

    function stop() {
        const activeSource = oscillator ?? noiseSource

        if (!context || !activeSource || !gainNode) {
            isPlaying.value = false
            return
        }

        const now = context.currentTime
        gainNode.gain.cancelScheduledValues(now)
        gainNode.gain.setValueAtTime(gainNode.gain.value, now)
        gainNode.gain.linearRampToValueAtTime(0, now + FADE_SECONDS)
        lfoGain?.gain.cancelScheduledValues(now)
        lfoGain?.gain.linearRampToValueAtTime(0, now + FADE_SECONDS)

        const src = activeSource
        const ctx = context

        window.setTimeout(() => {
            try {
                src.stop()
            } catch {
                /* already stopped */
            }
            void ctx.close().catch(() => {})
        }, FADE_SECONDS * 1000 + 20)

        cleanup()
    }

    function cleanup() {
        teardownModulation()
        oscillator = null
        noiseSource = null
        gainNode = null
        context = null
        isPlaying.value = false
        isDucked.value = false
    }

    /** Mutes the audio (source kept running) without touching `isPlaying` — used to yield to English/Persian TTS. */
    function duck() {
        if (!isPlaying.value || isDucked.value || !gainNode || !context) return

        isDucked.value = true
        gainNode.gain.setTargetAtTime(0, context.currentTime, RAMP_TIME_CONSTANT)
        lfoGain?.gain.setTargetAtTime(0, context.currentTime, RAMP_TIME_CONSTANT)
    }

    /** Restores the audio to its set volume after TTS playback ends. */
    function unduck() {
        if (!isDucked.value) return

        isDucked.value = false
        applyVolume()
    }

    /**
     * Mobile browsers commonly treat `speechSynthesis.speak()` as taking
     * over the device's one audio session and silently suspend any running
     * `AudioContext` for its duration — nothing in THIS composable changed
     * gain or stopped the source, the OS/browser did. When the learner has
     * opted into simultaneous playback there is no gain-based duck to
     * reverse, so the only way to keep the tone audible is to actively
     * resume the context. Cheap and a no-op when already running.
     */
    function resumeIfSuspended() {
        if (context && context.state === 'suspended') void context.resume().catch(() => {})
    }

    function resetToDefault() {
        setFrequency(DEFAULT_FREQUENCY_HZ)
        setVolume(DEFAULT_VOLUME_PERCENT)
        setToneType('continuous')
        setPulseRate(DEFAULT_PULSE_RATE_HZ)
        setNoiseColor(DEFAULT_NOISE_COLOR)
    }

    /* Leaving the page must never leave audio running. */
    onUnmounted(() => {
        if (isPlaying.value) stop()
    })

    return {
        isSupported,
        isPlaying,
        isDucked,
        frequencyHz,
        volumePercent,
        toneType,
        pulseRateHz,
        noiseColor,
        error,
        setFrequency,
        setVolume,
        setToneType,
        setPulseRate,
        setNoiseColor,
        start,
        stop,
        duck,
        unduck,
        resumeIfSuspended,
        resetToDefault,
    }
}
