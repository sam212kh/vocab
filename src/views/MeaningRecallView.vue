<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import AppIcon from '../components/ui/AppIcon.vue'
import WordMeaningsBlock from '../components/learn/WordMeaningsBlock.vue'
import SpeechButton from '../components/ui/SpeechButton.vue'
import PracticeProgress from '../components/practice/PracticeProgress.vue'

import { loadLesson, loadManifest } from '../services/vocabulary'
import { checkMeaningRecall, meaningRecallTarget } from '../services/meaningRecall'
import { decideRecallAttempt } from '../services/recallAttempt'
import { useWordProgressStore } from '../stores/wordProgress'
import { useLocale } from '../services/locale'
import { useEvidenceRecorder } from '../composables/useEvidenceRecorder'
import { useKeyboardViewport } from '../composables/useKeyboardViewport'

import type { CourseManifest, LessonManifest, Word } from '../types/vocabulary'

const progressStore = useWordProgressStore()
const evidenceRecorder = useEvidenceRecorder()
const { viewportHeight, keyboardOpen } = useKeyboardViewport()
const route = useRoute()
const { t, isPersian } = useLocale()

const courses = ref<CourseManifest[]>([])
const selectedCourseId = ref('')
const selectedLessonId = ref('')
const words = ref<Word[]>([])
const index = ref(0)
const loading = ref(false)
const error = ref('')
const started = ref(false)
const results = ref<('correct' | 'wrong')[]>([])

const inputs = ref<string[]>([])
const revealed = ref(false)
const result = ref<'correct' | 'wrong' | null>(null)
const matchedByInput = ref<boolean[]>([])

/* Active recall correction, same engine as PracticeView.vue (services/recallAttempt.ts).
   0 attempts before reveal preserves this view's existing single-shot behavior — a wrong
   Check reveals immediately — while still getting the post-reveal confirmation recall for
   free. "I don't know" forces that same reveal regardless of attemptsUsed. */
const MAX_ATTEMPTS_BEFORE_REVEAL = 0
const attemptsUsed = ref(0)
const awaitingFinalRecall = ref(false)
const finalRecallCorrect = ref<boolean | null>(null)
const hintUsed = ref(false)
const hintShown = ref(false)
const gaveUp = ref(false)

/* Hint or give-up taints this word's evidence as assisted for good — even the eventual
   post-reveal confirmation recall, which is already always independent: false. */
const independent = computed(() => !hintUsed.value && !gaveUp.value)

const firstInput = ref<HTMLInputElement | null>(null)
const continueButton = ref<HTMLButtonElement | null>(null)

const selectedCourse = computed(() => courses.value.find(course => course.id === selectedCourseId.value))
const availableLessons = computed(() => selectedCourse.value?.lessons ?? [])
const selectedLesson = computed<LessonManifest | null>(
    () => availableLessons.value.find(lesson => lesson.id === selectedLessonId.value) ?? null
)

const currentWord = computed(() => words.value[index.value] ?? null)
const finished = computed(() => started.value && index.value >= words.value.length)
const score = computed(() => results.value.filter(item => item === 'correct').length)
/* Mirrors PracticeView.vue: the confirmation retype typed correctly must read as good
   in the feedback banner even though the original attempt (preserved as result==='wrong'
   for history/SRS) stayed wrong. */
const confirmedGood = computed(() => result.value === 'correct' || finalRecallCorrect.value === true)

const lessonLink = computed(() =>
    selectedLesson.value ? `/courses/${selectedCourseId.value}/lessons/${selectedLessonId.value}` : '/lessons'
)

const RING = 2 * Math.PI * 52
const ringOffset = computed(() => RING * (1 - (words.value.length ? score.value / words.value.length : 0)))

/* The one source of truth for how many meanings this word has and what counts as correct — never guessed, never padded. */
const target = computed(() => (currentWord.value ? meaningRecallTarget(currentWord.value) : null))

/* A nudge, not the answer: the first letter of the first verified meaning. Reuses the
   same accepted-meanings data as the check itself — nothing invented. */
const hintText = computed(() => {
    const first = target.value?.accepted[0]?.trim() ?? ''
    return first ? `${first[0]}…` : ''
})

async function focusFirstInput() {
    await nextTick()
    firstInput.value?.focus({ preventScroll: true })
}

function resetForCurrentWord() {
    inputs.value = target.value ? Array.from({ length: target.value.expectedCount }, () => '') : []
    revealed.value = false
    result.value = null
    matchedByInput.value = []
    attemptsUsed.value = 0
    awaitingFinalRecall.value = false
    finalRecallCorrect.value = null
    hintUsed.value = false
    hintShown.value = false
    gaveUp.value = false
}

watch(currentWord, () => resetForCurrentWord())

async function startPractice() {
    if (!selectedLesson.value) return

    loading.value = true
    error.value = ''
    results.value = []
    started.value = false

    try {
        words.value = await loadLesson(selectedLesson.value)
        index.value = 0
        started.value = true
        resetForCurrentWord()
        await focusFirstInput()
    } catch (e) {
        error.value = e instanceof Error ? e.message : 'Failed to load lesson'
    } finally {
        loading.value = false
    }
}

function evaluate(isCorrect: boolean) {
    if (!currentWord.value || !target.value) return
    const word = currentWord.value

    const decision = decideRecallAttempt(
        isCorrect,
        { attemptsUsed: attemptsUsed.value, awaitingFinalRecall: awaitingFinalRecall.value },
        MAX_ATTEMPTS_BEFORE_REVEAL
    )

    if (decision.action === 'retry') {
        attemptsUsed.value++
        inputs.value = inputs.value.map(() => '')
        return
    }

    if (decision.action === 'record-final-recall') {
        finalRecallCorrect.value = decision.correct
        matchedByInput.value = inputs.value.map(() => decision.correct)
        /* Assisted — they already saw the answer. Never upgraded to independent mastery. */
        evidenceRecorder.recordVocabularyRecall(word.word, decision.correct, 'meaning-recall', false)
        revealed.value = true
        void nextTick().then(() => continueButton.value?.focus({ preventScroll: true }))
        return
    }

    if (decision.action === 'finalize-correct') {
        result.value = 'correct'
        results.value.push('correct')
        matchedByInput.value = inputs.value.map(() => true)
        /* recordCorrect writes the matching evidence entry itself (wordProgress.ts's
           writeEvidence) — a separate evidenceRecorder call here would double-count
           this attempt under a conflicting independent value. */
        progressStore.recordCorrect(word.word, word.courseId, word.lessonId, { mode: 'recall', ctx: 'meaning-recall', independent: independent.value })
        revealed.value = true
        void nextTick().then(() => continueButton.value?.focus({ preventScroll: true }))
        return
    }

    /* finalize-wrong-then-reveal: SRS/evidence fire exactly once here, via recordWrong's
       own writeEvidence — the forced final recall below (record-final-recall, above) is
       purely pedagogical and records separately, never a second SRS write. */
    result.value = 'wrong'
    results.value.push('wrong')
    matchedByInput.value = inputs.value.map(() => false)
    progressStore.recordWrong(word.word, word.courseId, word.lessonId, { mode: 'recall', ctx: 'meaning-recall', independent: independent.value })

    awaitingFinalRecall.value = true
    inputs.value = inputs.value.map(() => '')
}

function checkAnswer() {
    if (!currentWord.value || !target.value || revealed.value) return

    const outcome = checkMeaningRecall(inputs.value, target.value.accepted)
    evaluate(outcome.allCorrect)
}

function giveUp() {
    if (!currentWord.value || revealed.value || awaitingFinalRecall.value) return
    gaveUp.value = true
    inputs.value = inputs.value.map(() => '')
    evaluate(false)
}

function showHint() {
    if (revealed.value) return
    hintUsed.value = true
    hintShown.value = true
}

async function next() {
    if (!words.value.length) return

    index.value++

    if (index.value < words.value.length) await focusFirstInput()
}

function chooseAnotherLesson() {
    started.value = false
    words.value = []
    index.value = 0
    results.value = []
}

onMounted(async () => {
    try {
        courses.value = (await loadManifest()).courses

        const queryCourseId = String(route.query.courseId ?? '')
        const queryLessonId = String(route.query.lessonId ?? '')
        const hasQueryCourse = courses.value.some(course => course.id === queryCourseId)

        selectedCourseId.value = hasQueryCourse ? queryCourseId : (courses.value[0]?.id ?? '')

        if (hasQueryCourse && availableLessons.value.some(lesson => lesson.id === queryLessonId)) {
            selectedLessonId.value = queryLessonId
            await startPractice()
        }
    } catch (e) {
        error.value = e instanceof Error ? e.message : 'Failed to load courses'
    }
})
</script>

<template>
    <div>
        <!-- ============ SETUP ============ -->
        <section v-if="!started" class="mx-auto max-w-xl">
            <p class="inline-flex rounded-full bg-practice-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.1em] text-practice-700">{{ t('meaningRecall.eyebrow') }}</p>
            <h1 class="mt-3 text-ink">{{ t('meaningRecall.heading') }}</h1>
            <p class="mt-2 text-ink-soft" :lang="isPersian ? 'fa' : 'en'">{{ t('meaningRecall.subheading') }}</p>

            <form class="mt-6 space-y-4 rounded-3xl border border-work-line bg-white p-5 shadow-soft sm:p-6" @submit.prevent="startPractice">
                <label class="block text-sm font-medium text-ink">
                    {{ t('meaningRecall.course') }}
                    <select
                        v-model="selectedCourseId"
                        class="mt-1.5 min-h-12 w-full rounded-xl border border-work-line bg-white px-3 outline-none focus:border-practice-500 focus:ring-4 focus:ring-practice-500/20"
                        @change="selectedLessonId = ''"
                    >
                        <option v-for="course in courses" :key="course.id" :value="course.id">{{ course.title }}</option>
                    </select>
                </label>

                <label class="block text-sm font-medium text-ink">
                    {{ t('meaningRecall.lesson') }}
                    <select
                        v-model="selectedLessonId"
                        class="mt-1.5 min-h-12 w-full rounded-xl border border-work-line bg-white px-3 outline-none focus:border-practice-500 focus:ring-4 focus:ring-practice-500/20"
                    >
                        <option value="">{{ t('meaningRecall.selectLesson') }}</option>
                        <option v-for="lesson in availableLessons" :key="lesson.id" :value="lesson.id">{{ lesson.title }}</option>
                    </select>
                </label>

                <button
                    type="submit"
                    class="min-h-12 w-full rounded-2xl bg-practice-600 px-4 font-semibold text-white transition hover:bg-practice-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/40 disabled:opacity-50"
                    :disabled="loading || !selectedLessonId"
                >
                    {{ loading ? t('meaningRecall.loading') : t('meaningRecall.start') }}
                </button>

                <p v-if="error" class="rounded-xl bg-bad-50 p-3 text-sm text-bad-600" role="alert">{{ error }}</p>
            </form>
        </section>

        <!-- ============ SESSION / RESULT ============ -->
        <section
            v-else
            class="mx-auto flex min-h-[calc(100svh-5.5rem)] max-w-xl flex-col md:min-h-[calc(100svh-4rem)]"
            :style="keyboardOpen && viewportHeight ? { minHeight: `${viewportHeight}px` } : undefined"
        >
            <h1 class="sr-only">{{ t('meaningRecall.heading') }}{{ selectedLesson ? `: ${selectedLesson.title}` : '' }}</h1>
            <header class="flex items-center gap-3">
                <RouterLink
                    :to="lessonLink"
                    class="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/30"
                    :aria-label="t('meaningRecall.leave')"
                >
                    <AppIcon name="close" />
                </RouterLink>

                <PracticeProgress :total="words.length" :current="index" :results="results" />

                <span class="w-9 shrink-0 text-right text-sm font-semibold tabular-nums text-ink-soft" aria-label="Score">{{ score }}</span>
            </header>

            <!-- Result -->
            <div v-if="finished" class="flex flex-1 flex-col justify-center py-8 text-center">
                <div class="relative mx-auto h-36 w-36">
                    <svg viewBox="0 0 120 120" class="h-full w-full -rotate-90" aria-hidden="true">
                        <circle cx="60" cy="60" r="52" fill="none" stroke="#dde2ee" stroke-width="9" />
                        <circle
                            cx="60" cy="60" r="52" fill="none" stroke="#5560e8" stroke-width="9" stroke-linecap="round"
                            :stroke-dasharray="RING" :stroke-dashoffset="ringOffset" class="motion-safe-only transition-all duration-700"
                        />
                    </svg>
                    <div class="absolute inset-0 flex flex-col items-center justify-center">
                        <span class="text-3xl font-bold tabular-nums text-ink">{{ score }}<span class="text-lg font-medium text-ink-faint"> / {{ words.length }}</span></span>
                    </div>
                </div>

                <h2 class="mt-5 text-2xl font-bold text-ink">{{ t('meaningRecall.complete') }}</h2>
                <p class="mt-1 text-sm text-ink-soft">{{ t('meaningRecall.completeSubtext') }}</p>

                <div class="mt-6 flex flex-col gap-2">
                    <RouterLink :to="lessonLink" class="flex min-h-12 items-center justify-center rounded-2xl bg-practice-600 px-5 font-semibold text-white hover:bg-practice-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/40">
                        Continue the lesson
                    </RouterLink>
                    <button type="button" class="min-h-12 rounded-2xl bg-practice-600 px-5 font-semibold text-white hover:bg-practice-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/40" @click="startPractice">
                        {{ t('meaningRecall.practiceAgain') }}
                    </button>
                    <button type="button" class="min-h-11 text-sm font-medium text-practice-700 hover:text-practice-600" @click="chooseAnotherLesson">
                        {{ t('meaningRecall.chooseAnother') }}
                    </button>
                </div>
            </div>

            <!-- Task -->
            <template v-else-if="currentWord && target">
                <div class="flex flex-1 flex-col" :class="keyboardOpen ? 'justify-start py-2' : 'justify-center py-8'">
                    <p class="text-center text-xs font-semibold uppercase tracking-[0.12em] text-practice-700">
                        {{ index + 1 }} / {{ words.length }}
                        <span v-if="currentWord.pos" class="ml-1 rounded-full bg-practice-100 px-2 py-0.5 normal-case tracking-normal">{{ currentWord.pos }}</span>
                    </p>

                    <h2
                        class="flex items-center justify-center gap-2 wrap-anywhere text-center font-bold text-ink"
                        :class="keyboardOpen ? 'mt-1 text-2xl' : 'mt-3 text-4xl'"
                        dir="ltr" lang="en"
                    >
                        {{ currentWord.word }}
                        <SpeechButton :text="currentWord.word" lang="en-US" />
                    </h2>

                    <p v-if="!keyboardOpen" class="fa-text mt-4 text-center text-sm text-ink-soft" lang="fa">
                        {{ t('meaningRecall.promptOne') }}
                    </p>

                    <p v-if="hintShown && !revealed" class="fa-text mt-2 text-center text-sm text-practice-700" role="status">
                        {{ hintText }}
                    </p>

                    <form :class="keyboardOpen ? 'mt-3 space-y-2' : 'mt-6 space-y-3'" @submit.prevent="revealed ? next() : inputs.some(v => v.trim()) && checkAnswer()">
                        <input
                            v-for="(_, boxIndex) in inputs"
                            :key="boxIndex"
                            :ref="boxIndex === 0 ? (el => { firstInput = el as HTMLInputElement }) : undefined"
                            v-model="inputs[boxIndex]"
                            :disabled="revealed"
                            autocomplete="off"
                            autocapitalize="off"
                            autocorrect="off"
                            spellcheck="false"
                            enterkeyhint="done"
                            dir="rtl"
                            lang="fa"
                            :aria-label="awaitingFinalRecall ? t('meaningRecall.confirmPlaceholder') : `${t('meaningRecall.placeholder')} ${boxIndex + 1}`"
                            :placeholder="awaitingFinalRecall ? t('meaningRecall.confirmPlaceholder') : t('meaningRecall.placeholder')"
                            class="fa-text w-full rounded-2xl border bg-white px-4 py-4 text-center text-xl outline-none transition focus:ring-4"
                            :class="revealed
                                ? matchedByInput[boxIndex]
                                    ? 'border-good-600 bg-good-50 text-good-600'
                                    : 'border-bad-600 bg-bad-50 text-bad-600'
                                : 'border-work-line focus:border-practice-500 focus:ring-practice-500/20'"
                        />
                    </form>

                    <!-- Attempts exhausted (or gave up): the answer is revealed, but the learner must still type it once more rather than just reading it. -->
                    <div v-if="awaitingFinalRecall && !revealed" class="rounded-2xl border border-practice-500/25 bg-practice-50 text-left" :class="keyboardOpen ? 'mt-2 p-3' : 'mt-4 p-4'">
                        <p class="fa-text text-sm font-medium text-practice-700" lang="fa">{{ t('meaningRecall.confirmPrompt') }}</p>
                        <WordMeaningsBlock
                            v-if="!keyboardOpen"
                            :word="currentWord.word"
                            :meaning="currentWord.meaning"
                            :pos="currentWord.pos"
                            :synonyms="currentWord.synonyms"
                            :examples="currentWord.examples"
                            class="mt-3"
                        />
                    </div>
                </div>

                <!-- Feedback + actions, anchored to the thumb zone -->
                <div
                    class="sticky bottom-0 -mx-4 bg-gradient-to-t from-work from-75% to-transparent px-4 md:mx-0 md:px-0"
                    :class="keyboardOpen ? 'pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2' : 'pb-[calc(1rem+env(safe-area-inset-bottom))] pt-6'"
                >
                    <div
                        v-if="revealed"
                        class="mb-3 rounded-2xl border"
                        :class="[confirmedGood ? 'border-good-600/25 bg-good-50' : 'border-bad-600/25 bg-bad-50', keyboardOpen ? 'p-2' : 'p-4']"
                        role="status"
                        data-testid="feedback"
                    >
                        <p class="flex items-center gap-2 font-semibold" :class="confirmedGood ? 'text-good-600' : 'text-bad-600'">
                            <AppIcon :name="confirmedGood ? 'check' : 'close'" :size="18" />
                            {{ result === 'correct' ? t('meaningRecall.correct') : finalRecallCorrect === true ? t('meaningRecall.confirmed') : gaveUp ? t('meaningRecall.gaveUp') : t('meaningRecall.notQuite') }}
                        </p>

                        <p v-if="result === 'wrong'" class="mt-2 text-sm" :class="finalRecallCorrect ? 'text-good-600' : 'text-ink-soft'">
                            {{ finalRecallCorrect ? t('meaningRecall.confirmedCorrect') : t('meaningRecall.confirmedIncorrect') }}
                        </p>

                        <p v-if="hintUsed" class="fa-text mt-1 text-xs text-ink-faint" lang="fa">{{ t('meaningRecall.hintNote') }}</p>

                        <div v-if="!keyboardOpen" class="mt-3 border-t pt-3" :class="confirmedGood ? 'border-good-600/15' : 'border-bad-600/15'">
                            <p class="text-xs font-semibold uppercase tracking-[0.08em] text-ink-faint">{{ t('meaningRecall.verifiedMeanings') }}</p>
                            <div class="mt-2">
                                <WordMeaningsBlock
                                    :word="currentWord.word"
                                    :meaning="currentWord.meaning"
                                    :pos="currentWord.pos"
                                    :synonyms="currentWord.synonyms"
                                    :examples="currentWord.examples"
                                    :show-audio="false"
                                />
                            </div>
                        </div>
                    </div>

                    <div class="flex gap-2">
                        <button
                            v-if="!revealed && !awaitingFinalRecall"
                            type="button"
                            class="min-h-12 rounded-2xl border border-work-line bg-white px-4 text-sm font-medium text-ink-soft hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/30"
                            @click="showHint"
                        >
                            {{ t('meaningRecall.hint') }}
                        </button>
                        <button
                            v-if="!revealed && !awaitingFinalRecall"
                            type="button"
                            class="min-h-12 rounded-2xl border border-work-line bg-white px-4 text-sm font-medium text-ink-soft hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/30"
                            @click="giveUp"
                        >
                            {{ t('meaningRecall.dontKnow') }}
                        </button>
                        <button
                            v-if="!revealed"
                            type="button"
                            class="min-h-12 flex-1 rounded-2xl bg-practice-600 px-4 font-semibold text-white transition hover:bg-practice-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/40 disabled:bg-practice-600/40"
                            :disabled="!inputs.some(v => v.trim())"
                            @click="checkAnswer"
                        >
                            {{ awaitingFinalRecall ? t('meaningRecall.confirm') : t('meaningRecall.check') }}
                        </button>
                        <button
                            v-else
                            ref="continueButton"
                            type="button"
                            class="min-h-12 flex-1 rounded-2xl px-4 font-semibold text-white transition focus-visible:outline-none focus-visible:ring-4"
                            :class="confirmedGood ? 'bg-good-600 hover:bg-good-600/90 focus-visible:ring-good-600/40' : 'bg-practice-600 hover:bg-practice-700 focus-visible:ring-practice-500/40'"
                            @click="next"
                        >
                            {{ index >= words.length - 1 ? t('meaningRecall.seeResults') : t('meaningRecall.continue') }}
                        </button>
                    </div>
                </div>
            </template>
        </section>
    </div>
</template>
