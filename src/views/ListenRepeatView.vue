<script setup lang="ts">
import AppIcon from '../components/ui/AppIcon.vue'
import SpeechButton from '../components/ui/SpeechButton.vue'
import { computed, onMounted, ref } from 'vue'

import {
    loadLesson,
    loadManifest,
} from '../services/vocabulary'

import { resolveFullHardWords } from '../services/hardWordsLookup'
import { getMeanings, formatMeaningsInline } from '../services/vocabularyMeanings'

import type {
    CourseManifest,
    LessonManifest,
    Word,
} from '../types/vocabulary'

import { useListenRepeat } from '../composables/useListenRepeat'
import { useHardWordsStore } from '../stores/hardWords'
import { useWordProgressStore } from '../stores/wordProgress'

import HardWordButton from '../components/vocabulary/HardWordButton.vue'
import HardWordsMemoryLab from '../components/vocabulary/HardWordsMemoryLab.vue'
import { useLocale } from '../services/locale'

type RepeatMode = 'lesson' | 'hard' | 'recovery'

const { t, isPersian } = useLocale()

/*
|--------------------------------------------------------------------------
| State
|--------------------------------------------------------------------------
*/

const courses = ref<CourseManifest[]>([])

const selectedCourseId = ref('')
const selectedLessonId = ref('')

const lessonWords = ref<Word[]>([])
const allHardWords = ref<Word[]>([])
const recoveryWords = ref<Word[]>([])

const lesson = ref<LessonManifest | null>(null)

const loading = ref(false)
const error = ref('')

const mode = ref<RepeatMode>('lesson')

const hardWordsLoaded = ref(false)

/*
|--------------------------------------------------------------------------
| Hard Words Store
|--------------------------------------------------------------------------
*/

const hardWordsStore = useHardWordsStore()
const wordProgressStore = useWordProgressStore()

/*
|--------------------------------------------------------------------------
| Selected Course
|--------------------------------------------------------------------------
*/

const selectedCourse = computed(() => {
    return courses.value.find(
        course => course.id === selectedCourseId.value
    )
})

/*
|--------------------------------------------------------------------------
| Available Lessons
|--------------------------------------------------------------------------
*/

const availableLessons = computed(() => {
    return selectedCourse.value?.lessons ?? []
})

/*
|--------------------------------------------------------------------------
| Words to Play
|--------------------------------------------------------------------------
|
| Lesson mode:
|     selected lesson words
|
| Hard mode:
|     ALL hard words from ALL courses/lessons
|
*/

const playableWords = computed<Word[]>(() => {
    if (mode.value === 'recovery') return recoveryWords.value
    if (mode.value === 'hard') {
        return allHardWords.value
    }

    return lessonWords.value
})

/*
|--------------------------------------------------------------------------
| Listen & Repeat
|--------------------------------------------------------------------------
*/
const {
    currentIndex,
    currentNumber,
    total,
    progressPercent,
    repeatCount,
    playbackStep,
    isPlaying,
    start,
    stop,
    next,
    previous,
    repeatCurrent,
    reset,
} = useListenRepeat(playableWords)




/*
|--------------------------------------------------------------------------
| Current Word
|--------------------------------------------------------------------------
*/

const currentWord = computed(() => {
    return playableWords.value[currentIndex.value] ?? null
})

/* Every verified Persian meaning for the current word — never just the first, never fabricated. */
const currentMeanings = computed(() => {
    if (!currentWord.value) return []

    return getMeanings({ meaning: currentWord.value.meaning, synonyms: currentWord.value.synonyms })
})

/*
|--------------------------------------------------------------------------
| Load All Hard Words
|--------------------------------------------------------------------------
|
| Hard Words are global.
|
| We go through every course and every lesson,
| load the lesson JSON and keep only words that
| are currently marked as hard.
|
*/

/**
 * Previously: one lesson file fetched at a time, strictly sequentially,
 * across every lesson in every course (372 files) no matter how few hard
 * words were actually saved — fast enough on a local dev server to look
 * fine, but ~372 round-trips in series over a real network is the reported
 * production bug ("Hard words not loading" — it wasn't broken, it was
 * timing out / appearing to hang under real latency).
 *
 * Fixed by: delegating to the shared `resolveFullHardWords` lookup
 * (services/hardWordsLookup.ts) — the same authoritative source
 * HardWordsView.vue uses — instead of an inline duplicate scan. It fetches
 * lessons concurrently in bounded batches and stops as soon as every saved
 * hard word has actually been matched.
 */
async function loadAllHardWords() {
    /*
     * Already loaded?
     * Don't download all JSON files again.
     */
    if (hardWordsLoaded.value) {
        reset()
        return
    }

    if (!hardWordsStore.hardWords.length) {
        allHardWords.value = []
        hardWordsLoaded.value = true
        reset()
        return
    }

    loading.value = true
    error.value = ''

    try {
        const { found } = await resolveFullHardWords(
            hardWordsStore.hardWords.map(entry => entry.word),
            { version: 1, courses: courses.value }
        )

        allHardWords.value = found

        hardWordsLoaded.value = true

        reset()
    } catch (err) {
        console.error(
            'Failed to load hard words:',
            err
        )

        error.value = t('listenRepeat.errors.hardWords')
    } finally {
        loading.value = false
    }
}

async function loadRecoveryWords() {
    const active = wordProgressStore.getActiveRecovery()
    if (!active.length) {
        recoveryWords.value = []
        reset()
        return
    }

    loading.value = true
    error.value = ''
    try {
        const { found } = await resolveFullHardWords(
            active.map(item => item.lemma),
            { version: 1, courses: courses.value },
        )
        const byLemma = new Map(found.map(word => [(word.lemma ?? word.word).trim().toLowerCase(), word]))
        recoveryWords.value = active.flatMap(item => {
            const word = byLemma.get(item.lemma)
            if (!word) return []
            return [{ ...word, word: item.surfaceForm, lemma: item.lemma, meaning: item.meaning || word.meaning, pos: item.pos || word.pos, examples: item.examples.length ? item.examples : word.examples }]
        })
        reset()
    } catch (err) {
        console.error('Failed to load recovery words:', err)
        error.value = 'Recovery words could not be loaded.'
    } finally {
        loading.value = false
    }
}

/*
|--------------------------------------------------------------------------
| Change Repeat Mode
|--------------------------------------------------------------------------
*/

async function changeMode(
    newMode: RepeatMode
) {
    if (mode.value === newMode) {
        return
    }

    stop()

    mode.value = newMode

    error.value = ''

    if (newMode === 'hard') {
        await loadAllHardWords()
        return
    }

    if (newMode === 'recovery') {
        await loadRecoveryWords()
        return
    }

    reset()
}

/*
|--------------------------------------------------------------------------
| Load Selected Lesson
|--------------------------------------------------------------------------
*/

async function loadSelectedLesson() {
    if (
        !selectedCourse.value ||
        !selectedLessonId.value
    ) {
        return
    }

    const selectedLesson =
        selectedCourse.value.lessons.find(
            item =>
                item.id ===
                selectedLessonId.value
        )

    if (!selectedLesson) {
        return
    }

    stop()

    loading.value = true
    error.value = ''

    try {
        lesson.value = selectedLesson

        lessonWords.value =
            await loadLesson(
                selectedLesson
            )

        reset()
    } catch (err) {
        console.error(
            'Failed to load lesson:',
            err
        )

        error.value = t('listenRepeat.errors.lesson')
    } finally {
        loading.value = false
    }
}

/*
|--------------------------------------------------------------------------
| Change Course
|--------------------------------------------------------------------------
*/

function changeCourse() {
    stop()

    selectedLessonId.value = ''

    lesson.value = null

    lessonWords.value = []

    reset()
}

/*
|--------------------------------------------------------------------------
| Load Manifest
|--------------------------------------------------------------------------
*/

onMounted(async () => {
    try {
        const manifest =
            await loadManifest()

        courses.value =
            manifest.courses
        await loadRecoveryWords()
        if (recoveryWords.value.length) mode.value = 'recovery'
    } catch (err) {
        console.error(err)

        error.value = t('listenRepeat.errors.courses')
    }
})


</script>

<template>
    <div :dir="isPersian ? 'rtl' : 'ltr'">
        <!-- =========================================================
             Header
        ========================================================== -->

        <div class="mb-8">
            <h1>
                {{ t('listenRepeat.title') }}
            </h1>

            <p class="mt-2 text-gray-500">
                {{ t('listenRepeat.description') }}
            </p>
        </div>

        <!-- =========================================================
             Error
        ========================================================== -->

        <div
            v-if="error"
            class="mb-6 rounded-lg bg-red-50 p-4 text-red-600"
        >
            {{ error }}
        </div>

        <!-- =========================================================
             Repeat Mode
        ========================================================== -->

        <div class="mb-8">
            <label
                class="mb-2 block text-sm font-medium"
            >
                {{ t('listenRepeat.modeLabel') }}
            </label>

            <div
                class="grid grid-cols-1 gap-3 sm:grid-cols-3"
            >
                <!-- Lesson Words -->

                <button
                    type="button"
                    class="rounded-xl border p-4 text-left transition"
                    :class="
                        mode === 'lesson'
                            ? 'border-accent bg-accent text-white'
                            : 'border-gray-200 bg-white hover:bg-gray-50'
                    "
                    @click="changeMode('lesson')"
                >
                    <div
                        class="flex items-center gap-3"
                    >
                        <span class="text-2xl"><AppIcon name="book" :size="22" /></span>

                        <div>
                            <div
                                class="font-semibold"
                            >
                                {{ t('listenRepeat.lessonWords') }}
                            </div>

                            <div
                                class="mt-1 text-sm"
                                :class="
                                    mode === 'lesson'
                                        ? 'text-gray-300'
                                        : 'text-gray-500'
                                "
                            >
                                {{ t('listenRepeat.lessonWordsDescription') }}
                            </div>
                        </div>
                    </div>
                </button>

                <button
                    type="button"
                    class="rounded-xl border p-4 text-left transition"
                    :class="mode === 'recovery' ? 'border-red-400 bg-red-50' : 'border-gray-200 bg-white hover:bg-gray-50'"
                    @click="changeMode('recovery')"
                >
                    <div class="flex items-center gap-3">
                        <span class="text-2xl">↻</span>
                        <div>
                            <div class="font-semibold">Recovery / نیازمند مرور</div>
                            <div class="mt-1 text-sm text-gray-500">اشتباه‌های اخیر و واژه‌های بازیابی‌نشده</div>
                        </div>
                    </div>
                </button>

                <!-- Hard Words -->

                <button
                    type="button"
                    class="rounded-xl border p-4 text-left transition"
                    :class="
                        mode === 'hard'
                            ? 'border-yellow-400 bg-yellow-50'
                            : 'border-gray-200 bg-white hover:bg-gray-50'
                    "
                    @click="changeMode('hard')"
                >
                    <div
                        class="flex items-center gap-3"
                    >
                        <span class="text-2xl"><AppIcon name="star" :size="22" /></span>

                        <div>
                            <div
                                class="font-semibold"
                                :class="
                                    mode === 'hard'
                                        ? 'text-yellow-700'
                                        : 'text-gray-900'
                                "
                            >
                                {{ t('listenRepeat.hardWords') }}
                            </div>

                            <div
                                class="mt-1 text-sm text-gray-500"
                            >
                                {{ t('listenRepeat.hardWordsDescription') }}
                            </div>
                        </div>
                    </div>
                </button>
            </div>
        </div>

        <!-- =========================================================
             LESSON MODE
             Course + Lesson selectors
        ========================================================== -->

        <div
            v-if="mode === 'lesson'"
            class="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2"
        >
            <!-- Course -->

            <div>
                <label
                    class="mb-2 block text-sm font-medium"
                >
                    {{ t('listenRepeat.course') }}
                </label>

                <select
                    v-model="selectedCourseId"
                    class="field w-full"
                    @change="changeCourse"
                >
                    <option value="">
                        {{ t('listenRepeat.selectCourse') }}
                    </option>

                    <option
                        v-for="course in courses"
                        :key="course.id"
                        :value="course.id"
                    >
                        {{ course.title }}
                    </option>
                </select>
            </div>

            <!-- Lesson -->

            <div>
                <label
                    class="mb-2 block text-sm font-medium"
                >
                    {{ t('listenRepeat.lesson') }}
                </label>

                <select
                    v-model="selectedLessonId"
                    class="field w-full disabled:bg-gray-100"
                    :disabled="
                        !selectedCourseId
                    "
                    @change="
                        loadSelectedLesson
                    "
                >
                    <option value="">
                        {{ t('listenRepeat.selectLesson') }}
                    </option>

                    <option
                        v-for="item in availableLessons"
                        :key="item.id"
                        :value="item.id"
                    >
                        {{ item.title }}
                    </option>
                </select>
            </div>
        </div>

        <!-- =========================================================
             HARD WORDS MODE
        ========================================================== -->

        <div
            v-else-if="mode === 'hard'"
            class="mb-8 rounded-xl border border-yellow-200 bg-yellow-50 p-4"
        >
            <div
                class="flex items-center justify-between gap-4"
            >
                <div>
                    <p
                        class="font-semibold text-yellow-800"
                    >
                        {{ t('listenRepeat.hardWords') }}
                    </p>

                    <p
                        class="mt-1 text-sm text-yellow-700"
                    >
                        {{ t('listenRepeat.repeatingHardWords') }}
                    </p>
                </div>

                <div
                    class="shrink-0 text-center"
                >
                    <div
                        class="text-2xl font-bold text-yellow-700"
                    >
                        {{ hardWordsStore.hardWords.length }}
                    </div>

                    <div
                        class="text-xs text-yellow-600"
                    >
                        {{ t('listenRepeat.words') }}
                    </div>
                </div>
            </div>

            <p
                v-if="hardWordsLoaded && allHardWords.length < hardWordsStore.hardWords.length"
                class="mt-3 border-t border-yellow-200 pt-3 text-sm text-yellow-700"
            >
                {{ t('listenRepeat.hardAvailability', { available: allHardWords.length, total: hardWordsStore.hardWords.length }) }}
                <RouterLink to="/hard-words" class="font-semibold underline">{{ t('listenRepeat.hardWordsPractice') }}</RouterLink>
                {{ t('listenRepeat.hardAvailabilityEnd') }}
            </p>
        </div>

        <div v-else class="mb-8 rounded-xl border border-red-200 bg-red-50 p-4">
            <div class="flex items-center justify-between gap-4">
                <div>
                    <p class="font-semibold text-red-800">بازیابی پویا</p>
                    <p class="mt-1 text-sm text-red-700">این واژه‌ها از پاسخ‌های نادرست شما در /session آمده‌اند.</p>
                </div>
                <div class="text-center"><div class="text-2xl font-bold text-red-700">{{ recoveryWords.length }}</div><div class="text-xs text-red-600">واژه باقی‌مانده</div></div>
            </div>
        </div>

        <!-- =========================================================
             Loading
        ========================================================== -->

        <div
            v-if="loading"
            class="py-12 text-center text-gray-500"
        >
            <div class="text-lg">
                {{ t('listenRepeat.loading') }}
            </div>

            <p
                v-if="mode === 'hard'"
                class="mt-2 text-sm"
            >
                {{ t('listenRepeat.loadingHardWords') }}
            </p>
        </div>

        <!-- =========================================================
             HARD WORDS MODE — Memory Lab (own progress/word UI)
        ========================================================== -->

        <HardWordsMemoryLab
            v-else-if="mode === 'hard' && playableWords.length"
            :words="playableWords"
        />

        <!-- =========================================================
             Progress (lesson mode only — Hard Words mode has its own
             progress UI inside HardWordsMemoryLab)
        ========================================================== -->

        <div
            v-else-if="mode === 'lesson' && playableWords.length"
            class="mb-6"
        >
            <div
                class="mb-2 flex items-center justify-between text-sm text-gray-500"
            >
                <span>
                    {{ t('listenRepeat.position', { current: currentNumber, total }) }}
                </span>

                <span>
                    {{
                        Math.round(
                            progressPercent
                        )
                    }}%
                </span>
            </div>

            <div
                class="h-2 overflow-hidden rounded-full bg-gray-200"
            >
                <div
                    class="h-full rounded-full bg-accent transition-all duration-300"
                    :style="{
                        width: `${progressPercent}%`
                    }"
                />
            </div>
        </div>

        <!-- =========================================================
             CURRENT WORD
        ========================================================== -->

        <div
            v-if="
                !loading &&
                mode !== 'hard' &&
                currentWord
            "
            class="mx-auto max-w-2xl"
        >
            <div
                class="rounded-2xl border bg-white p-8 text-center shadow-sm"
            >
                <!-- Source lesson (this card is lesson-mode only — Hard Words mode uses HardWordsMemoryLab) -->

                <p
                    v-if="lesson"
                    class="text-sm text-gray-400"
                >
                    {{ lesson.title }}
                </p>

                <!-- Mode -->

                <p class="mt-2 text-xs font-medium uppercase tracking-wide text-gray-400">
                    {{ t('listenRepeat.lessonWords') }}
                </p>

                <!-- Number -->

                <p
                    class="mt-3 text-sm text-gray-400"
                >
                    {{ t('listenRepeat.position', { current: currentIndex + 1, total: playableWords.length }) }}
                </p>

                <!-- Word -->

                <h2
                    class="mt-6 text-4xl font-bold"
                >
                    {{ currentWord.word }}
                </h2>

                <!-- Meaning -->

                <div
                    class="fa-text mt-3 text-lg text-gray-600"
                    lang="fa"
                >
                    {{ formatMeaningsInline(currentMeanings) || currentWord.meaning }}
                </div>

                <details v-if="currentWord.examples?.length" class="mt-4 text-left group">
                    <summary class="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-medium text-accent-ink select-none">
                        <span class="transition group-open:rotate-90">›</span>
                        <span>{{ t('listenRepeat.examples') }}</span>
                    </summary>
                    <ul class="mt-2 space-y-3 border-t border-gray-100 pt-3">
                        <li v-for="(example, index) in currentWord.examples" :key="index">
                            <p class="flex items-start gap-1.5 wrap-anywhere text-sm text-gray-800" dir="ltr" lang="en">
                                <span class="flex-1">{{ example.english }}</span>
                                <SpeechButton :text="example.english" lang="en-US" />
                            </p>
                            <p class="fa-text wrap-anywhere mt-0.5 text-sm text-gray-500" lang="fa">{{ example.persian }}</p>
                        </li>
                    </ul>
                </details>

                <!-- Playback status -->

                <div
                    v-if="isPlaying"
                    class="mt-6 text-sm font-medium text-gray-500"
                >
                    <span
                        v-if="
                            playbackStep ===
                            'word'
                        "
                    >
                        {{ t('listenRepeat.playingWord') }}
                    </span>

                    <span
                        v-else-if="
                            playbackStep ===
                            'meaning'
                        "
                    >
                        {{ t('listenRepeat.playingMeaning') }}
                    </span>
                </div>

                <!-- Repeat count -->

                <p
                    class="mt-6 text-sm text-gray-400"
                >
                    {{ t('listenRepeat.repeatCount', { current: repeatCount }) }}
                </p>

                <!-- Controls -->

                <div
                    class="mt-8 flex flex-wrap justify-center gap-3"
                >
                    <!-- Previous -->

                    <button
                        type="button"
                        class="rounded-lg border px-4 py-2 hover:bg-gray-50"
                        @click="previous"
                    >
                        ← {{ t('listenRepeat.previous') }}
                    </button>

                    <!-- Play -->

                    <button
                        v-if="!isPlaying"
                        type="button"
                        class="btn-primary"
                        @click="start"
                    >
                        ▶ {{ t('listenRepeat.play') }}
                    </button>

                    <!-- Stop -->

                    <button
                        v-else
                        type="button"
                        class="rounded-lg bg-red-600 px-6 py-2 text-white hover:bg-red-700"
                        @click="stop"
                    >
                        ■ {{ t('listenRepeat.stop') }}
                    </button>

                    <!-- Next -->

                    <button
                        type="button"
                        class="rounded-lg border px-4 py-2 hover:bg-gray-50"
                        @click="next"
                    >
                        {{ t('listenRepeat.next') }} →
                    </button>

                    <!-- Repeat -->

                    <button
                        type="button"
                        class="rounded-lg border px-4 py-2 hover:bg-gray-50"
                        @click="repeatCurrent"
                    >
                        ↻ {{ t('listenRepeat.repeat') }}
                    </button>

                    <!-- Hard Word -->

                    <HardWordButton
                        :word-id="
                            currentWord.word
                        "
                        :meaning="
                            currentWord.meaning
                        "
                        :source="{
                            context: currentWord.examples?.[0]?.english,
                            module: 'listen-repeat',
                            courseId: currentWord.courseId,
                            lessonId: currentWord.lessonId,
                        }"
                    />

                    <template v-if="mode === 'recovery'">
                        <button type="button" class="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800" @click="wordProgressStore.recordRecoveryAttempt(currentWord.word, true, true); loadRecoveryWords()">بازیابی مستقل شد</button>
                        <button type="button" class="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800" @click="wordProgressStore.recordRecoveryAttempt(currentWord.word, true, false); loadRecoveryWords()">نیاز به مرور بیشتر</button>
                    </template>
                </div>
            </div>
        </div>

        <!-- =========================================================
             NO HARD WORDS
        ========================================================== -->

        <div
            v-else-if="
                !loading &&
                mode === 'hard' &&
                !hardWordsStore.hardWords.length
            "
            class="surface px-6 py-12 text-center text-gray-500"
        >
            <div class="text-5xl">
                ⭐
            </div>

            <h2
                class="mt-4 text-lg font-semibold text-gray-700"
            >
                {{ t('listenRepeat.noHardWords') }}
            </h2>

            <p
                class="mx-auto mt-2 max-w-md text-sm text-gray-500"
            >
                {{ t('listenRepeat.noHardWordsDescription') }}
            </p>

            <button
                type="button"
                class="btn-primary mt-6"
                @click="
                    changeMode('lesson')
                "
            >
                {{ t('listenRepeat.backToLessonWords') }}
            </button>
        </div>

        <!-- =========================================================
             HARD WORDS SAVED, BUT NONE PLAYABLE HERE
        ========================================================== -->

        <div
            v-else-if="
                !loading &&
                mode === 'hard' &&
                hardWordsStore.hardWords.length > 0 &&
                !playableWords.length
            "
            class="surface px-6 py-12 text-center text-gray-500"
        >
            <div class="text-5xl">
                ⭐
            </div>

            <h2 class="mt-4 text-lg font-semibold text-gray-700">
                {{ t('listenRepeat.noPlayableHardWordsTitle', { count: hardWordsStore.hardWords.length }) }}
            </h2>

            <p class="mx-auto mt-2 max-w-md text-sm text-gray-500">
                {{ t('listenRepeat.noPlayableHardWordsDescription') }}
            </p>

            <RouterLink to="/hard-words" class="btn-primary mt-6 inline-block">
                {{ t('listenRepeat.openHardWordsPractice') }}
            </RouterLink>
        </div>

        <!-- =========================================================
             NOTHING SELECTED
        ========================================================== -->

        <div
            v-else-if="
                !loading &&
                mode === 'lesson'
            "
            class="surface px-6 py-12 text-center text-gray-500"
        >
            {{ t('listenRepeat.selectToStart') }}
        </div>
    </div>
</template>
