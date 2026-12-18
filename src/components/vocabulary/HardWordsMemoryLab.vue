<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'

import AppIcon from '../ui/AppIcon.vue'
import HardWordButton from './HardWordButton.vue'
import SpeechButton from '../ui/SpeechButton.vue'
import SoundLab from './SoundLab.vue'

import { useMemoryLabSession } from '../../composables/useMemoryLabSession'
import { useSpeakingPractice } from '../../composables/useSpeakingPractice'
import { useListenRepeat } from '../../composables/useListenRepeat'
import { getSpeechRate, speakAsync, stop as stopSpeech } from '../../services/speech'
import { playPersianPronunciation, stopPersianPronunciation } from '../../services/persianPronunciation'
import { getMeanings, formatMeaningsInline } from '../../services/vocabularyMeanings'
import { SESSION_MODE_WORD_COUNT } from '../../services/hardWordsSession'
import { SELF_ASSESSMENT_OPTIONS } from '../../services/memoryTechniques'
import { useLocale } from '../../services/locale'

import type { SessionMode } from '../../services/hardWordsSession'
import type { SelfAssessment } from '../../services/memoryTechniques'
import type { Word } from '../../types/vocabulary'

const props = defineProps<{ words: Word[] }>()

const { t } = useLocale()

const SLOW_RATE = 0.6

type StepId = 'recall' | 'listen' | 'repeat' | 'meaning-recall' | 'context' | 'independent-use' | 'result'
const STEPS: StepId[] = ['recall', 'listen', 'repeat', 'meaning-recall', 'context', 'independent-use', 'result']

const session = useMemoryLabSession(props.words)
const speaking = useSpeakingPractice()

const stepIndex = ref(0)
const currentStep = computed<StepId>(() => STEPS[stepIndex.value])

const revealed = ref(false)
const isPlayingAudio = ref(false)
const meaningInputs = ref<string[]>([])
const meaningResult = ref<{ matchedByInput: boolean[]; allCorrect: boolean } | null>(null)
const sentenceInput = ref('')
const sentenceResult = ref<boolean | null>(null)
const repeatRecorded = ref(false)

const SELECTABLE_MODES: SessionMode[] = ['quick', 'standard', 'intensive']

/* Just Listen — no steps, no quizzes, no self-assessment. Reuses the exact
   passive playback loop from Listen & Repeat lesson mode (`useListenRepeat`):
   English x3, then every Persian meaning in order, then the next word. */
const justListening = ref(false)
const listenRepeatWords = computed(() => props.words)
const listenRepeat = useListenRepeat(listenRepeatWords)
const justListenCurrentWord = computed(() => listenRepeatWords.value[listenRepeat.currentIndex.value] ?? null)

function startJustListening() {
    justListening.value = true
}

function exitJustListening() {
    listenRepeat.stop()
    justListening.value = false
}

const soundLabRef = ref<InstanceType<typeof SoundLab> | null>(null)

/* The passive player's "speaking" window spans the whole continuous loop
   (English + every meaning + the gap before the next word), not just a
   single utterance — ducking for its full duration is the simple, safe
   choice here rather than re-deriving per-utterance timing. */
watch(listenRepeat.isPlaying, playing => {
    if (playing) soundLabRef.value?.pauseForSpeech()
    else soundLabRef.value?.resumeAfterSpeech()
})

function resetWordState() {
    revealed.value = false
    meaningInputs.value = Array(session.currentMeaningTarget.value.expectedCount || 1).fill('')
    meaningResult.value = null
    sentenceInput.value = ''
    sentenceResult.value = null
    repeatRecorded.value = false
    speaking.reset()
    stopMeaningsPlayback()
}

function startSession(mode: SessionMode) {
    session.startSession(mode, SESSION_MODE_WORD_COUNT[mode])
    stepIndex.value = 0
    resetWordState()
}

watch(session.currentWord, () => resetWordState())

function nextStep() {
    if (stepIndex.value < STEPS.length - 1) stepIndex.value++
}

/* Step 1 — Recall */
const recallInstruction = computed(() => {
    switch (session.currentTechnique.value) {
        case 'reverse-recall': return t('memoryLab.recall.reverse')
        case 'audio-recall': return t('memoryLab.recall.audio')
        case 'context-recall': return t('memoryLab.recall.context')
        case 'sentence-production': return t('memoryLab.recall.sentenceProduction')
        default: return t('memoryLab.recall.active')
    }
})

/* Step 2 — Listen */
async function playWord(rate: number) {
    if (!session.currentWord.value) return
    isPlayingAudio.value = true
    await speakAsync(session.currentWord.value.word, 'en-US', { rate })
    isPlayingAudio.value = false
}

function pauseAudio() {
    stopSpeech()
    isPlayingAudio.value = false
}

const isPlayingMeanings = ref(false)
const MEANING_GAP_MS = 350

/** Every displayed meaning, spoken in the exact same order shown on screen, with a pause between — same rule `useListenRepeat.ts` already follows for lesson mode. */
async function playAllMeanings() {
    if (isPlayingMeanings.value) return

    isPlayingMeanings.value = true

    for (const entry of session.currentMeanings.value) {
        if (!isPlayingMeanings.value) break

        try {
            await playPersianPronunciation(entry.text)
        } catch {
            /* some meanings may not have a Persian recording — move on, don't stall. */
        }

        await new Promise(resolve => setTimeout(resolve, MEANING_GAP_MS))
    }

    isPlayingMeanings.value = false
}

function stopMeaningsPlayback() {
    isPlayingMeanings.value = false
    stopPersianPronunciation()
}

watch([isPlayingAudio, isPlayingMeanings], ([audio, meanings]) => {
    if (audio || meanings) soundLabRef.value?.pauseForSpeech()
    else soundLabRef.value?.resumeAfterSpeech()
})

/* Step 3 — Repeat */
async function startRepeatAttempt() {
    await speaking.startListening()
    if (speaking.transcript.value) {
        session.recordRepeatAttempt(speaking.confidence.value || null)
        repeatRecorded.value = true
    }
}

const transcriptLooksLikeWord = computed(() => {
    if (!session.currentWord.value || !speaking.transcript.value) return null
    return speaking.transcript.value.trim().toLowerCase() === session.currentWord.value.word.trim().toLowerCase()
})

/* Step 4 — Meaning Recall */
function submitMeaning() {
    meaningResult.value = session.submitMeaningRecall(meaningInputs.value)
}

/* Step 5 — Context */
const contextExample = computed(() => session.currentWord.value?.examples?.[0] ?? null)

const highlightedExample = computed(() => {
    const word = session.currentWord.value
    const example = contextExample.value
    if (!word || !example) return ''

    const pattern = new RegExp(`(${escapeRegExp(word.word)})`, 'i')
    return example.english.replace(pattern, '<mark>$1</mark>')
})

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/* Step 6 — Independent Use */
function submitSentence() {
    sentenceResult.value = session.submitSentenceProduction(sentenceInput.value)
}

function skipSentence() {
    sentenceResult.value = null
    nextStep()
}

/* Step 7 — Memory Result */
function chooseAssessment(assessment: SelfAssessment) {
    session.recordSelfAssessment(assessment)
    session.nextWord()
    stepIndex.value = 0
}

onUnmounted(() => {
    pauseAudio()
    stopMeaningsPlayback()
    listenRepeat.stop()
})
</script>

<template>
    <div class="space-y-6">
        <!-- Just Listen — passive playback, no steps, no quizzes -->
        <div v-if="justListening" class="surface space-y-4 p-6 text-center">
            <div class="flex items-center justify-between text-sm text-gray-500">
                <button type="button" class="btn-ghost text-sm" @click="exitJustListening">← {{ t('memoryLab.justListen.back') }}</button>
                <span>{{ t('memoryLab.position', { current: listenRepeat.currentNumber.value, total: listenRepeat.total.value }) }}</span>
            </div>

            <div class="h-1.5 overflow-hidden rounded-full bg-gray-200">
                <div class="h-full rounded-full bg-accent transition-all duration-300" :style="{ width: `${listenRepeat.progressPercent.value}%` }" />
            </div>

            <template v-if="justListenCurrentWord">
                <h2 class="text-3xl font-bold text-gray-900">{{ justListenCurrentWord.word }}</h2>
                <div class="fa-text text-lg text-gray-600" lang="fa" dir="rtl">
                    {{ formatMeaningsInline(getMeanings(justListenCurrentWord)) }}
                </div>
            </template>

            <div class="flex flex-wrap items-center justify-center gap-3">
                <button type="button" class="rounded-lg border px-4 py-2 hover:bg-gray-50" @click="listenRepeat.previous">⏮ {{ t('memoryLab.justListen.previous') }}</button>
                <button v-if="!listenRepeat.isPlaying.value" type="button" class="btn-primary" @click="listenRepeat.start">▶ {{ t('memoryLab.listen.play') }}</button>
                <button v-else type="button" class="rounded-lg bg-red-600 px-6 py-2 text-white hover:bg-red-700" @click="listenRepeat.stop">⏸ {{ t('memoryLab.listen.pause') }}</button>
                <button type="button" class="rounded-lg border px-4 py-2 hover:bg-gray-50" @click="listenRepeat.next">⏭ {{ t('memoryLab.justListen.next') }}</button>
            </div>
        </div>

        <!-- Session picker -->
        <div v-else-if="!session.started.value" class="surface space-y-4 p-6 text-center">
            <h2 class="text-lg font-semibold text-gray-900">{{ t('memoryLab.chooseMode') }}</h2>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                    v-for="mode in SELECTABLE_MODES"
                    :key="mode"
                    type="button"
                    class="rounded-xl border border-gray-200 bg-white p-4 text-left transition hover:border-accent/50 hover:bg-accent-soft"
                    @click="startSession(mode)"
                >
                    <div class="font-semibold text-gray-900">{{ t(`memoryLab.mode.${mode}.title`) }}</div>
                    <div class="mt-1 text-sm text-gray-500">{{ t(`memoryLab.mode.${mode}.description`) }}</div>
                </button>
            </div>
            <button type="button" class="btn-ghost text-sm" @click="startJustListening">{{ t('memoryLab.justListen.start') }}</button>
        </div>

        <!-- Session complete -->
        <div v-else-if="session.sessionComplete.value" class="surface space-y-4 p-8 text-center">
            <div class="text-4xl">🎉</div>
            <h2 class="text-lg font-semibold text-gray-900">{{ t('memoryLab.sessionComplete') }}</h2>
            <button type="button" class="btn-primary" @click="session.started.value = false">{{ t('memoryLab.newSession') }}</button>
        </div>

        <!-- Active session -->
        <div v-else-if="session.currentWord.value" class="space-y-4">
            <div class="flex items-center justify-between text-sm text-gray-500">
                <span>{{ t('memoryLab.position', { current: session.position.value + 1, total: session.sessionLength.value }) }}</span>
                <span class="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">{{ t(`memoryLab.technique.${session.currentTechnique.value}`) }}</span>
            </div>

            <div class="h-1.5 overflow-hidden rounded-full bg-gray-200">
                <div class="h-full rounded-full bg-accent transition-all duration-300" :style="{ width: `${((session.position.value) / Math.max(1, session.sessionLength.value)) * 100}%` }" />
            </div>

            <div class="mx-auto max-w-xl rounded-2xl border bg-white p-6 text-center shadow-sm sm:p-8">
                <p class="text-xs font-medium uppercase tracking-wide text-gray-400">{{ t(`memoryLab.step.${currentStep}`) }}</p>

                <!-- Step 1: Recall -->
                <section v-if="currentStep === 'recall'" class="mt-4 space-y-4">
                    <p class="text-sm text-gray-500">{{ recallInstruction }}</p>

                    <template v-if="session.currentTechnique.value === 'reverse-recall'">
                        <div class="fa-text text-lg text-gray-700" lang="fa">{{ formatMeaningsInline(session.currentMeanings.value) }}</div>
                        <h2 v-if="revealed" class="flex items-center justify-center gap-1.5 text-3xl font-bold text-gray-900">
                            {{ session.currentWord.value.word }}
                            <SpeechButton :text="session.currentWord.value.word" lang="en-US" />
                        </h2>
                    </template>
                    <template v-else-if="session.currentTechnique.value === 'audio-recall'">
                        <button type="button" class="btn-primary" @click="playWord(getSpeechRate())">▶ {{ t('memoryLab.listen.play') }}</button>
                        <h2 v-if="revealed" class="text-3xl font-bold text-gray-900">{{ session.currentWord.value.word }}</h2>
                    </template>
                    <template v-else-if="session.currentTechnique.value === 'context-recall'">
                        <div v-if="contextExample" class="flex items-start gap-1.5">
                            <p class="flex-1 wrap-anywhere text-lg text-gray-800" dir="ltr" lang="en" v-html="highlightedExample" />
                            <SpeechButton :text="contextExample.english" lang="en-US" />
                        </div>
                        <div v-if="revealed" class="fa-text mt-2 text-gray-600" lang="fa">{{ formatMeaningsInline(session.currentMeanings.value) }}</div>
                    </template>
                    <template v-else>
                        <h2 class="flex items-center justify-center gap-1.5 text-3xl font-bold text-gray-900">
                            {{ session.currentWord.value.word }}
                            <SpeechButton :text="session.currentWord.value.word" lang="en-US" />
                        </h2>
                        <div v-if="revealed" class="fa-text text-gray-600" lang="fa">{{ formatMeaningsInline(session.currentMeanings.value) }}</div>
                    </template>

                    <button v-if="!revealed" type="button" class="btn-ghost" @click="revealed = true">{{ t('memoryLab.reveal') }}</button>
                    <button v-else type="button" class="btn-ghost text-sm" :disabled="isPlayingMeanings" @click="playAllMeanings">🔊 {{ t('memoryLab.playMeanings') }}</button>
                    <div>
                        <button type="button" class="btn-primary" @click="nextStep">{{ t('memoryLab.continue') }}</button>
                    </div>
                </section>

                <!-- Step 2: Listen -->
                <section v-else-if="currentStep === 'listen'" class="mt-4 space-y-4">
                    <h3 class="text-2xl font-bold text-gray-900">{{ session.currentWord.value.word }}</h3>
                    <div class="flex flex-wrap justify-center gap-3">
                        <button type="button" class="rounded-lg border px-4 py-2 hover:bg-gray-50" :disabled="isPlayingAudio" @click="playWord(getSpeechRate())">▶ {{ t('memoryLab.listen.normal') }}</button>
                        <button type="button" class="rounded-lg border px-4 py-2 hover:bg-gray-50" :disabled="isPlayingAudio" @click="playWord(SLOW_RATE)">🐢 {{ t('memoryLab.listen.slow') }}</button>
                        <button type="button" class="rounded-lg border px-4 py-2 hover:bg-gray-50" :disabled="isPlayingAudio" @click="playWord(getSpeechRate())">↻ {{ t('memoryLab.listen.replay') }}</button>
                        <button type="button" class="rounded-lg border px-4 py-2 hover:bg-gray-50" @click="pauseAudio">⏸ {{ t('memoryLab.listen.pause') }}</button>
                    </div>
                    <button type="button" class="btn-primary" @click="nextStep">{{ t('memoryLab.continue') }}</button>
                </section>

                <!-- Step 3: Repeat -->
                <section v-else-if="currentStep === 'repeat'" class="mt-4 space-y-4">
                    <h3 class="text-2xl font-bold text-gray-900">{{ session.currentWord.value.word }}</h3>
                    <p class="text-sm text-gray-500">{{ t('memoryLab.repeat.instruction') }}</p>

                    <template v-if="speaking.isSupported">
                        <button type="button" class="btn-primary" :disabled="speaking.isListening.value" @click="startRepeatAttempt">
                            🎤 {{ speaking.isListening.value ? t('memoryLab.repeat.listening') : t('memoryLab.repeat.start') }}
                        </button>
                        <p v-if="speaking.transcript.value" class="text-sm text-gray-600">
                            {{ t('memoryLab.repeat.heard', { transcript: speaking.transcript.value }) }}
                            <span v-if="transcriptLooksLikeWord === true" class="text-green-700">· {{ t('memoryLab.repeat.transcriptMatch') }}</span>
                            <span v-else-if="transcriptLooksLikeWord === false" class="text-gray-500">· {{ t('memoryLab.repeat.transcriptDifferent') }}</span>
                        </p>
                        <p class="text-xs text-gray-400">{{ t('memoryLab.repeat.disclaimer') }}</p>
                    </template>
                    <p v-else class="text-sm text-gray-500">{{ t('memoryLab.repeat.unsupported') }}</p>

                    <button type="button" class="btn-primary" @click="nextStep">{{ t('memoryLab.continue') }}</button>
                </section>

                <!-- Step 4: Meaning Recall -->
                <section v-else-if="currentStep === 'meaning-recall'" class="mt-4 space-y-4">
                    <h3 class="text-2xl font-bold text-gray-900">{{ session.currentWord.value.word }}</h3>
                    <p class="text-sm text-gray-500">{{ t('memoryLab.meaningRecall.promptOne') }}</p>

                    <div v-if="!meaningResult" class="space-y-2">
                        <input
                            v-for="(_, index) in meaningInputs"
                            :key="index"
                            v-model="meaningInputs[index]"
                            type="text"
                            class="field fa-text w-full"
                            dir="rtl"
                            lang="fa"
                            :placeholder="t('memoryLab.meaningRecall.placeholder', { n: index + 1 })"
                        />
                        <button type="button" class="btn-primary" @click="submitMeaning">{{ t('memoryLab.meaningRecall.submit') }}</button>
                    </div>

                    <div v-else class="space-y-2">
                        <p :class="meaningResult.allCorrect ? 'text-green-700' : 'text-amber-700'" class="text-sm font-medium">
                            {{ meaningResult.allCorrect ? t('memoryLab.meaningRecall.allCorrect') : t('memoryLab.meaningRecall.someMissed') }}
                        </p>
                        <p class="label">{{ t('memoryLab.meaningRecall.everyMeaning') }}</p>
                        <ul class="fa-text space-y-1 text-gray-700" lang="fa" dir="rtl">
                            <li v-for="meaning in session.currentMeanings.value" :key="meaning.text">{{ meaning.text }}</li>
                        </ul>
                        <button type="button" class="btn-ghost text-sm" :disabled="isPlayingMeanings" @click="playAllMeanings">🔊 {{ t('memoryLab.playMeanings') }}</button>
                        <div>
                            <button type="button" class="btn-primary" @click="nextStep">{{ t('memoryLab.continue') }}</button>
                        </div>
                    </div>
                </section>

                <!-- Step 5: Context -->
                <section v-else-if="currentStep === 'context'" class="mt-4 space-y-4 text-left" dir="ltr">
                    <template v-if="contextExample">
                        <div class="flex items-start gap-1.5">
                            <p class="flex-1 wrap-anywhere text-lg text-gray-900" lang="en" v-html="highlightedExample" />
                            <SpeechButton :text="contextExample.english" lang="en-US" />
                        </div>
                        <p class="fa-text wrap-anywhere text-gray-600" lang="fa" dir="rtl">{{ contextExample.persian }}</p>
                    </template>
                    <p v-else class="text-sm text-gray-500">{{ t('memoryLab.context.none') }}</p>
                    <button type="button" class="btn-primary" @click="nextStep">{{ t('memoryLab.continue') }}</button>
                </section>

                <!-- Step 6: Independent Use -->
                <section v-else-if="currentStep === 'independent-use'" class="mt-4 space-y-4">
                    <h3 class="flex items-center gap-1.5 text-2xl font-bold text-gray-900">
                        {{ session.currentWord.value.word }}
                        <SpeechButton :text="session.currentWord.value.word" lang="en-US" />
                    </h3>
                    <p class="text-sm text-gray-500">{{ t('memoryLab.independentUse.prompt') }}</p>

                    <div v-if="sentenceResult === null" class="space-y-2">
                        <textarea v-model="sentenceInput" rows="2" class="field w-full" dir="ltr" lang="en" :placeholder="t('memoryLab.independentUse.placeholder')" />
                        <div class="flex justify-center gap-3">
                            <button type="button" class="btn-primary" @click="submitSentence">{{ t('memoryLab.independentUse.submit') }}</button>
                            <button type="button" class="btn-ghost" @click="skipSentence">{{ t('memoryLab.skip') }}</button>
                        </div>
                    </div>
                    <div v-else class="space-y-2">
                        <p :class="sentenceResult ? 'text-green-700' : 'text-amber-700'" class="text-sm font-medium">
                            {{ sentenceResult ? t('memoryLab.independentUse.used') : t('memoryLab.independentUse.notUsed') }}
                        </p>
                        <button type="button" class="btn-primary" @click="nextStep">{{ t('memoryLab.continue') }}</button>
                    </div>
                </section>

                <!-- Step 7: Memory Result -->
                <section v-else-if="currentStep === 'result'" class="mt-4 space-y-4">
                    <h3 class="text-2xl font-bold text-gray-900">{{ session.currentWord.value.word }}</h3>
                    <p class="text-sm text-gray-500">{{ t('memoryLab.result.prompt') }}</p>
                    <div class="grid grid-cols-1 gap-2">
                        <button
                            v-for="assessment in SELF_ASSESSMENT_OPTIONS"
                            :key="assessment"
                            type="button"
                            class="rounded-lg border border-gray-200 px-4 py-2.5 text-sm hover:bg-gray-50"
                            @click="chooseAssessment(assessment)"
                        >
                            {{ t(`memoryLab.assessment.${assessment}`) }}
                        </button>
                    </div>
                </section>

                <div v-if="currentStep !== 'result'" class="mt-6 flex items-center justify-center border-t border-gray-100 pt-4">
                    <HardWordButton
                        :word-id="session.currentWord.value.word"
                        :meaning="session.currentWord.value.meaning"
                        :meanings="session.currentMeanings.value.map(m => m.text)"
                        :source="{ module: 'memory-lab', courseId: session.currentWord.value.courseId, lessonId: session.currentWord.value.lessonId }"
                    />
                </div>
            </div>
        </div>

        <SoundLab ref="soundLabRef" />
    </div>
</template>
