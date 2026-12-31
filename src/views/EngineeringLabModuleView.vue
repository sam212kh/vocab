<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import ExercisePlayer from '../components/exercise/ExercisePlayer.vue'
import HelpPanel from '../components/help/HelpPanel.vue'
import { assistanceFor } from '../services/guidedHelp'
import { clearActiveGlossary, setActiveGlossary } from '../services/activeGlossary'
import LabExpressionCard from '../components/lab/LabExpressionCard.vue'
import LabAnswerFeedback from '../components/lab/LabAnswerFeedback.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import AudioPlayer from '../components/learn/AudioPlayer.vue'
import SpeechButton from '../components/ui/SpeechButton.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import { useEvidenceRecorder } from '../composables/useEvidenceRecorder'
import { evaluateLabAnswer } from '../services/aiClient'
import { loadLabLesson, loadLabManifest } from '../services/engineeringLabContent'
import { resolveExplanationLanguage } from '../services/conversationService'
import { evidenceForLabAnswer, exposureInputs, noAnswerEvidenceForLabTask } from '../services/labEvidence'
import { isLabPreviewEnabled, visibleModules } from '../services/labExpressions'
import { labNumber } from '../services/labLocale'
import { useLocale } from '../services/locale'
import { buildLabAnswerRequest, outcomeFromEvaluation, requestLabAnswerEvaluation } from '../services/labAnswerEvaluation'
import { decideCorrectionFlow } from '../services/correctionFlow'
import { classifyAssistance } from '../services/sentenceEvaluation'
import { isSpeechRecognitionSupported, recognizeSpeech } from '../services/speechRecognition'
import { useAISettingsStore } from '../stores/aiSettings'
import { useEngineeringLabStore, LAB_STEPS } from '../stores/engineeringLab'
import { useLearnerProfileStore } from '../stores/learnerProfile'
import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { usePerformanceStore } from '../stores/performance'
import { useLabAnswerHistoryStore } from '../stores/labAnswerHistory'

import type { LabStep } from '../stores/engineeringLab'
import type { Exercise, ExerciseResult } from '../types/exercise'
import type { LabAnswerEvaluation } from '../services/aiClient'
import type { EvidenceAssistance } from '../types/evidence'
import type { HelpKind, HelpTask } from '../services/guidedHelp'
import type { LabConcept, LabLesson, LabTask } from '../types/engineeringLab'

const MAX_ATTEMPTS = 3

const route = useRoute()
const { t, isPersian } = useLocale()
const n = (value: number) => labNumber(value, isPersian.value)
const lab = useEngineeringLabStore()
const ledger = useLearningEvidenceStore()
const performance = usePerformanceStore()
const labAnswerHistory = useLabAnswerHistoryStore()
const aiSettings = useAISettingsStore()
const learnerProfile = useLearnerProfileStore()
const recorder = useEvidenceRecorder()

const moduleId = computed(() => String(route.params.moduleId))
const topicKey = computed(() => `engineering-lab/${moduleId.value}`)
const preview = isLabPreviewEnabled()

const status = ref<'loading' | 'ready' | 'error' | 'missing'>('loading')
const lesson = ref<LabLesson | null>(null)
const step = ref<LabStep>('teach')

async function load() {
    status.value = 'loading'

    try {
        const entry = visibleModules(await loadLabManifest(), preview).find(module => module.id === moduleId.value)

        if (!entry) { status.value = 'missing'; return }

        lesson.value = await loadLabLesson(entry)
        checkIndex.value = 0
        checkResult.value = null
        checkCorrect.value = 0
        checkAnswered.value = 0
        setActiveGlossary(
            lesson.value.teach
                .filter(expression => expression.meanings?.length)
                .map(expression => ({ word: expression.english, meaning: (expression.meanings as string[]).join('؛ ') })),
        )

        const resume = lab.state.last?.moduleId === moduleId.value ? lab.state.last.step : 'teach'

        step.value = resume
        status.value = 'ready'
        openStep(resume)
    } catch {
        status.value = 'error'
    }
}

onMounted(load)
watch(moduleId, load)
onUnmounted(clearActiveGlossary)

function openStep(next: LabStep) {
    step.value = next
    lab.visit(moduleId.value, next)

    /* Seeing an expression is exposure, never knowledge. */
    if (next === 'teach' && lesson.value) {
        ledger.recordMany(exposureInputs(lesson.value.teach.map(expression => expression.english), topicKey.value))
    }
}

function advance(from: LabStep) {
    lab.completeStep(moduleId.value, from)

    const next = LAB_STEPS[LAB_STEPS.indexOf(from) + 1]

    if (next) openStep(next)
}

const stepLabel = (value: LabStep) => t(`lab.step.${value}`)
const title = computed(() => (isPersian.value ? lesson.value?.titlePersian : lesson.value?.title) ?? '')

/* ---------- check ---------- */

const checkIndex = ref(0)
const checkResult = ref<ExerciseResult | null>(null)
const checkCorrect = ref(0)
const checkAnswered = ref(0)

const checkExercise = computed<Exercise | null>(() => lesson.value?.check[checkIndex.value] ?? null)
const checkFinished = computed(() => !!lesson.value && checkIndex.value >= lesson.value.check.length)

function onCheckResult(result: ExerciseResult) {
    if (!checkExercise.value || checkResult.value) return

    checkResult.value = result
    checkAnswered.value++
    if (result.correct) checkCorrect.value++

    recorder.recordExercise(checkExercise.value, result, topicKey.value)
}

function nextCheck() {
    checkResult.value = null
    checkIndex.value++
}

/* ---------- produce ---------- */

interface TaskState {
    text: string
    mode: 'text' | 'voice'
    /** Recognizer confidence for the current voice answer; null for typed text. */
    voiceConfidence: number | null
    listening: boolean
    voiceMessage: string
    frameShown: boolean
    attempt: number
    phase: 'writing' | 'evaluating' | 'feedback' | 'unavailable'
    evaluation: LabAnswerEvaluation | null
    info: { provider: string; model: string; fallbackUsed: boolean }
    /** Epoch ms of the submission currently in feedback; 0 until a submission is kept. */
    submittedAt: number
    message: string
    seenCorrection: string | null
    /** Which AI help (hint / model answer) the learner has seen for the text now in the box. */
    assistance: EvidenceAssistance | null
}

const tasks = reactive<Record<string, TaskState>>({})

const voiceSupported = isSpeechRecognitionSupported()

function stateFor(task: LabTask): TaskState {
    return (tasks[task.id] ??= {
        text: lab.draftFor(moduleId.value, task.id),
        mode: 'text',
        voiceConfidence: null,
        listening: false,
        voiceMessage: '',
        frameShown: false,
        attempt: 1,
        phase: 'writing',
        evaluation: null,
        info: { provider: '', model: '', fallbackUsed: false },
        submittedAt: 0,
        message: '',
        seenCorrection: null,
        assistance: null,
    })
}

/* ---------- guided help: "I don't know" / hint / example, per task ---------- */

function helpTaskFor(task: LabTask): HelpTask {
    return {
        promptEnglish: task.prompt,
        promptPersian: task.promptPersian,
        targetExpressions: task.targetExpressions ?? [],
    }
}

const helpSettings = computed(() => ({
    provider: aiSettings.settings.provider,
    model: aiSettings.settings.model,
    allowFallback: aiSettings.settings.allowFallback,
    explanationLanguage: resolveExplanationLanguage(),
    selfReportedLevel: learnerProfile.profile.selfReportedLevel ?? '',
}))

function onHelped(task: LabTask, kind: HelpKind) {
    stateFor(task).assistance = assistanceFor(kind)
}

/** "I don't know" on a task: a no-answer for its objective and targets, so it is re-taught. */
function onGaveUp(task: LabTask) {
    if (!lesson.value) return

    ledger.recordMany(noAnswerEvidenceForLabTask({
        moduleKey: topicKey.value,
        objectiveId: lesson.value.objectives[0]?.id,
        ctx: `${moduleId.value}/${task.id}`,
        level: task.kind === 'role-play' ? 'application' : 'production',
        inputMethod: 'text',
        independent: true,
        expressions: task.targetExpressions ?? [],
    }))
}

/** The author-verified concept behind a task, when it names one. Without it nothing technical is judged. */
function conceptFor(task: LabTask): LabConcept | null {
    const id = task.conceptIds?.[0]

    return (id && lesson.value?.concepts?.find(concept => concept.id === id)) || null
}

async function listen(task: LabTask) {
    const state = stateFor(task)

    if (state.listening || !voiceSupported) return

    state.listening = true
    state.voiceMessage = ''

    try {
        const result = await recognizeSpeech()

        if (result?.transcript?.trim()) {
            state.text = result.transcript.trim()
            state.mode = 'voice'
            state.voiceConfidence = result.confidence
            lab.setDraft(moduleId.value, task.id, state.text)
        } else {
            state.voiceMessage = t('lab.voice.failed')
        }
    } catch {
        state.voiceMessage = t('lab.voice.failed')
    } finally {
        state.listening = false
    }
}

function onInput(task: LabTask, text: string) {
    const state = stateFor(task)

    /* Editing a transcript by hand makes it typed text again: voice evidence must stay honest. */
    if (state.mode === 'voice' && text !== state.text) {
        state.mode = 'text'
        state.voiceConfidence = null
    }

    state.text = text
    lab.setDraft(moduleId.value, task.id, text)
}

async function submit(task: LabTask) {
    const state = stateFor(task)

    if (!state.text.trim() || state.phase === 'evaluating' || !aiSettings.settings.enabled) return

    state.phase = 'evaluating'
    state.message = ''

    const concept = conceptFor(task)

    const request = buildLabAnswerRequest(task, concept, state.text, state.mode, {
        provider: aiSettings.settings.provider,
        model: aiSettings.settings.model,
        allowFallback: aiSettings.settings.allowFallback,
        explanationLanguage: resolveExplanationLanguage(),
        selfReportedLevel: learnerProfile.profile.selfReportedLevel ?? '',
    })

    const result = await requestLabAnswerEvaluation(evaluateLabAnswer, request)

    if (result.source !== 'ai') {
        /* Nothing recorded, nothing fabricated, text stays in the box. */
        state.message = result.source === 'unavailable' ? result.message : ''
        state.phase = result.source === 'unavailable' ? 'unavailable' : 'writing'
        return
    }

    state.evaluation = result.evaluation
    state.info = { provider: result.provider, model: result.model, fallbackUsed: result.fallbackUsed }
    state.submittedAt = 0
    state.phase = 'feedback'

    /* AI help (hint / model answer) is assistance exactly like the authored frame is. */
    const independent = state.assistance === null && classifyAssistance(state.text, { attempt: state.attempt, hintUsed: state.frameShown, seenCorrection: state.seenCorrection }) === 'none'

    /* Every attempt is kept, oldest first within a task — a retry never overwrites a previous submission or its evaluation. */
    const historySubmission = labAnswerHistory.addSubmission(`${moduleId.value}/${task.id}`, state.text, state.assistance, independent, {
        taskTitle: lesson.value?.title,
        taskTitlePersian: lesson.value?.titlePersian,
        prompt: task.prompt,
        promptPersian: task.promptPersian,
    })
    labAnswerHistory.addEvaluation(historySubmission.id, result.evaluation)
    state.submittedAt = historySubmission.submittedAt

    const { evidence, performance: events } = evidenceForLabAnswer({
        moduleKey: topicKey.value,
        objectiveId: lesson.value?.objectives[0]?.id,
        ctx: `${moduleId.value}/${task.id}`,
        level: task.kind === 'role-play' ? 'application' : 'production',
        inputMethod: state.mode,
        voiceConfidence: state.voiceConfidence,
        independent,
        verified: true,
        outcome: outcomeFromEvaluation(result.evaluation, concept?.id),
        /* A target the learner did not use is not a language failure, so only used ones are evidenced. */
        expressions: (task.targetExpressions ?? [])
            .filter(target => state.text.toLowerCase().includes(target.toLowerCase()))
            .map(text => ({ text, ok: result.evaluation.language.correct })),
    })

    ledger.recordMany(evidence.map(entry => (state.assistance ? { ...entry, assistance: state.assistance } : entry)))
    for (const event of events) performance.record(event)
}

function retry(task: LabTask) {
    const state = stateFor(task)

    state.seenCorrection = state.evaluation?.naturalVersion || null
    state.attempt++
    state.phase = 'writing'
}

/*
 * Mandatory correction: a wrong/partial verdict no longer lets the learner move on just by
 * seeing the model answer — retry() must actually be used until the verdict improves, or
 * MAX_ATTEMPTS is reached (capped so a strict AI grader can't stall them forever). See
 * services/correctionFlow for the same shape used by text exercises; this one is re-graded
 * by AI each retry (a fresh submission via labAnswerHistory, never overwriting the original),
 * so it goes through decideCorrectionFlow with a cap instead of the uncapped text-exercise path.
 */
function taskResolved(task: LabTask): boolean {
    const state = tasks[task.id]
    if (!state || state.phase !== 'feedback') return false

    const verdict = state.evaluation?.technical.verdict
    const decision = decideCorrectionFlow(verdict === 'correct' || verdict === 'cannot-judge', {
        stage: 'correcting',
        correctionAttemptsUsed: state.attempt - 1,
    }, { capped: MAX_ATTEMPTS - 1 })

    return decision.action === 'accept' || decision.action === 'release-after-cap'
}

const allTasksAttempted = computed(() => !!lesson.value && lesson.value.produce.every(task => taskResolved(task)))
/** True once something was actually submitted and flagged, so the "must correct" note never shows before any attempt. */
const hasUnresolvedAttempt = computed(() =>
    !!lesson.value && lesson.value.produce.some(task => tasks[task.id]?.phase === 'feedback' && !taskResolved(task))
)
const finished = computed(() => lab.stepsDone(moduleId.value).includes('produce'))

function finish() {
    lab.completeStep(moduleId.value, 'produce')
}
</script>

<template>
    <div class="mx-auto max-w-3xl space-y-5">
        <RouterLink to="/engineering-lab" class="inline-flex min-h-11 items-center text-sm font-medium text-accent-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
            {{ isPersian ? '→' : '←' }} {{ t('lab.back') }}
        </RouterLink>

        <StateBlock v-if="status === 'loading'" kind="loading" :title="t('lab.title')" />
        <StateBlock v-else-if="status === 'error'" kind="error" :title="t('lab.loadError')" :action-label="t('lab.retry')" @action="load" />
        <StateBlock v-else-if="status === 'missing'" kind="empty" :title="t('lab.empty')" />

        <template v-else-if="lesson">
            <header>
                <h1 class="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{{ title }}</h1>
                <p v-if="lesson.objectives[0]" class="mt-1 text-sm text-gray-600" :lang="isPersian ? 'fa' : 'en'">
                    {{ isPersian ? lesson.objectives[0].textPersian ?? lesson.objectives[0].text : lesson.objectives[0].text }}
                </p>
            </header>

            <p v-if="preview" class="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" role="note">{{ t('lab.preview') }}</p>

            <nav :aria-label="t('lab.steps')">
                <ol class="grid grid-cols-4 gap-1 rounded-2xl bg-gray-100 p-1">
                    <li v-for="value in LAB_STEPS" :key="value">
                        <button
                            type="button"
                            class="min-h-11 w-full rounded-xl px-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30"
                            :class="step === value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'"
                            :aria-current="step === value ? 'step' : undefined"
                            @click="openStep(value)"
                        >{{ stepLabel(value) }}</button>
                    </li>
                </ol>
            </nav>

            <!-- teach -->
            <section v-if="step === 'teach'" class="space-y-4">
                <p class="text-sm text-gray-600">{{ t('lab.teach.intro') }}</p>
                <LabExpressionCard v-for="expression in lesson.teach" :key="expression.id" :expression="expression" :module-id="moduleId" :allow-unreviewed="preview" />
                <button type="button" class="btn-primary btn-lg w-full" @click="advance('teach')">{{ t('lab.teach.continue') }}</button>
            </section>

            <!-- check -->
            <section v-else-if="step === 'check'" class="space-y-4">
                <p class="text-sm text-gray-600">{{ t('lab.check.intro') }}</p>

                <template v-if="!checkFinished && checkExercise">
                    <ExercisePlayer :exercise="checkExercise" @result="onCheckResult" />
                    <button v-if="checkResult" type="button" class="btn-primary btn-lg w-full" @click="nextCheck">{{ t('lab.check.next') }}</button>
                </template>

                <div v-else class="surface p-5" role="status">
                    <h2 class="text-lg font-semibold text-gray-900">{{ t('lab.check.done') }}</h2>
                    <p class="mt-1 text-sm text-gray-600">{{ t('lab.check.score', { correct: n(checkCorrect), total: n(checkAnswered) }) }}</p>
                    <button type="button" class="btn-primary btn-lg mt-4 w-full" @click="advance('check')">{{ t('lab.check.continue') }}</button>
                </div>
            </section>

            <!-- listen -->
            <section v-else-if="step === 'listen'" class="space-y-4">
                <p class="text-sm text-gray-600">{{ t('lab.listen.intro') }}</p>
                <ul v-if="lesson.dialogue?.length" class="surface divide-y divide-gray-100">
                    <li v-for="(line, index) in lesson.dialogue" :key="index" class="p-4">
                        <p class="text-xs font-semibold uppercase tracking-wide text-gray-400" dir="ltr">{{ line.speaker }}</p>
                        <div class="flex items-start gap-2">
                            <p class="flex-1 text-gray-900" dir="ltr" lang="en">{{ line.english }}</p>
                            <AudioPlayer :text="line.english" size="sm" :label="line.english" />
                        </div>
                        <p class="fa-text mt-1 text-sm text-gray-500" lang="fa">{{ line.persian }}</p>
                    </li>
                </ul>
                <button type="button" class="btn-primary btn-lg w-full" @click="advance('listen')">{{ t('lab.listen.continue') }}</button>
            </section>

            <!-- produce -->
            <section v-else class="space-y-6">
                <p class="text-sm text-gray-600">{{ t('lab.produce.intro') }}</p>
                <p v-if="!aiSettings.settings.enabled" class="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" role="note">{{ t('lab.produce.aiOff') }}</p>

                <article v-for="task in lesson.produce" :key="task.id" class="surface p-4 sm:p-5">
                    <div class="flex items-start gap-2">
                        <p class="flex-1 text-gray-900" dir="ltr" lang="en">{{ task.prompt }}</p>
                        <AudioPlayer :text="task.prompt" size="sm" :label="task.prompt" />
                    </div>
                    <p class="fa-text mt-1.5 text-sm text-gray-600" lang="fa">{{ task.promptPersian }}</p>
                    <p v-if="task.targetExpressions?.length" class="mt-2 text-xs text-gray-500">{{ t('lab.produce.useTargets') }}: <b dir="ltr">{{ task.targetExpressions.join(', ') }}</b></p>

                    <details v-if="labAnswerHistory.getSubmissionsForTask(`${moduleId}/${task.id}`).length" class="mt-3 border-t border-gray-100 pt-3 text-sm">
                        <summary class="cursor-pointer select-none font-medium text-gray-600">{{ t('lab.produce.previousAttempts', { count: labAnswerHistory.getSubmissionsForTask(`${moduleId}/${task.id}`).length }) }}</summary>
                        <ul class="mt-2 space-y-2">
                            <li v-for="(attempt, attemptIndex) in labAnswerHistory.getSubmissionsForTask(`${moduleId}/${task.id}`)" :key="attempt.id" class="border-t border-gray-200 pt-2 first:border-t-0 first:pt-0">
                                <details>
                                    <summary class="cursor-pointer select-none">
                                        <span class="text-xs text-gray-400">{{ new Date(attempt.submittedAt).toLocaleString(isPersian ? 'fa-IR-u-ca-gregory' : 'en-US') }} · {{ attempt.independent ? t('lab.produce.independent') : t('lab.produce.assisted') }}</span>
                                        <span v-if="attempt.evaluations.length" class="ms-2 text-xs font-medium" :class="attempt.evaluations[attempt.evaluations.length - 1].technical.verdict === 'correct' ? 'text-green-700' : attempt.evaluations[attempt.evaluations.length - 1].technical.verdict === 'incorrect' ? 'text-red-700' : 'text-amber-700'">
                                            {{ t(`lab.fb.verdict.${attempt.evaluations[attempt.evaluations.length - 1].technical.verdict}`) }}
                                        </span>
                                    </summary>
                                    <LabAnswerFeedback
                                        v-if="attempt.evaluations.length"
                                        :evaluation="attempt.evaluations[attempt.evaluations.length - 1]"
                                        provider=""
                                        model=""
                                        :fallback-used="false"
                                        :can-retry="false"
                                        :report-content-id="`lab-answer:${moduleId}/${task.id}#${attempt.id}`"
                                        :original-answer="attempt.text"
                                        :submitted-at="attempt.submittedAt"
                                        :attempt="attemptIndex + 1"
                                    />
                                    <p v-else class="mt-1 text-gray-800" dir="ltr" lang="en">{{ attempt.text }}</p>
                                </details>
                            </li>
                        </ul>
                    </details>

                    <!-- compose tools: set apart from the read-only prompt above with a divider, not another card -->
                    <div class="mt-4 border-t border-gray-100 pt-4">
                        <div class="flex flex-wrap items-center gap-2">
                            <button
                                v-if="voiceSupported"
                                type="button"
                                class="btn-secondary inline-flex items-center gap-2"
                                :disabled="stateFor(task).listening || stateFor(task).phase === 'evaluating' || stateFor(task).phase === 'feedback'"
                                @click="listen(task)"
                            >
                                <AppIcon name="mic" :size="16" />
                                {{ stateFor(task).listening ? t('lab.voice.listening') : t('lab.voice.start') }}
                            </button>
                            <span v-if="stateFor(task).mode === 'voice'" class="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-ink">{{ t('lab.produce.mode.voice') }}</span>
                        </div>

                        <p v-if="!voiceSupported" class="mt-2 text-xs text-gray-500">{{ t('lab.voice.unsupported') }}</p>
                        <p v-if="stateFor(task).voiceMessage" class="mt-2 text-xs text-amber-700" role="status">{{ stateFor(task).voiceMessage }}</p>
                        <p v-else-if="stateFor(task).mode === 'voice'" class="mt-2 text-xs text-gray-500">{{ t('lab.voice.transcript') }}</p>

                        <textarea
                            :value="stateFor(task).text"
                            rows="4"
                            maxlength="600"
                            dir="auto"
                            :aria-label="task.prompt"
                            :placeholder="t('lab.produce.placeholder')"
                            :disabled="stateFor(task).phase === 'evaluating' || stateFor(task).phase === 'feedback'"
                            class="field mt-2 w-full"
                            @input="onInput(task, ($event.target as HTMLTextAreaElement).value)"
                        />

                        <p v-if="stateFor(task).attempt > 1 && stateFor(task).phase === 'writing'" class="mt-2 text-xs text-gray-500">{{ t('lab.produce.attempt', { n: n(stateFor(task).attempt) }) }}</p>

                        <!-- "I don't know" / "Give me a hint" / "Show an example" -->
                        <div v-if="aiSettings.settings.enabled && stateFor(task).phase === 'writing'" class="mt-3" :data-testid="`lab-help-${task.id}`">
                            <HelpPanel
                                :task="helpTaskFor(task)"
                                :settings="helpSettings"
                                @helped="onHelped(task, $event)"
                                @gave-up="onGaveUp(task)"
                            />
                        </div>

                        <template v-if="task.frame">
                            <button v-if="!stateFor(task).frameShown" type="button" class="mt-2 inline-flex min-h-11 items-center text-sm text-gray-600 hover:text-gray-900" @click="stateFor(task).frameShown = true">{{ t('lab.produce.frame') }}</button>
                            <p v-else class="mt-2 flex items-start gap-1.5 text-sm text-amber-800">
                                <span class="flex-1"><span dir="ltr" lang="en">{{ task.frame }}</span> <span class="text-xs text-gray-500">({{ t('lab.produce.frameNote') }})</span></span>
                                <SpeechButton :text="task.frame" lang="en-US" />
                            </p>
                        </template>
                    </div>

                    <!-- result: separated from the tools above by real space, not just a border -->
                    <div class="mt-5">
                        <template v-if="stateFor(task).phase === 'writing'">
                            <button type="button" class="btn-primary btn-lg w-full" :disabled="!stateFor(task).text.trim() || !aiSettings.settings.enabled" @click="submit(task)">{{ t('lab.produce.submit') }}</button>
                        </template>

                        <p v-else-if="stateFor(task).phase === 'evaluating'" class="text-center text-sm text-gray-500" role="status" aria-live="polite">{{ t('lab.produce.checking') }}</p>

                        <div v-else-if="stateFor(task).phase === 'unavailable'" class="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm" role="alert">
                            <p class="text-amber-800">{{ stateFor(task).message }}</p>
                            <p class="text-xs text-amber-700">{{ t('lab.produce.unavailable') }}</p>
                            <button type="button" class="btn-primary btn-lg w-full" @click="submit(task)">{{ t('lab.produce.retry') }}</button>
                        </div>

                        <template v-else-if="stateFor(task).evaluation">
                            <LabAnswerFeedback
                                :evaluation="stateFor(task).evaluation!"
                                :provider="stateFor(task).info.provider"
                                :model="stateFor(task).info.model"
                                :fallback-used="stateFor(task).info.fallbackUsed"
                                :can-retry="stateFor(task).attempt < MAX_ATTEMPTS"
                                :report-content-id="`lab-answer:${moduleId}/${task.id}`"
                                :original-answer="stateFor(task).text"
                                :submitted-at="stateFor(task).submittedAt || undefined"
                                :attempt="labAnswerHistory.getSubmissionsForTask(`${moduleId}/${task.id}`).length"
                                @retry="retry(task)"
                            />
                        </template>
                    </div>
                </article>

                <div v-if="finished" class="surface p-5" role="status">
                    <p class="text-sm text-gray-700">{{ t('lab.produce.finished') }}</p>
                    <RouterLink to="/engineering-lab" class="btn-secondary btn-lg mt-3 inline-flex">{{ t('lab.back') }}</RouterLink>
                </div>
                <template v-else>
                    <p v-if="!allTasksAttempted && hasUnresolvedAttempt" class="mb-2 text-center text-sm text-gray-500">{{ t('lab.produce.mustCorrect') }}</p>
                    <button type="button" class="btn-primary btn-lg w-full" :disabled="!allTasksAttempted" @click="finish">{{ t('lab.produce.finish') }}</button>
                </template>
            </section>
        </template>
    </div>
</template>
