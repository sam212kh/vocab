/**
 * Pure numeric rules for the Experimental Sound Lab, kept separate from
 * `composables/useSoundLab.ts` (which touches real Web Audio API/`window`
 * objects and so isn't directly unit-testable in the node test
 * environment) specifically so the SAFETY rules — frequency bounds and
 * the volume ceiling — are directly tested.
 */

export const SOUND_LAB_PRESETS = [
    { label: '432 Hz', hz: 432 },
    { label: '440 Hz', hz: 440 },
    { label: '528 Hz', hz: 528 },
] as const

export const MIN_FREQUENCY_HZ = 20
export const MAX_FREQUENCY_HZ = 2000
export const DEFAULT_FREQUENCY_HZ = 432
export const DEFAULT_VOLUME_PERCENT = 30

export type ToneType = 'continuous' | 'isochronic' | 'ambient'

export type NoiseColor = 'rain' | 'ocean' | 'wind'

/** Procedurally generated locally (filtered noise) — never a recording, never fetched. */
export const NOISE_COLORS: NoiseColor[] = ['rain', 'ocean', 'wind']
export const DEFAULT_NOISE_COLOR: NoiseColor = 'rain'

/** Typical isochronic pulse range — below ~1Hz reads as separate clicks, above ~40Hz blurs into a buzz. */
export const MIN_PULSE_RATE_HZ = 1
export const MAX_PULSE_RATE_HZ = 40
export const DEFAULT_PULSE_RATE_HZ = 10

export function clampPulseRate(hz: number): number {
    if (!Number.isFinite(hz)) return DEFAULT_PULSE_RATE_HZ

    return Math.min(MAX_PULSE_RATE_HZ, Math.max(MIN_PULSE_RATE_HZ, Math.round(hz)))
}

/**
 * Pulse-rate presets named after popular (not clinically established)
 * marketing terms for isochronic/binaural-beat frequencies. These are
 * plain data, same as `SOUND_LAB_PRESETS` — no claim of treating ADHD,
 * fixing "brain fog", or any other condition is made anywhere in code;
 * the UI disclaimer next to them says so explicitly.
 */
export const PULSE_RATE_PRESETS = [
    { label: 'Focus / "ADHD" (14 Hz)', hz: 14 },
    { label: 'Clarity / "Brain fog" (10 Hz)', hz: 10 },
] as const

/** Ceiling on actual gain regardless of what the UI's 0-100 slider shows — "conservative volume limits", never "excessively loud". */
export const MAX_GAIN = 0.25

export function clampFrequency(hz: number): number {
    if (!Number.isFinite(hz)) return DEFAULT_FREQUENCY_HZ

    return Math.min(MAX_FREQUENCY_HZ, Math.max(MIN_FREQUENCY_HZ, Math.round(hz)))
}

export function clampVolumePercent(percent: number): number {
    if (!Number.isFinite(percent)) return DEFAULT_VOLUME_PERCENT

    return Math.min(100, Math.max(0, Math.round(percent)))
}

/** The ONLY place a volume percentage becomes an actual gain value — always within [0, MAX_GAIN]. */
export function gainFromVolumePercent(percent: number): number {
    return (clampVolumePercent(percent) / 100) * MAX_GAIN
}

/**
 * "Do not play tones during English pronunciation playback unless the user
 * explicitly enables simultaneous playback" — the tone must duck whenever
 * speech is playing, unless the learner opted into overlap.
 */
export function shouldDuckForSpeech(isTonePlaying: boolean, allowSimultaneousPlayback: boolean): boolean {
    return isTonePlaying && !allowSimultaneousPlayback
}
