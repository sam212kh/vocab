<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import AppIcon from '../components/ui/AppIcon.vue'
import AudioPlayer from '../components/learn/AudioPlayer.vue'
import PracticeProgress from '../components/practice/PracticeProgress.vue'
import WordRecallPrompt from '../components/learn/WordRecallPrompt.vue'
import WordMeaningsBlock from '../components/learn/WordMeaningsBlock.vue'

import { loadLesson, loadManifest } from '../services/vocabulary'
import { answersMatch } from '../services/textMatch'
import { decideRecallAttempt } from '../services/recallAttempt'
import { useWordProgressStore } from '../stores/wordProgress'
import { useEvidenceRecorder } from '../composables/useEvidenceRecorder'
import { useKeyboardViewport } from '../composables/useKeyboardViewport'

import type { CourseManifest, LessonManifest, Word } from '../types/vocabulary'

const progressStore = useWordProgressStore()
const evidenceRecorder = useEvidenceRecorder()
const { viewportHeight, keyboardOpen } = useKeyboardViewport()
const route = useRoute()

const courses = ref<CourseManifest[]>([])
const selectedCourseId = ref('')
const selectedLessonId = ref('')
const words = ref<Word[]>([])
const index = ref(0)
const answer = ref('')
const revealed = ref(false)
const result = ref<'correct' | 'wrong' | null>(null)
const loading = ref(false)
const error = ref('')
const started = ref(false)
const results = ref<('correct' | 'wrong')[]>([])
const missed = ref<{ word: Word; answer: string }[]>([])
/* "I don't know" is its own outcome, not a submitted wrong guess — tracked
   separately so the feedback banner doesn't call it a wrong answer. */
const gaveUp = ref(false)

/* Active recall correction: a wrong answer must be retried, not just shown.
   See services/recallAttempt.ts for the actual decision logic. */
const MAX_ATTEMPTS_BEFORE_REVEAL = 2
const attemptsUsed = ref(0)
const awaitingFinalRecall = ref(false)
const finalRecallCorrect = ref<boolean | null>(null)
const retryMessage = ref(false)

const answerInput = ref<HTMLInputElement | null>(null)
const continueButton = ref<HTMLButtonElement | null>(null)

const selectedCourse = computed(() => courses.value.find(course => course.id === selectedCourseId.value))
const availableLessons = computed(() => selectedCourse.value?.lessons ?? [])
const selectedLesson = computed<LessonManifest | null>(
    () => availableLessons.value.find(lesson => lesson.id === selectedLessonId.value) ?? null
)

const currentWord = computed(() => words.value[index.value] ?? null)
const finished = computed(() => started.value && index.value >= words.value.length)
const score = computed(() => results.value.filter(item => item === 'correct').length)
/* The feedback banner's headline/colour: a confirmation retype typed
   correctly (finalRecallCorrect) must read as good even though the original
   attempt — preserved below as `result === 'wrong'` for history/SRS — stays
   wrong. Without this, the banner kept saying "Not quite" after the learner
   had just typed the word correctly. */
const confirmedGood = computed(() => result.value === 'correct' || finalRecallCorrect.value === true)

const lessonLink = computed(() =>
    selectedLesson.value ? `/courses/${selectedCourseId.value}/lessons/${selectedLessonId.value}` : '/lessons'
)

const RING = 2 * Math.PI * 52
const ringOffset = computed(() => RING * (1 - (words.value.length ? score.value / words.value.length : 0)))

async function focusAnswer() {
    await nextTick()
    answerInput.value?.focus({ preventScroll: true })
}

async function startPractice() {
    if (!selectedLesson.value) return

    loading.value = true
    error.value = ''
    answer.value = ''
    revealed.value = false
    result.value = null
    results.value = []
    missed.value = []
    started.value = false
    attemptsUsed.value = 0
    awaitingFinalRecall.value = false
    finalRecallCorrect.value = null
    retryMessage.value = false
    gaveUp.value = false

    try {
        words.value = await loadLesson(selectedLesson.value)
        index.value = 0
        started.value = true
        await focusAnswer()
    } catch (e) {
        error.value = e instanceof Error ? e.message : 'Failed to load lesson'
    } finally {
        loading.value = false
    }
}

async function checkAnswer() {
    if (!currentWord.value || revealed.value) return

    const word = currentWord.value
    const isCorrect = answersMatch(word.word, answer.value)

    retryMessage.value = false

    const decision = decideRecallAttempt(
        isCorrect,
        { attemptsUsed: attemptsUsed.value, awaitingFinalRecall: awaitingFinalRecall.value },
        MAX_ATTEMPTS_BEFORE_REVEAL
    )

    if (decision.action === 'retry') {
        attemptsUsed.value++
        retryMessage.value = true
        answer.value = ''
        await focusAnswer()
        return
    }

    if (decision.action === 'record-final-recall') {
        finalRecallCorrect.value = decision.correct
        /* Assisted — they just saw the answer. Never recorded as independent mastery. */
        evidenceRecorder.recordVocabularyRecall(word.word, decision.correct, 'practice', false)
        revealed.value = true
        await nextTick()
        continueButton.value?.focus({ preventScroll: true })
        return
    }

    if (decision.action === 'finalize-correct') {
        result.value = 'correct'
        results.value.push('correct')
        /* recordCorrect writes the matching evidence entry itself (wordProgress.ts's
           writeEvidence) — a separate evidenceRecorder call here double-counted this
           attempt under a conflicting independent value. */
        progressStore.recordCorrect(word.word, word.courseId, word.lessonId, { mode: 'recall', ctx: 'practice' })
        revealed.value = true
        await nextTick()
        continueButton.value?.focus({ preventScroll: true })
        return
    }

    await finalizeWrong(word, answer.value.trim())
}

/* finalize-wrong-then-reveal: SRS/evidence fire exactly once here, via recordWrong's
   own writeEvidence — the forced final recall below is purely pedagogical, never a
   second SRS write. Shared by checkAnswer's exhausted-retries path and giveUp(), which
   skips straight here without spending a retry attempt. */
async function finalizeWrong(word: Word, submittedAnswer: string) {
    result.value = 'wrong'
    results.value.push('wrong')
    missed.value.push({ word, answer: submittedAnswer })
    progressStore.recordWrong(word.word, word.courseId, word.lessonId, { mode: 'recall', ctx: 'practice' })

    awaitingFinalRecall.value = true
    answer.value = ''
    await focusAnswer()
}

/* "I don't know" bypasses the retry loop entirely — it's a deliberate give-up,
   not another guess, so it goes straight to reveal-and-confirm without
   touching attemptsUsed or showing the "Not quite — try again." retry copy. */
async function giveUp() {
    if (!currentWord.value || revealed.value || awaitingFinalRecall.value) return
    gaveUp.value = true
    retryMessage.value = false
    await finalizeWrong(currentWord.value, '')
}

async function next() {
    if (!words.value.length) return

    index.value++
    answer.value = ''
    revealed.value = false
    result.value = null
    attemptsUsed.value = 0
    awaitingFinalRecall.value = false
    finalRecallCorrect.value = null
    retryMessage.value = false
    gaveUp.value = false

    if (index.value < words.value.length) await focusAnswer()
}

function chooseAnotherLesson() {
    started.value = false
    words.value = []
    index.value = 0
    results.value = []
    missed.value = []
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
            <p class="inline-flex rounded-full bg-practice-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.1em] text-practice-700">Practice</p>
            <h1 class="mt-3 text-ink">Recall, don't reread</h1>
            <p class="mt-2 text-ink-soft">You'll see the Persian meaning and type the English from memory. The answer appears only after you check.</p>

            <form class="mt-6 space-y-4 rounded-3xl border border-work-line bg-white p-5 shadow-soft sm:p-6" @submit.prevent="startPractice">
                <label class="block text-sm font-medium text-ink">
                    Course
                    <select
                        v-model="selectedCourseId"
                        class="mt-1.5 min-h-12 w-full rounded-xl border border-work-line bg-white px-3 outline-none focus:border-practice-500 focus:ring-4 focus:ring-practice-500/20"
                        @change="selectedLessonId = ''"
                    >
                        <option v-for="course in courses" :key="course.id" :value="course.id">{{ course.title }}</option>
                    </select>
                </label>

                <label class="block text-sm font-medium text-ink">
                    Lesson
                    <select
                        v-model="selectedLessonId"
                        class="mt-1.5 min-h-12 w-full rounded-xl border border-work-line bg-white px-3 outline-none focus:border-practice-500 focus:ring-4 focus:ring-practice-500/20"
                    >
                        <option value="">Select a lesson</option>
                        <option v-for="lesson in availableLessons" :key="lesson.id" :value="lesson.id">{{ lesson.title }}</option>
                    </select>
                </label>

                <button
                    type="submit"
                    class="min-h-12 w-full rounded-2xl bg-practice-600 px-4 font-semibold text-white transition hover:bg-practice-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/40 disabled:opacity-50"
                    :disabled="loading || !selectedLessonId"
                >
                    {{ loading ? 'Loading…' : 'Start practice' }}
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
            <h1 class="sr-only">Practice{{ selectedLesson ? `: ${selectedLesson.title}` : '' }}</h1>
            <header class="flex items-center gap-3">
                <RouterLink
                    :to="lessonLink"
                    class="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/30"
                    aria-label="Leave practice"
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

                <h2 class="mt-5 text-2xl font-bold text-ink">Practice complete</h2>
                <p class="mt-1 text-sm text-ink-soft">Your answers are part of your review schedule now.</p>

                <div v-if="missed.length" class="mt-6 rounded-2xl border border-work-line bg-white p-4 text-left shadow-soft">
                    <p class="text-xs font-semibold uppercase tracking-[0.1em] text-ink-faint">Worth another look</p>
                    <ul class="mt-2 divide-y divide-work-line">
                        <li v-for="item in missed" :key="item.word.word" class="flex items-center justify-between gap-3 py-2">
                            <div class="min-w-0">
                                <p class="font-semibold text-ink" dir="ltr">{{ item.word.word }}</p>
                                <p class="fa-text truncate text-sm text-ink-soft" lang="fa">{{ item.word.meaning }}</p>
                            </div>
                            <AudioPlayer :text="item.word.word" size="sm" tone="practice" :label="item.word.word" />
                        </li>
                    </ul>
                </div>

                <div class="mt-6 flex flex-col gap-2">
                    <RouterLink :to="lessonLink" class="flex min-h-12 items-center justify-center rounded-2xl bg-practice-600 px-5 font-semibold text-white hover:bg-practice-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/40">
                        Continue the lesson
                    </RouterLink>
                    <button type="button" class="min-h-12 rounded-2xl border border-work-line bg-white px-5 font-medium text-ink-soft hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/30" @click="startPractice">
                        Practice this lesson again
                    </button>
                    <button type="button" class="min-h-11 text-sm font-medium text-practice-700 hover:text-practice-600" @click="chooseAnotherLesson">
                        Choose another lesson
                    </button>
                </div>
            </div>

            <!-- Task -->
            <template v-else-if="currentWord">
                <div class="flex flex-1 flex-col" :class="keyboardOpen ? 'justify-start py-2' : 'justify-center py-8'">
                    <p class="text-center text-xs font-semibold uppercase tracking-[0.12em] text-practice-700">
                        Recall · {{ index + 1 }} of {{ words.length }}
                        <span v-if="currentWord.pos" class="ml-1 rounded-full bg-practice-100 px-2 py-0.5 normal-case tracking-normal">{{ currentWord.pos }}</span>
                    </p>

                    <p class="text-center text-sm text-ink-soft" :class="keyboardOpen ? 'mt-1' : 'mt-5'">How do you say this in English?</p>
                    <WordRecallPrompt
                        :word="currentWord"
                        :pool="words"
                        class="fa-text wrap-anywhere mt-2 text-center font-semibold leading-snug text-ink"
                        :class="keyboardOpen ? 'text-xl' : 'text-[1.9rem] sm:text-4xl'"
                    />

                    <p v-if="retryMessage" class="mt-4 text-center text-sm font-medium text-bad-600" role="status">
                        Not quite — try again.
                    </p>

                    <!-- Attempts exhausted: the answer is revealed, but the learner must still type it once more rather than just reading it. -->
                    <div v-if="awaitingFinalRecall && !revealed" class="rounded-2xl border border-practice-500/25 bg-practice-50 text-left" :class="keyboardOpen ? 'mt-2 p-3' : 'mt-4 p-4'">
                        <p class="text-sm font-medium text-practice-700">Here it is — type it once more to lock it in.</p>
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

                    <form :class="keyboardOpen ? 'mt-3' : 'mt-8'" @submit.prevent="revealed ? next() : answer.trim() && checkAnswer()">
                        <input
                            ref="answerInput"
                            v-model="answer"
                            :disabled="revealed"
                            autocomplete="off"
                            autocapitalize="off"
                            autocorrect="off"
                            spellcheck="false"
                            enterkeyhint="done"
                            dir="ltr"
                            lang="en"
                            :aria-label="awaitingFinalRecall ? 'Type the English word once more to confirm' : 'Type the English word or expression'"
                            :placeholder="awaitingFinalRecall ? 'Type it once more…' : 'Type the English…'"
                            class="w-full rounded-2xl border bg-white px-4 py-4 text-center text-xl outline-none transition focus:ring-4"
                            :class="revealed
                                ? confirmedGood
                                    ? 'border-good-600 bg-good-50 text-good-600'
                                    : 'border-bad-600 bg-bad-50 text-bad-600'
                                : 'border-work-line focus:border-practice-500 focus:ring-practice-500/20'"
                        />
                    </form>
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
                            {{ result === 'correct' ? 'Correct' : confirmedGood ? 'Confirmed' : gaveUp ? "You said you didn't know" : 'Not quite' }}
                        </p>
                        <div v-if="result === 'wrong'" class="mt-2">
                            <div class="flex items-center justify-between gap-3">
                                <div class="min-w-0">
                                    <p class="text-xs text-ink-faint">Correct answer</p>
                                    <p class="wrap-anywhere text-lg font-semibold text-ink" dir="ltr">{{ currentWord.word }}</p>
                                </div>
                                <AudioPlayer :text="currentWord.word" size="md" tone="practice" slow :label="currentWord.word" />
                            </div>

                            <p class="mt-2 text-sm" :class="finalRecallCorrect ? 'text-good-600' : 'text-ink-soft'">
                                {{ finalRecallCorrect ? 'You typed it correctly that time.' : "That's okay — it'll come back for review." }}
                            </p>

                            <div v-if="!keyboardOpen" class="mt-3 border-t pt-3" :class="confirmedGood ? 'border-good-600/15' : 'border-bad-600/15'">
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
                            @click="giveUp"
                        >
                            I don't know
                        </button>
                        <button
                            v-if="!revealed"
                            type="button"
                            class="min-h-12 flex-1 rounded-2xl bg-practice-600 px-4 font-semibold text-white transition hover:bg-practice-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/40 disabled:bg-practice-600/40"
                            :disabled="!answer.trim()"
                            @click="checkAnswer"
                        >
                            {{ awaitingFinalRecall ? 'Confirm' : 'Check' }}
                        </button>
                        <button
                            v-else
                            ref="continueButton"
                            type="button"
                            class="min-h-12 flex-1 rounded-2xl px-4 font-semibold text-white transition focus-visible:outline-none focus-visible:ring-4"
                            :class="confirmedGood ? 'bg-good-600 hover:bg-good-600/90 focus-visible:ring-good-600/40' : 'bg-practice-600 hover:bg-practice-700 focus-visible:ring-practice-500/40'"
                            @click="next"
                        >
                            {{ index >= words.length - 1 ? 'See results' : 'Continue' }}
                        </button>
                    </div>
                </div>
            </template>
        </section>
    </div>
</template>
