<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { shuffle, validateAnswer } from '../../services/exerciseEngine'
import { annotateNumbers } from '../../services/numbers'
import { analyzeTextAnswer } from '../../services/answerDiff'
import { decideCorrectionFlow } from '../../services/correctionFlow'
import AppIcon from '../ui/AppIcon.vue'
import AudioPlayer from '../learn/AudioPlayer.vue'
import CorrectionDiff from '../shared/CorrectionDiff.vue'
import HelpPanel from '../help/HelpPanel.vue'
import { assistanceFor } from '../../services/guidedHelp'
import { useAISettingsStore } from '../../stores/aiSettings'
import { useLearnerProfileStore } from '../../stores/learnerProfile'
import { resolveExplanationLanguage } from '../../services/conversationService'
import { useLocale } from '../../services/locale'
import { useClickGuard } from '../../composables/useClickGuard'

import type { AnswerAnalysis } from '../../services/answerDiff'

import type {
    Exercise,
    ExerciseAnswer,
    ExerciseResult,
} from '../../types/exercise'
import type { EvidenceAssistance } from '../../types/evidence'
import type { HelpKind, HelpTask } from '../../services/guidedHelp'

const props = defineProps<{
    exercise: Exercise
}>()

const emit = defineEmits<{
    result: [result: ExerciseResult]
}>()

const result = ref<ExerciseResult | null>(null)
const textAnswer = ref('')
const chosenIndex = ref<number | null>(null)
const hintShown = ref(false)

/* ---------- guided help: "I don't know" / hint / example ---------- */
const { t } = useLocale()
const aiSettings = useAISettingsStore()
const learnerProfile = useLearnerProfileStore()

/** Which help the learner has used for the answer now being typed. Cleared with the exercise. */
const assistance = ref<EvidenceAssistance | null>(null)
/** Set when "I don't know" ended the attempt: the answer is revealed, then the learner must retype it. */
const noAnswerShown = ref(false)

/*
 * Mandatory correction (services/correctionFlow): a wrong text-type answer stops being
 * just "shown and clicked past" — the learner must retype the correct answer before the
 * result is emitted (and so before the parent's Continue button can appear). The ORIGINAL
 * wrong `result` is untouched and is what gets emitted/scored; the retype is purely a
 * production exercise, never a second graded attempt.
 */
const correctionStage = ref<'answering' | 'correcting'>('answering')
const correctionAttemptsUsed = ref(0)
const correctionText = ref('')
const correctionWrong = ref(false)

const helpEnabled = computed(() => aiSettings.settings.enabled && isTextType.value)

/** The task as the help service needs it: the prompt, plus the answer this exercise teaches. */
const helpTask = computed<HelpTask>(() => {
    const exercise = props.exercise
    let promptEnglish = ''
    const promptPersian = 'promptPersian' in exercise && typeof exercise.promptPersian === 'string' ? exercise.promptPersian : ''

    if (exercise.type === 'translation') promptEnglish = `Translate into English: "${exercise.source}"`
    else if (exercise.type === 'fill-blank') promptEnglish = `Complete the sentence: "${exercise.before} ______ ${exercise.after}"`
    else if (exercise.type === 'grammar-correction') promptEnglish = `Correct this sentence: "${exercise.incorrectSentence}"`
    else if (exercise.type === 'dictation') promptEnglish = 'Type exactly what you hear.'
    else if (exercise.type === 'sentence-construction') promptEnglish = `Write your own sentence. ${exercise.prompt}`
    else if ('prompt' in exercise && typeof exercise.prompt === 'string') promptEnglish = exercise.prompt

    /* The accepted answers ARE the correct answer for a fixed-answer exercise: telling the
     * model what is expected keeps its model answer consistent with what counts as correct. */
    const accepted = 'acceptedAnswers' in exercise ? exercise.acceptedAnswers : []

    return {
        promptEnglish,
        promptPersian,
        situation: accepted.length ? `The correct answer for this exercise is: ${accepted[0]}` : undefined,
        targetExpressions: accepted.length ? [accepted[0]] : [],
    }
})

const helpSettings = computed(() => ({
    provider: aiSettings.settings.provider,
    model: aiSettings.settings.model,
    allowFallback: aiSettings.settings.allowFallback,
    explanationLanguage: resolveExplanationLanguage(),
    selfReportedLevel: learnerProfile.profile.selfReportedLevel ?? '',
}))

function onHelped(kind: HelpKind) {
    assistance.value = assistanceFor(kind)
}

/** "I don't know": end the attempt with no answer. The result block shows the correct answer. */
function giveUp() {
    if (answered.value) return

    noAnswerShown.value = true
    submit({ kind: 'text', text: '' })
}

/** The retype demanded after a wrong (or no-)answer. Checked the same way the original was. */
function submitCorrection() {
    if (correctionStage.value !== 'correcting' || !result.value) return

    const check = validateAnswer(props.exercise, { kind: 'text', text: correctionText.value })
    const decision = decideCorrectionFlow(check.correct, {
        stage: 'correcting',
        correctionAttemptsUsed: correctionAttemptsUsed.value,
    })

    if (decision.action === 'accept') {
        emit('result', { ...result.value, correctionAttempts: correctionAttemptsUsed.value + 1 })
        return
    }

    correctionAttemptsUsed.value++
    correctionWrong.value = true
    correctionText.value = ''
}

/** Try again after "I don't know": the correct answer stays visible as the model to work from. */
/* sentence-ordering state: display order is shuffled; pickedPositions holds
 * indexes into the ORIGINAL segments array, in the order the learner clicked. */
const shuffledSegmentIndexes = ref<number[]>([])
const pickedPositions = ref<number[]>([])

/* matching state: right side shuffled; selection[leftIndex] = original right index */
const shuffledRightIndexes = ref<number[]>([])
const matchSelection = ref<(number | null)[]>([])

watch(
    () => props.exercise,
    () => resetState(),
    { immediate: true }
)

function resetState() {
    result.value = null
    textAnswer.value = ''
    chosenIndex.value = null
    hintShown.value = false
    assistance.value = null
    noAnswerShown.value = false
    correctionStage.value = 'answering'
    correctionAttemptsUsed.value = 0
    correctionText.value = ''
    correctionWrong.value = false
    pickedPositions.value = []

    if (props.exercise.type === 'sentence-ordering') {
        shuffledSegmentIndexes.value = shuffle(
            props.exercise.segments.map((_, index) => index)
        )
    }

    if (props.exercise.type === 'matching') {
        shuffledRightIndexes.value = shuffle(
            props.exercise.pairs.map((_, index) => index)
        )
        matchSelection.value = props.exercise.pairs.map(() => null)
    }
}

const answered = computed(() => result.value !== null)

/* Only typed exercises that author a hint offer one; revealing it makes the answer hint-assisted. */
const hint = computed(() => {
    const exercise = props.exercise

    return 'hint' in exercise && exercise.hint ? { english: exercise.hint, persian: 'hintPersian' in exercise ? exercise.hintPersian : undefined } : null
})

const isChoiceType = computed(() =>
    ['multiple-choice', 'listening-comprehension', 'reading-comprehension'].includes(
        props.exercise.type
    )
)

const isTextType = computed(() =>
    ['fill-blank', 'translation', 'short-answer', 'dictation', 'grammar-correction', 'sentence-construction'].includes(
        props.exercise.type
    )
)

const choiceOptions = computed<string[]>(() => {
    const exercise = props.exercise

    if (
        exercise.type === 'multiple-choice' ||
        exercise.type === 'listening-comprehension' ||
        exercise.type === 'reading-comprehension'
    ) {
        return exercise.options
    }

    return []
})

const choiceOptionsPersian = computed<string[] | undefined>(() => {
    const exercise = props.exercise
    return exercise.type === 'multiple-choice' ? exercise.optionsPersian : undefined
})

const correctChoiceIndex = computed<number>(() => {
    const exercise = props.exercise

    if (
        exercise.type === 'multiple-choice' ||
        exercise.type === 'listening-comprehension' ||
        exercise.type === 'reading-comprehension'
    ) {
        return exercise.correctIndex
    }

    return -1
})

function submit(answer: ExerciseAnswer) {
    if (answered.value) return

    const validation: ExerciseResult = {
        ...validateAnswer(props.exercise, answer),
        ...(hintShown.value || assistance.value ? { hintUsed: true } : {}),
        ...(assistance.value ? { assistance: assistance.value } : {}),
        ...(noAnswerShown.value ? { noAnswer: true, received: '(no answer)' } : {}),
    }

    result.value = validation

    /* A wrong text-type answer demands a mandatory retype before it's emitted (and so
     * before the parent can show Continue) — see services/correctionFlow. Everything
     * else (choices, matching, ordering) emits immediately as before: forcing a retype
     * makes no sense there. */
    if (isTextType.value && !validation.correct) {
        correctionStage.value = 'correcting'
        return
    }

    emit('result', validation)
}

function chooseOption(index: number) {
    if (answered.value) return
    chosenIndex.value = index
    submit({ kind: 'choice', index })
}

/* A double-click to inspect a word inside an option must not commit that option as the
 * answer — see useClickGuard. */
const optionClickGuard = useClickGuard((index: number) => chooseOption(index))

function submitText() {
    submit({ kind: 'text', text: textAnswer.value })
}

function pickSegment(originalIndex: number) {
    if (answered.value) return
    if (pickedPositions.value.includes(originalIndex)) return

    pickedPositions.value.push(originalIndex)

    if (pickedPositions.value.length === segmentCount.value) {
        submit({ kind: 'ordering', order: [...pickedPositions.value] })
    }
}

function unpickSegment(position: number) {
    if (answered.value) return
    pickedPositions.value.splice(position, 1)
}

const segmentCount = computed(() =>
    props.exercise.type === 'sentence-ordering'
        ? props.exercise.segments.length
        : 0
)

/**
 * Word-level analysis for incorrect translation / grammar-correction
 * answers: names the specific wrong words instead of implying the whole
 * sentence was wrong, and separates meaning from wording. Deterministic
 * (services/answerDiff) — scoring itself is untouched.
 */
const answerAnalysis = computed<AnswerAnalysis | null>(() => {
    if (!result.value || result.value.correct) return null

    const exercise = props.exercise

    if (exercise.type !== 'translation' && exercise.type !== 'grammar-correction') return null
    if (!result.value.received || result.value.received === '(no answer)') return null

    return analyzeTextAnswer(exercise.acceptedAnswers, result.value.received)
})

const meaningLabel = computed(() => {
    switch (answerAnalysis.value?.meaning) {
        case 'subject-differs':
            return 'The subject of your sentence differs from the prompt — that changes the meaning.'
        case 'close':
            return 'Your sentence matches the intended meaning — the issue is wording, not meaning.'
        case 'different':
            return 'Your sentence is quite different from the expected answer.'
        default:
            return ''
    }
})

/**
 * After a dictation attempt, surface both forms of any numbers in the
 * sentence (digits — English words — Persian) as learning assistance.
 */
const numberAnnotations = computed(() => {
    if (props.exercise.type !== 'dictation' || !answered.value) return []

    return annotateNumbers(props.exercise.audioText)
})

function submitMatching() {
    if (matchSelection.value.some(selection => selection === null)) return

    submit({
        kind: 'matching',
        matches: matchSelection.value.map((rightIndex, leftIndex) => ({
            leftIndex,
            rightIndex: rightIndex!,
        })),
    })
}
</script>

<template>
    <div>
        <!-- Listening: play button instead of showing the text -->
        <div
            v-if="exercise.type === 'listening-comprehension' || exercise.type === 'dictation'"
            class="mb-5 flex items-center justify-center rounded-2xl bg-practice-50 px-4 py-3"
        >
            <AudioPlayer :text="exercise.audioText" lang="en-US" size="lg" slow tone="practice" label="Listen" />
        </div>

        <!-- Prompt (break-words: long sentences must wrap, never overflow
             the card on narrow screens) -->
        <div class="min-w-0 break-words text-center">
            <p v-if="exercise.type === 'fill-blank'" class="text-lg leading-relaxed">
                {{ exercise.before }}
                <span class="mx-1 inline-block min-w-24 rounded border-b-2 border-practice-500 px-2 font-semibold text-practice-700">
                    {{ answered ? result!.expected : '______' }}
                </span>
                {{ exercise.after }}
            </p>

            <p v-else-if="exercise.type === 'translation'" class="text-xl font-semibold" dir="auto">
                {{ exercise.source }}
            </p>

            <p v-else-if="exercise.type === 'grammar-correction'" class="text-lg">
                Correct this sentence:
                <span class="mt-2 block rounded-2xl bg-bad-50 p-3 font-medium text-ink">
                    {{ exercise.incorrectSentence }}
                </span>
            </p>

            <div v-else-if="exercise.type === 'sentence-construction'" class="text-lg">
                <p class="font-medium">{{ exercise.prompt }}</p>
                <p v-if="exercise.situation" class="mt-2 text-sm text-gray-500">{{ exercise.situation }}</p>
                <p v-if="exercise.promptPersian" class="fa-text mt-2 text-sm text-gray-500" lang="fa">{{ exercise.promptPersian }}</p>
                <div v-if="exercise.scaffolds?.length" class="mt-3 flex flex-wrap justify-center gap-2 text-sm">
                    <span v-for="scaffold in exercise.scaffolds" :key="scaffold" class="rounded-lg bg-practice-50 px-2 py-1 text-practice-800">{{ scaffold }}</span>
                </div>
            </div>

            <p v-else-if="exercise.type === 'sentence-ordering'" class="text-lg text-gray-600">
                Put the words in the correct order.
            </p>

            <p v-else-if="exercise.type === 'matching'" class="text-lg text-gray-600">
                Match each item with its pair.
            </p>

            <p v-else-if="exercise.type === 'dictation'" class="text-lg text-gray-600">
                Type exactly what you hear.
            </p>

            <div v-else-if="'prompt' in exercise" class="text-lg font-medium">
                <p>{{ exercise.prompt }}</p>
                <p v-if="'promptPersian' in exercise && exercise.promptPersian" class="fa-text mt-2 text-sm font-normal text-gray-500" lang="fa">{{ exercise.promptPersian }}</p>
                <p v-if="'promptClarificationPersian' in exercise && exercise.promptClarificationPersian" class="fa-text mt-2 rounded-xl bg-gray-50 p-3 text-sm font-normal text-gray-600" lang="fa">{{ exercise.promptClarificationPersian }}</p>
            </div>
        </div>

        <!-- Choice options. A real <button> can never contain a selectable word (Chromium and
             every other engine refuse double-click selection inside form controls), which is
             why a div acting as a button is used instead — selecting a word to look it up still
             needs the text to be selectable. -->
        <div v-if="isChoiceType" class="mt-6 grid gap-3">
            <div
                v-for="(option, index) in choiceOptions"
                :key="index"
                role="button"
                :tabindex="answered ? -1 : 0"
                :aria-disabled="answered"
                class="min-h-14 cursor-pointer rounded-2xl border border-work-line bg-white p-4 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/30"
                :class="{
                    'border-good-600 bg-good-50': answered && index === correctChoiceIndex,
                    'border-bad-600 bg-bad-50': answered && chosenIndex === index && index !== correctChoiceIndex,
                    'hover:border-practice-500 hover:bg-practice-50': !answered,
                }"
                @click="optionClickGuard.click(index)"
                @dblclick="optionClickGuard.cancelPending()"
                @keydown.enter.prevent="optionClickGuard.click(index)"
                @keydown.space.prevent="optionClickGuard.click(index)"
            >
                <p>{{ option }}</p>
                <p v-if="choiceOptionsPersian?.[index]" class="fa-text mt-1 text-sm text-gray-500" lang="fa">{{ choiceOptionsPersian[index] }}</p>
            </div>
        </div>

        <!-- Text input -->
        <form v-else-if="isTextType && !answered" class="mt-6" @submit.prevent="submitText">
            <input
                v-model="textAnswer"
                autocomplete="off"
                :placeholder="exercise.type === 'grammar-correction'
                    ? 'Type the corrected sentence...'
                    : exercise.type === 'sentence-construction' ? 'Write your own sentence...' : 'Type your answer...'"
                class="field w-full border-work-line text-center text-lg focus:border-practice-500 focus:ring-practice-500/20"
            />
            <button
                type="submit"
                class="mt-4 w-full min-h-12 rounded-2xl bg-practice-600 px-4 font-semibold text-white hover:bg-practice-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/40"
            >
                Check
            </button>

            <!-- Authored hint (when the exercise has one): free to reveal, marks the answer hint-assisted -->
            <div v-if="hint" class="mt-2 text-center" data-testid="authored-hint">
                <button
                    v-if="!hintShown"
                    type="button"
                    class="inline-flex min-h-11 items-center px-3 text-sm text-gray-500 hover:text-gray-800"
                    data-testid="hint-button"
                    @click="hintShown = true"
                >
                    Need a hint?
                </button>
                <div v-else class="rounded-xl bg-amber-50 p-3 text-sm text-amber-800" data-testid="hint-text">
                    <p>{{ hint.english }}</p>
                    <p v-if="hint.persian" class="mt-1" dir="rtl" lang="fa">{{ hint.persian }}</p>
                    <p class="mt-1 text-xs text-amber-700">{{ t('help.hintNote') }}</p>
                </div>
            </div>
        </form>

        <!-- "I don't know" / "Give me a hint" / "Show an example" for typed exercises.
             Asking for help is never punished and never leaves this exercise. -->
        <div v-if="isTextType && !answered" class="mt-3" data-testid="exercise-help">
            <HelpPanel
                :task="helpTask"
                :settings="helpSettings"
                :disabled="!helpEnabled"
                @helped="onHelped"
                @gave-up="giveUp"
            />
        </div>

        <!-- Sentence ordering -->
        <div v-else-if="exercise.type === 'sentence-ordering'" class="mt-6">
            <div class="min-h-14 rounded-xl border-2 border-dashed border-work-line p-3">
                <button
                    v-for="(originalIndex, position) in pickedPositions"
                    :key="`picked-${originalIndex}`"
                    type="button"
                    class="m-1 min-h-10 rounded-xl bg-practice-600 px-3.5 py-1.5 text-sm text-white"
                    @click="unpickSegment(position)"
                >
                    {{ exercise.segments[originalIndex] }}
                </button>
            </div>

            <div class="mt-4 flex flex-wrap justify-center gap-2">
                <button
                    v-for="originalIndex in shuffledSegmentIndexes"
                    :key="`pool-${originalIndex}`"
                    type="button"
                    class="min-h-10 rounded-xl border border-work-line bg-white px-3.5 py-1.5 text-sm transition hover:border-practice-500 hover:bg-practice-50 disabled:opacity-30"
                    :disabled="pickedPositions.includes(originalIndex) || answered"
                    @click="pickSegment(originalIndex)"
                >
                    {{ exercise.segments[originalIndex] }}
                </button>
            </div>
        </div>

        <!-- Matching -->
        <div v-else-if="exercise.type === 'matching'" class="mt-6 space-y-3">
            <div
                v-for="(pair, leftIndex) in exercise.pairs"
                :key="leftIndex"
                class="flex items-center gap-3"
            >
                <span class="flex-1 rounded-xl bg-practice-50 px-3 py-2 text-sm font-medium">
                    {{ pair.left }}
                </span>
                <select
                    v-model="matchSelection[leftIndex]"
                    class="field min-h-11 flex-1 border-work-line"
                    :disabled="answered"
                >
                    <option :value="null">Choose...</option>
                    <option
                        v-for="rightIndex in shuffledRightIndexes"
                        :key="rightIndex"
                        :value="rightIndex"
                    >
                        {{ exercise.pairs[rightIndex].right }}
                    </option>
                </select>
            </div>

            <button
                v-if="!answered"
                type="button"
                class="w-full min-h-12 rounded-2xl bg-practice-600 px-4 font-semibold text-white hover:bg-practice-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/40 disabled:bg-practice-600/40"
                :disabled="matchSelection.some(selection => selection === null)"
                @click="submitMatching"
            >
                Check
            </button>
        </div>

        <!-- Writing response -->
        <form
            v-else-if="exercise.type === 'writing-response' && !answered"
            class="mt-6"
            @submit.prevent="submitText"
        >
            <textarea
                v-model="textAnswer"
                rows="6"
                class="field w-full border-work-line focus:border-practice-500 focus:ring-practice-500/20"
                placeholder="Write your response..."
            />
            <button
                type="submit"
                class="mt-4 w-full min-h-12 rounded-2xl bg-practice-600 px-4 font-semibold text-white hover:bg-practice-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-practice-500/40"
            >
                Submit
            </button>
        </form>

        <!-- Result: the learner's EXACT submitted answer and the canonical
             expected answer are always shown separately — one is never
             substituted for the other. -->
        <div v-if="answered" class="mt-6 rounded-2xl border p-4" :class="result!.correct ? 'border-good-600/25 bg-good-50' : 'border-bad-600/25 bg-bad-50'" role="status">
            <p v-if="result!.noAnswer" class="font-semibold text-amber-800" data-testid="no-answer-status">
                {{ t('help.modelTitle') }} — {{ t('help.tryTitle') }}
            </p>
            <p v-else class="flex items-center gap-2 font-semibold" :class="result!.correct ? 'text-good-600' : 'text-bad-600'">
                <AppIcon :name="result!.correct ? 'check' : 'close'" :size="18" />
                {{ result!.correct ? 'Correct! Well done.' : 'Not quite' }}
            </p>

            <div class="mt-3 space-y-2 text-sm">
                <p>
                    <span class="block text-xs text-gray-500">Your answer</span>
                    <span class="font-medium text-gray-800">{{ result!.received }}</span>
                </p>
                <p>
                    <span class="block text-xs text-gray-500">Correct answer</span>
                    <span class="font-medium text-gray-800">
                        {{ answerAnalysis?.closestAccepted ?? result!.expected }}
                    </span>
                </p>
            </div>

            <!-- Dimension-separated feedback for translation / grammar-correction -->
            <div v-if="answerAnalysis" class="mt-3 space-y-2 text-sm">
                <p v-if="meaningLabel" class="text-gray-600">
                    <span class="text-xs text-gray-500">Meaning: </span>{{ meaningLabel }}
                </p>

                <div v-if="answerAnalysis.corrections.length">
                    <p class="text-xs text-gray-500">
                        What to fix ({{ answerAnalysis.corrections.length }}
                        {{ answerAnalysis.corrections.length === 1 ? 'word' : 'words' }} —
                        the rest of your sentence matches):
                    </p>
                    <CorrectionDiff :ops="answerAnalysis.corrections" class="mt-1" />
                </div>
            </div>

            <p v-if="result!.naturalness === 'acceptable'" class="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" data-testid="naturalness-note">
                Correct, but a native speaker would more likely say it differently.
                <span class="block">{{ result!.naturalnessNote }}</span>
                <span v-if="result!.naturalnessNotePersian" class="mt-1 block" dir="rtl" lang="fa">{{ result!.naturalnessNotePersian }}</span>
            </p>

            <div v-if="result!.errorFeedback" class="mt-3 rounded-xl bg-white/70 p-3 text-sm text-gray-700" data-testid="error-feedback">
                <p>{{ result!.errorFeedback.english }}</p>
                <p class="mt-1" dir="rtl" lang="fa">{{ result!.errorFeedback.persian }}</p>
            </div>

            <p v-if="result!.hintUsed && !result!.noAnswer" class="mt-2 text-xs text-gray-500">{{ t('help.hintNote') }}</p>

            <p v-if="result!.feedback" class="mt-2 text-sm text-gray-600">
                <span v-if="answerAnalysis" class="text-xs text-gray-500">Topic note: </span>{{ result!.feedback }}
            </p>

            <p
                v-if="exercise.explanationPersian"
                class="mt-2 text-sm text-gray-600"
                dir="rtl"
            >
                {{ exercise.explanationPersian }}
            </p>

            <!-- Mandatory correction: must retype the correct answer before Continue can appear. -->
            <form
                v-if="correctionStage === 'correcting'"
                class="mt-4 border-t pt-3"
                :class="result!.correct ? 'border-good-600/15' : 'border-bad-600/15'"
                @submit.prevent="submitCorrection"
                data-testid="correction-form"
            >
                <p class="text-xs font-semibold uppercase tracking-wide text-gray-500">{{ t('exercise.correction.prompt') }}</p>
                <input
                    v-model="correctionText"
                    type="text"
                    autocomplete="off"
                    autocapitalize="off"
                    autocorrect="off"
                    spellcheck="false"
                    :placeholder="t('exercise.correction.placeholder')"
                    class="field mt-1.5 w-full border-work-line text-center focus:border-practice-500 focus:ring-practice-500/20"
                    data-testid="correction-input"
                />
                <p v-if="correctionWrong" class="mt-1.5 text-sm text-bad-600" data-testid="correction-wrong">
                    {{ t('exercise.correction.wrong') }}
                </p>
                <button type="submit" class="mt-2 w-full min-h-11 rounded-xl bg-practice-600 px-4 font-semibold text-white hover:bg-practice-700">
                    {{ t('exercise.correction.submit') }}
                </button>
            </form>
        </div>

        <!-- Number learning assistance (dictation) -->
        <div
            v-if="numberAnnotations.length"
            class="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-4"
        >
            <p class="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Numbers in this sentence
            </p>

            <div
                v-for="item in numberAnnotations"
                :key="item.digits"
                class="mt-2 flex flex-wrap items-baseline gap-x-3 text-sm"
            >
                <span class="font-semibold text-gray-900">{{ item.digits }}</span>
                <span class="text-gray-600">{{ item.english }}</span>
                <span class="text-gray-600" dir="rtl">{{ item.persian }}</span>
            </div>

            <p class="mt-2 text-xs text-gray-400">
                {{ numberAnnotations.some(item => item.reading === 'decimal')
                    ? 'Decimals are read digit by digit after "point" (25.50 — twenty-five point five zero). '
                    : '' }}Both the digit form and the written form are accepted in your answer — but only for the same value.
            </p>
        </div>
    </div>
</template>
