import { describe, expect, it } from 'vitest'

import {
    MAX_FREQUENCY_HZ,
    MAX_GAIN,
    MIN_FREQUENCY_HZ,
    clampFrequency,
    clampVolumePercent,
    gainFromVolumePercent,
    shouldDuckForSpeech,
} from './soundLabMath'

describe('clampFrequency', () => {
    it('keeps an in-range frequency unchanged (rounded)', () => {
        expect(clampFrequency(432)).toBe(432)
        expect(clampFrequency(440.6)).toBe(441)
    })

    it('clamps below the minimum instead of allowing an inaudible/unsafe low value', () => {
        expect(clampFrequency(-50)).toBe(MIN_FREQUENCY_HZ)
        expect(clampFrequency(0)).toBe(MIN_FREQUENCY_HZ)
    })

    it('clamps above the maximum', () => {
        expect(clampFrequency(999999)).toBe(MAX_FREQUENCY_HZ)
    })

    it('falls back to the default for garbage input, never NaN', () => {
        expect(clampFrequency(NaN)).toBeGreaterThan(0)
        expect(Number.isFinite(clampFrequency(Infinity))).toBe(true)
    })
})

describe('clampVolumePercent', () => {
    it('clamps to [0, 100]', () => {
        expect(clampVolumePercent(-10)).toBe(0)
        expect(clampVolumePercent(150)).toBe(100)
        expect(clampVolumePercent(42)).toBe(42)
    })
})

describe('gainFromVolumePercent — the actual safety ceiling', () => {
    it('100% volume NEVER exceeds MAX_GAIN, regardless of UI label', () => {
        expect(gainFromVolumePercent(100)).toBe(MAX_GAIN)
        expect(gainFromVolumePercent(100)).toBeLessThan(0.3)
    })

    it('0% volume is true silence', () => {
        expect(gainFromVolumePercent(0)).toBe(0)
    })

    it('scales linearly within the safe ceiling', () => {
        expect(gainFromVolumePercent(50)).toBeCloseTo(MAX_GAIN / 2, 5)
    })

    it('out-of-range input is clamped before scaling, never producing a gain above the ceiling', () => {
        expect(gainFromVolumePercent(500)).toBe(MAX_GAIN)
        expect(gainFromVolumePercent(-500)).toBe(0)
    })
})

describe('shouldDuckForSpeech — no interference with TTS playback', () => {
    it('ducks the tone while speech plays, by default', () => {
        expect(shouldDuckForSpeech(true, false)).toBe(true)
    })

    it('does not duck once the learner explicitly allows simultaneous playback', () => {
        expect(shouldDuckForSpeech(true, true)).toBe(false)
    })

    it('never ducks when the tone was not playing in the first place', () => {
        expect(shouldDuckForSpeech(false, false)).toBe(false)
        expect(shouldDuckForSpeech(false, true)).toBe(false)
    })
})
