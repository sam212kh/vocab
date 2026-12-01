import { describe, expect, it } from 'vitest'

import {
    DEFAULT_NOISE_COLOR,
    DEFAULT_PULSE_RATE_HZ,
    MAX_FREQUENCY_HZ,
    MAX_GAIN,
    MAX_PULSE_RATE_HZ,
    MIN_FREQUENCY_HZ,
    MIN_PULSE_RATE_HZ,
    NOISE_COLORS,
    PULSE_RATE_PRESETS,
    clampFrequency,
    clampPulseRate,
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

describe('clampPulseRate — isochronic pulse safety', () => {
    it('keeps an in-range rate unchanged (rounded)', () => {
        expect(clampPulseRate(10)).toBe(10)
        expect(clampPulseRate(4.6)).toBe(5)
    })

    it('clamps below the minimum instead of allowing separated clicks', () => {
        expect(clampPulseRate(-5)).toBe(MIN_PULSE_RATE_HZ)
        expect(clampPulseRate(0)).toBe(MIN_PULSE_RATE_HZ)
    })

    it('clamps above the maximum instead of allowing a buzz', () => {
        expect(clampPulseRate(999)).toBe(MAX_PULSE_RATE_HZ)
    })

    it('falls back to the default for garbage input', () => {
        expect(clampPulseRate(NaN)).toBe(DEFAULT_PULSE_RATE_HZ)
    })
})

describe('pulse-rate presets — named after marketing terms, not clinical claims', () => {
    it('every preset value is a valid, in-range pulse rate', () => {
        for (const preset of PULSE_RATE_PRESETS) {
            expect(clampPulseRate(preset.hz)).toBe(preset.hz)
        }
    })

    it('no preset label claims to treat or cure anything', () => {
        for (const preset of PULSE_RATE_PRESETS) {
            expect(preset.label.toLowerCase()).not.toMatch(/cure|treat|fix|heal/)
        }
    })
})

describe('ambient noise presets', () => {
    it('lists exactly Rain, Ocean, and Wind — never a recorded/fetched clip', () => {
        expect(NOISE_COLORS).toEqual(['rain', 'ocean', 'wind'])
    })

    it('defaults to a listed color', () => {
        expect(NOISE_COLORS).toContain(DEFAULT_NOISE_COLOR)
    })
})
