<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'

import AppIcon from '../ui/AppIcon.vue'
import {
    useSoundLab,
    MAX_PULSE_RATE_HZ,
    MIN_PULSE_RATE_HZ,
    NOISE_COLORS,
    PULSE_RATE_PRESETS,
    SOUND_LAB_PRESETS,
} from '../../composables/useSoundLab'
import { shouldDuckForSpeech } from '../../services/soundLabMath'
import { useMemoryLabHistoryStore } from '../../stores/memoryLabHistory'
import { useLocale } from '../../services/locale'

const { t } = useLocale()
const soundLab = useSoundLab()
const historyStore = useMemoryLabHistoryStore()

const open = ref(false)
const sessionStartedAt = ref<number | null>(null)
const allowSimultaneousPlayback = ref(false)

/** Called by the parent around any English/Persian TTS playback — ducks the tone unless the learner opted into overlap. */
function pauseForSpeech() {
    if (shouldDuckForSpeech(soundLab.isPlaying.value, allowSimultaneousPlayback.value)) soundLab.duck()
}

function resumeAfterSpeech() {
    soundLab.unduck()
}

defineExpose({ pauseForSpeech, resumeAfterSpeech })

/*
 * Mobile browsers often suspend the AudioContext the instant
 * speechSynthesis starts talking, as if it had taken over the device's
 * one audio session — independent of our own gain-based duck/unduck.
 * With "Keep playing during word pronunciation too" on, there is no
 * duck to reverse, so this timer actively resumes the context a few
 * times a second for as long as both are true, recovering the tone as
 * fast as possible instead of leaving it silenced for good.
 */
let keepAliveTimer: ReturnType<typeof setInterval> | null = null

watch([() => soundLab.isPlaying.value, allowSimultaneousPlayback], ([playing, allow]) => {
    if (playing && allow) {
        if (!keepAliveTimer) keepAliveTimer = setInterval(() => soundLab.resumeIfSuspended(), 200)
    } else if (keepAliveTimer) {
        clearInterval(keepAliveTimer)
        keepAliveTimer = null
    }
})

/* Experiment-tracking fields — entirely subjective, never scored. */
const feltFocused = ref<boolean | null>(null)
const wordsRemembered = ref<number | null>(null)
const wouldUseAgain = ref<boolean | null>(null)
const observationSaved = ref(false)

function toggleOpen() {
    open.value = !open.value
}

function handleStart() {
    sessionStartedAt.value = Date.now()
    observationSaved.value = false
    soundLab.start()
}

function handleStop() {
    soundLab.stop()
    sessionStartedAt.value = null
}

function saveObservation() {
    if (!sessionStartedAt.value) return

    const durationSeconds = Math.max(1, Math.round((Date.now() - sessionStartedAt.value) / 1000))

    historyStore.recordExperiment({
        frequencyHz: soundLab.frequencyHz.value,
        toneType: soundLab.toneType.value,
        durationSeconds,
        feltFocused: feltFocused.value,
        wordsRememberedIndependently: wordsRemembered.value,
        wouldUseAgain: wouldUseAgain.value,
    })

    observationSaved.value = true
}

onUnmounted(() => {
    if (keepAliveTimer) clearInterval(keepAliveTimer)
    if (soundLab.isPlaying.value) handleStop()
})
</script>

<template>
    <div class="surface overflow-hidden">
        <button
            type="button"
            class="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left"
            :aria-expanded="open"
            @click="toggleOpen"
        >
            <span class="flex items-center gap-2.5">
                <AppIcon name="sparkle" :size="18" class="text-gray-400" />
                <span class="font-semibold text-gray-900">{{ t('memoryLab.soundLab.title') }}</span>
                <span class="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">{{ t('memoryLab.soundLab.experimentalBadge') }}</span>
            </span>
            <AppIcon name="chevron-right" :size="16" class="shrink-0 text-gray-300 transition" :class="open ? 'rotate-90' : ''" />
        </button>

        <div v-if="open" class="space-y-4 border-t border-gray-100 px-4 py-4">
            <p class="text-sm text-gray-500">{{ t('memoryLab.soundLab.description') }}</p>

            <p v-if="!soundLab.isSupported" class="text-sm text-amber-700">{{ t('memoryLab.soundLab.unsupported') }}</p>

            <template v-else>
                <div>
                    <p class="label mb-2">{{ t('memoryLab.soundLab.toneType') }}</p>
                    <div class="flex flex-wrap gap-2">
                        <button
                            type="button"
                            class="chip"
                            :aria-pressed="soundLab.toneType.value === 'continuous'"
                            @click="soundLab.setToneType('continuous')"
                        >
                            {{ t('memoryLab.soundLab.toneType.continuous') }}
                        </button>
                        <button
                            type="button"
                            class="chip"
                            :aria-pressed="soundLab.toneType.value === 'isochronic'"
                            @click="soundLab.setToneType('isochronic')"
                        >
                            {{ t('memoryLab.soundLab.toneType.isochronic') }}
                        </button>
                        <button
                            type="button"
                            class="chip"
                            :aria-pressed="soundLab.toneType.value === 'ambient'"
                            @click="soundLab.setToneType('ambient')"
                        >
                            {{ t('memoryLab.soundLab.toneType.ambient') }}
                        </button>
                    </div>
                </div>

                <div v-if="soundLab.toneType.value === 'ambient'">
                    <p class="label mb-2">{{ t('memoryLab.soundLab.noiseColor') }}</p>
                    <div class="flex flex-wrap gap-2">
                        <button
                            v-for="color in NOISE_COLORS"
                            :key="color"
                            type="button"
                            class="chip"
                            :aria-pressed="soundLab.noiseColor.value === color"
                            @click="soundLab.setNoiseColor(color)"
                        >
                            {{ t(`memoryLab.soundLab.noiseColor.${color}`) }}
                        </button>
                    </div>
                    <p class="mt-1 text-xs text-gray-400">{{ t('memoryLab.soundLab.ambientDisclaimer') }}</p>
                </div>

                <div v-if="soundLab.toneType.value === 'isochronic'">
                    <p class="label mb-2">{{ t('memoryLab.soundLab.pulseRate') }}</p>
                    <div class="flex flex-wrap gap-2">
                        <button
                            v-for="preset in PULSE_RATE_PRESETS"
                            :key="preset.hz"
                            type="button"
                            class="chip"
                            :aria-pressed="soundLab.pulseRateHz.value === preset.hz"
                            @click="soundLab.setPulseRate(preset.hz)"
                        >
                            {{ preset.label }}
                        </button>
                    </div>
                    <div class="mt-3 flex items-center gap-3">
                        <input
                            type="range"
                            :min="MIN_PULSE_RATE_HZ"
                            :max="MAX_PULSE_RATE_HZ"
                            step="1"
                            :value="soundLab.pulseRateHz.value"
                            class="w-full"
                            :aria-label="t('memoryLab.soundLab.pulseRate')"
                            @input="soundLab.setPulseRate(Number(($event.target as HTMLInputElement).value))"
                        />
                        <span class="w-16 shrink-0 text-right text-sm tabular-nums text-gray-600" dir="ltr">{{ soundLab.pulseRateHz.value }} Hz</span>
                    </div>
                    <p class="mt-1 text-xs text-gray-400">{{ t('memoryLab.soundLab.pulseRatePresetsDisclaimer') }}</p>
                </div>

                <div v-if="soundLab.toneType.value !== 'ambient'">
                    <p class="label mb-2">{{ t('memoryLab.soundLab.frequency') }}</p>
                    <div class="flex flex-wrap gap-2">
                        <button
                            v-for="preset in SOUND_LAB_PRESETS"
                            :key="preset.hz"
                            type="button"
                            class="chip"
                            :aria-pressed="soundLab.frequencyHz.value === preset.hz"
                            @click="soundLab.setFrequency(preset.hz)"
                        >
                            {{ preset.label }}
                        </button>
                    </div>
                    <div class="mt-3 flex items-center gap-3">
                        <input
                            type="range"
                            min="20"
                            max="2000"
                            step="1"
                            :value="soundLab.frequencyHz.value"
                            class="w-full"
                            :aria-label="t('memoryLab.soundLab.customFrequency')"
                            @input="soundLab.setFrequency(Number(($event.target as HTMLInputElement).value))"
                        />
                        <span class="w-16 shrink-0 text-right text-sm tabular-nums text-gray-600" dir="ltr">{{ soundLab.frequencyHz.value }} Hz</span>
                    </div>
                </div>

                <div>
                    <p class="label mb-2">{{ t('memoryLab.soundLab.volume') }}</p>
                    <div class="flex items-center gap-3">
                        <input
                            type="range"
                            min="0"
                            max="100"
                            step="1"
                            :value="soundLab.volumePercent.value"
                            class="w-full"
                            :aria-label="t('memoryLab.soundLab.volume')"
                            @input="soundLab.setVolume(Number(($event.target as HTMLInputElement).value))"
                        />
                        <span class="w-12 shrink-0 text-right text-sm tabular-nums text-gray-600" dir="ltr">{{ soundLab.volumePercent.value }}%</span>
                    </div>
                    <p class="mt-1 text-xs text-gray-400">{{ t('memoryLab.soundLab.volumeHint') }}</p>
                </div>

                <div class="flex flex-wrap items-center gap-3">
                    <button v-if="!soundLab.isPlaying.value" type="button" class="btn-primary" @click="handleStart">
                        ▶ {{ t('memoryLab.soundLab.play') }}
                    </button>
                    <button v-else type="button" class="rounded-lg bg-red-600 px-6 py-2 text-white hover:bg-red-700" @click="handleStop">
                        ■ {{ t('memoryLab.soundLab.stop') }}
                    </button>
                    <button type="button" class="btn-ghost" @click="soundLab.resetToDefault">
                        {{ t('memoryLab.soundLab.reset') }}
                    </button>
                </div>

                <p v-if="soundLab.error.value" class="text-sm text-red-600">{{ soundLab.error.value }}</p>

                <label class="flex items-center gap-2 text-sm text-gray-600">
                    <input v-model="allowSimultaneousPlayback" type="checkbox" />
                    {{ t('memoryLab.soundLab.allowSimultaneous') }}
                </label>

                <p class="text-xs text-gray-400">{{ t('memoryLab.soundLab.disclaimer') }}</p>

                <div v-if="sessionStartedAt && !observationSaved" class="space-y-3 border-t border-gray-100 pt-4">
                    <p class="label">{{ t('memoryLab.soundLab.trackExperiment') }}</p>

                    <div class="flex flex-wrap gap-2">
                        <button type="button" class="chip" :aria-pressed="feltFocused === true" @click="feltFocused = true">{{ t('memoryLab.soundLab.feltFocusedYes') }}</button>
                        <button type="button" class="chip" :aria-pressed="feltFocused === false" @click="feltFocused = false">{{ t('memoryLab.soundLab.feltFocusedNo') }}</button>
                    </div>

                    <label class="block text-sm text-gray-600">
                        {{ t('memoryLab.soundLab.wordsRemembered') }}
                        <input v-model.number="wordsRemembered" type="number" min="0" class="field mt-1 w-24" />
                    </label>

                    <div class="flex flex-wrap gap-2">
                        <button type="button" class="chip" :aria-pressed="wouldUseAgain === true" @click="wouldUseAgain = true">{{ t('memoryLab.soundLab.useAgainYes') }}</button>
                        <button type="button" class="chip" :aria-pressed="wouldUseAgain === false" @click="wouldUseAgain = false">{{ t('memoryLab.soundLab.useAgainNo') }}</button>
                    </div>

                    <button type="button" class="btn-primary" @click="saveObservation">{{ t('memoryLab.soundLab.saveObservation') }}</button>
                </div>
                <p v-else-if="observationSaved" class="text-sm text-green-700">{{ t('memoryLab.soundLab.observationSaved') }}</p>
            </template>
        </div>
    </div>
</template>
