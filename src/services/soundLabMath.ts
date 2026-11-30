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
