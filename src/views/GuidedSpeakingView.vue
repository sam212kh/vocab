<script setup lang="ts">
import AppIcon from '../components/ui/AppIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import { loadSpeakingManifest } from '../services/speakingContent'
import { buildSpeakingCurriculum } from '../services/speakingCurriculum'
import { checkPronunciation, SPEAKING_PASS_SCORE } from '../services/pronunciation'
import { useSpeakingPractice } from '../composables/useSpeakingPractice'
import { usePerformanceStore } from '../stores/performance'
import { useSpeakingProgressStore } from '../stores/speakingProgress'

import SpeechButton from '../components/ui/SpeechButton.vue'
import { useLocale } from '../services/locale'

import type { SpeakingStep, SpeakingTopic } from '../types/speaking'

const performanceStore = usePerformanceStore()
const speakingProgressStore = useSpeakingProgressStore()
const { t, isPersian } = useLocale()

/** Legacy manifest entries may still lack a Persian pair — falls back to English rather than rendering blank. */
function topicTitle(topic: SpeakingTopic) {
    return isPersian.value && topic.titlePersian ? topic.titlePersian : topic.title
}

function topicDescription(topic: SpeakingTopic) {
    return isPersian.value && topic.descriptionPersian ? topic.descriptionPersian : topic.description
}

const topics = ref<SpeakingTopic[]>([])
const loading = ref(false)
const error = ref('')

const activeTopic = ref<SpeakingTopic | null>(null)
const stepIndex = ref(0)

interface StepRecord {
    step: SpeakingStep
    transcript: string
    inputMethod: 'voice' | 'text'
    /** Only set for repeat steps (transcript match score, not phoneme-level). */
    score: number | null
}

const records = ref<StepRecord[]>([])
const finished = ref(false)
const responseDraft = ref('')
const responseInputMethod = ref<'voice' | 'text'>('text')

const {
    isSupported,
    isListening,
    transcript,
    error: speechError,
    startListening,
    reset,
} = useSpeakingPractice()

const currentStep = computed(() => activeTopic.value?.steps[stepIndex.value] ?? null)

const currentRecord = computed(() =>
    records.value.length > stepIndex.value ? records.value[stepIndex.value] : null
)

const curriculumTopics = computed(() => buildSpeakingCurriculum(topics.value))

function openTopic(topic: SpeakingTopic) {
    activeTopic.value = topic
    stepIndex.value = 0
    records.value = []
    finished.value = false
    responseDraft.value = ''
    responseInputMethod.value = 'text'
    reset()
    speakingProgressStore.touch(topic.id)
}

async function recordVoice() {
    const step = currentStep.value

    if (!step || isListening.value) return

    reset()

    await startListening()

    if (!transcript.value) return

    if (transcript.value) {
        responseDraft.value = transcript.value
        responseInputMethod.value = 'voice'
    }
}

function submitResponse() {
    const step = currentStep.value
    const answer = responseDraft.value.trim()

    if (!step || !answer) return

    const score = step.kind === 'repeat'
        ? checkPronunciation(step.prompt, answer).score
        : null

    records.value[stepIndex.value] = {
        step,
        transcript: answer,
        inputMethod: responseInputMethod.value,
        score,
    }

    /*
     * Only repeat steps have an objective transcript comparison. Open
     * responses remain independent production attempts without an automatic
     * correctness claim. Typed answers never become speaking evidence.
     */
    if (step.kind === 'repeat' && responseInputMethod.value === 'voice' && score !== null) {
        performanceStore.record({
            skill: 'speaking',
            activityId: `${activeTopic.value?.id}-step-${stepIndex.value}`,
            lessonId: activeTopic.value?.id ?? null,
            difficulty: activeTopic.value?.difficulty ?? null,
            result: score >= SPEAKING_PASS_SCORE ? 'correct' : 'incorrect',
            confidence: score / 100,
        })
    }

    responseDraft.value = ''
    reset()
}

function retry() {
    records.value.splice(stepIndex.value, 1)
    responseDraft.value = ''
    responseInputMethod.value = 'text'
    reset()
}

function nextStep() {
    if (!activeTopic.value) return

    reset()
    speakingProgressStore.recordProgress(activeTopic.value.id, stepIndex.value + 1, activeTopic.value.steps.length)

    if (stepIndex.value < activeTopic.value.steps.length - 1) {
        stepIndex.value++
        return
    }

    finished.value = true
}

function backToList() {
    activeTopic.value = null
    records.value = []
    stepIndex.value = 0
    finished.value = false
    responseDraft.value = ''
    reset()
}

onMounted(async () => {
    loading.value = true

    try {
        topics.value = (await loadSpeakingManifest()).topics
    } catch (err) {
        error.value = err instanceof Error ? err.message : 'Failed to load speaking topics'
    } finally {
        loading.value = false
    }
})
</script>

<template>
    <div class="mx-auto max-w-3xl">
        <div v-if="error" class="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
            {{ error }}
        </div>

        <!-- LIST -->
        <div v-if="!activeTopic">
            <div class="mb-8">
                <h1>{{ t('guidedSpeaking.title') }}</h1>
                <p class="mt-2 text-gray-500">
                    {{ t('guidedSpeaking.description') }}
                    <RouterLink to="/speaking-practice" class="underline hover:text-black">{{ t('guidedSpeaking.speakingPracticeLink') }}</RouterLink>.
                </p>
            </div>

            <p v-if="!isSupported" class="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700">
                {{ t('guidedSpeaking.unsupported') }}
            </p>

            <div v-if="loading" class="py-12 text-center text-gray-500">{{ t('guidedSpeaking.loading') }}</div>

            <div class="grid gap-3">
                <button
                v-for="topic in curriculumTopics"
                    :key="topic.id"
                    type="button"
                    class="rounded-2xl border border-gray-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                    @click="openTopic(topic)"
                >
                    <div class="flex items-start justify-between gap-2">
                        <p class="font-semibold text-gray-900">{{ topicTitle(topic) }}</p>
                        <span class="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500">
                            {{ topic.cefrLevel }}
                        </span>
                    </div>
                    <p v-if="topic.description" class="mt-1 text-sm text-gray-500">{{ topicDescription(topic) }}</p>
                    <p class="mt-2 text-xs text-gray-400">
                        <span v-if="speakingProgressStore.forTopic(topic.id)?.completedAt" class="font-semibold text-green-600">{{ t('guidedSpeaking.completed') }}</span>
                        <span v-else-if="speakingProgressStore.stepsDone(topic.id)">{{ t('guidedSpeaking.stepsProgress', { done: speakingProgressStore.stepsDone(topic.id), total: topic.steps.length }) }}</span>
                        <span v-else>{{ t('guidedSpeaking.stepsCount', { count: topic.steps.length }) }}</span>
                        <span v-if="topic.estimatedDuration"> · {{ t('guidedSpeaking.minutes', { count: topic.estimatedDuration }) }}</span>
                    </p>
                </button>
            </div>
        </div>

        <!-- SESSION COMPLETE -->
        <div v-else-if="finished">
            <div class="rounded-2xl border bg-white p-10 text-center shadow-sm">
                <span class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent-ink"><AppIcon name="mic" :size="26" /></span>
                <h2 class="mt-4 text-2xl font-bold">{{ t('guidedSpeaking.topicComplete') }}</h2>
                <p class="mt-2 text-gray-500">{{ t('guidedSpeaking.reviewBelow') }}</p>
                <button
                    type="button"
                    class="btn-primary btn-lg mt-6"
                    @click="backToList"
                >
                    {{ t('guidedSpeaking.allTopics') }}
                </button>
            </div>

            <div class="mt-6 space-y-3">
                <div
                    v-for="(record, index) in records"
                    :key="index"
                    class="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
                >
                    <p class="text-sm text-gray-500">{{ record.step.prompt }}</p>
                    <p class="mt-2 font-medium text-gray-900">{{ record.transcript || t('guidedSpeaking.noTranscript') }}</p>
                    <p v-if="record.score !== null" class="mt-1 text-xs text-gray-400">
                        {{ t('guidedSpeaking.transcriptMatch', { score: record.score }) }}
                    </p>
                </div>
            </div>
        </div>

        <!-- STEP -->
        <div v-else-if="currentStep">
            <div class="mb-6 flex items-center justify-between text-sm text-gray-500">
                <button type="button" class="hover:text-black" @click="backToList">
                    ← {{ topicTitle(activeTopic) }}
                </button>
                <span>{{ t('guidedSpeaking.stepOf', { current: stepIndex + 1, total: activeTopic.steps.length }) }}</span>
            </div>

            <div class="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
                <p class="text-sm font-medium uppercase tracking-wide text-gray-400">
                    {{ currentStep.kind === 'repeat' ? t('guidedSpeaking.repeatSentence') : t('guidedSpeaking.answerFreely') }}
                </p>

                <div class="mt-4 flex items-center justify-center gap-2">
                    <h2 class="text-xl font-semibold text-gray-900">{{ currentStep.prompt }}</h2>
                    <SpeechButton :text="currentStep.prompt" lang="en-US" />
                </div>

                <p v-if="currentStep.promptPersian" class="mt-2 text-sm text-gray-500" dir="rtl">
                    {{ currentStep.promptPersian }}
                </p>

                <div v-if="currentStep.usefulPhrases?.length" class="mt-4 flex flex-wrap justify-center gap-2">
                    <span
                        v-for="phrase in currentStep.usefulPhrases"
                        :key="phrase"
                        class="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600"
                    >
                        {{ phrase }}
                    </span>
                </div>

                <!-- Record -->
                <div v-if="!currentRecord" class="mt-8">
                    <textarea
                        v-model="responseDraft"
                        rows="3"
                        class="field w-full text-left"
                        :placeholder="currentStep.kind === 'repeat' ? t('guidedSpeaking.typePlaceholderRepeat') : t('guidedSpeaking.typePlaceholderOpen')"
                        :aria-label="t('guidedSpeaking.responseAriaLabel')"
                        @input="responseInputMethod = 'text'"
                    />

                    <div class="mt-3 flex flex-wrap justify-center gap-2">
                        <button
                            v-if="!isListening"
                            type="button"
                            class="rounded-full border px-5 py-3 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            :disabled="!isSupported"
                            @click="recordVoice"
                        >
                            {{ t('guidedSpeaking.recordVoice') }}
                        </button>
                        <div v-else class="rounded-lg bg-gray-100 px-5 py-3 text-sm text-gray-600">
                            {{ t('guidedSpeaking.listening') }}
                        </div>
                        <button
                            type="button"
                            class="btn-primary rounded-full px-6 py-3 text-sm disabled:opacity-50"
                            :disabled="!responseDraft.trim() || isListening"
                            @click="submitResponse"
                        >
                            {{ t('guidedSpeaking.saveResponse') }}
                        </button>
                    </div>

                    <p class="mt-3 text-xs text-gray-400">
                        {{ t('guidedSpeaking.voiceDisclaimer') }}
                    </p>
                    <p v-if="speechError" class="mt-3 text-sm text-red-500">{{ speechError }}</p>

                    <button
                        type="button"
                        class="mt-6 block w-full text-sm text-gray-400 hover:text-black"
                        @click="nextStep"
                    >
                        {{ t('guidedSpeaking.skipStep') }}
                    </button>
                </div>

                <!-- Result -->
                <div v-else class="mt-8">
                    <div class="rounded-xl bg-gray-50 p-4 text-left">
                        <p class="text-xs text-gray-500">{{ t(currentRecord.inputMethod === 'voice' ? 'guidedSpeaking.yourVoiceResponse' : 'guidedSpeaking.yourTextResponse') }}</p>
                        <p class="mt-1 font-medium text-gray-900">{{ currentRecord.transcript }}</p>
                    </div>

                    <p v-if="currentRecord.score !== null" class="mt-3 text-sm" :class="currentRecord.score >= 80 ? 'text-green-600' : 'text-amber-600'">
                        {{ t('guidedSpeaking.transcriptMatch', { score: currentRecord.score }) }}
                        <span class="block text-xs text-gray-400">
                            {{ t('guidedSpeaking.transcriptMatchNote') }}
                        </span>
                    </p>
                    <p v-else class="mt-3 text-sm text-gray-600">
                        {{ t('guidedSpeaking.openResponseCaptured') }}
                    </p>

                    <div class="mt-6 flex justify-center gap-3">
                        <button type="button" class="rounded-xl border px-5 py-3 text-gray-600 hover:bg-gray-100" @click="retry">
                            {{ t('guidedSpeaking.tryAgain') }}
                        </button>
                        <button type="button" class="btn-primary btn-lg" @click="nextStep">
                            {{ stepIndex === activeTopic.steps.length - 1 ? t('guidedSpeaking.finish') : t('guidedSpeaking.next') }}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>
