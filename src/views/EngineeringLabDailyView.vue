<script setup lang="ts">
import { computed, ref } from 'vue'

import AppIcon from '../components/ui/AppIcon.vue'
import AudioPlayer from '../components/learn/AudioPlayer.vue'
import SpeechButton from '../components/ui/SpeechButton.vue'
import HelpPanel from '../components/help/HelpPanel.vue'
import LabAnswerFeedback from '../components/lab/LabAnswerFeedback.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import { evaluateLabAnswer, sendPromptEvaluation } from '../services/aiClient'
import { resolveExplanationLanguage } from '../services/conversationService'
import { loadDailyItem, loadDailyManifest, loadPromptChallenge, loadPromptManifest } from '../services/engineeringLabContent'
import { buildLabAnswerRequest, outcomeFromEvaluation, requestLabAnswerEvaluation } from '../services/labAnswerEvaluation'
import { completeDaily, currentStreak, dayKey, emptyDailyState, evaluatorFor, poolProgress, selectDaily } from '../services/labDaily'
import { assistanceFor } from '../services/guidedHelp'
import { evidenceForLabAnswer, noAnswerEvidenceForLabTask } from '../services/labEvidence'
import { labNumber } from '../services/labLocale'
import { useLocale } from '../services/locale'
import { isSpeechRecognitionSupported, recognizeSpeech } from '../services/speechRecognition'
import { dimensionsFor, evidenceForPromptAttempt } from '../services/promptWorkshop'
import { requestPromptEvaluation } from '../services/promptWorkshopService'
import { useAISettingsStore } from '../stores/aiSettings'
import { useEngineeringLabStore } from '../stores/engineeringLab'
import { useLabAnswerHistoryStore } from '../stores/labAnswerHistory'
import { useLearnerProfileStore } from '../stores/learnerProfile'
import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { usePerformanceStore } from '../stores/performance'

import type { LabAnswerEvaluation, PromptEvaluationResult } from '../services/aiClient'
import type { EvidenceAssistance } from '../types/evidence'
import type { HelpContext, HelpKind, HelpTask } from '../services/guidedHelp'
import type { LabDailyItem, LabDailyState } from '../types/engineeringLab'

const { t, isPersian } = useLocale()
const n = (value: number) => labNumber(value, isPersian.value)
const lab = useEngineeringLabStore()
const ledger = useLearningEvidenceStore()
const labAnswerHistory = useLabAnswerHistoryStore()
const performance = usePerformanceStore()
const aiSettings = useAISettingsStore()
const learnerProfile = useLearnerProfileStore()

const status = ref<'loading' | 'ready' | 'error' | 'empty'>('loading')
const item = ref<LabDailyItem | null>(null)
const state = ref<LabDailyState>(emptyDailyState())
const progress = ref({ seen: 0, total: 0 })
const alreadyDone = ref(false)

const draft = ref('')
const sending = ref(false)
const message = ref('')

const voiceSupported = isSpeechRecognitionSupported()
const answerMode = ref<'text' | 'voice'>('text')
const listening = ref(false)
const voiceMessage = ref('')

async function listen() {
    if (listening.value || !voiceSupported) return

    listening.value = true
    voiceMessage.value = ''

    try {
        const result = await recognizeSpeech()

        if (result?.transcript?.trim()) {
            draft.value = result.transcript.trim()
            answerMode.value = 'voice'
        } else {
            voiceMessage.value = t('lab.voice.failed')
        }
    } catch {
        voiceMessage.value = t('lab.voice.failed')
    } finally {
        listening.value = false
    }
}

function onDraftInput(text: string) {
    if (answerMode.value === 'voice' && text !== draft.value) answerMode.value = 'text'
    draft.value = text
}

/**
 * Help state. `assistance` is the strongest help the learner has SEEN for the answer now in
 * the box — the next submission is recorded as assisted practice, never as independent work.
 */
const assistance = ref<EvidenceAssistance | null>(null)
const helpDisabled = computed(() => sending.value || alreadyDone.value)
const answerResult = ref<{ evaluation: LabAnswerEvaluation; provider: string; model: string; fallbackUsed: boolean } | null>(null)
const promptResult = ref<PromptEvaluationResult | null>(null)
/** The exact text of the answer currently in feedback — kept for the review, never altered. */
const submittedAnswer = ref('')
const submittedAt = ref(0)
/** Dimensions to judge an `improve-prompt` item against, borrowed from its workshop challenge. */
const promptDimensions = ref<string[]>([])

const today = dayKey(new Date())

async function load() {
    status.value = 'loading'

    try {
        const pool = await loadDailyManifest()
        const selection = selectDaily(pool, lab.dailyState() ?? emptyDailyState(), today)

        if (!selection) { status.value = 'empty'; return }

        /* Persist the choice immediately: today's task must not change on the next load. */
        lab.saveDaily(selection.state)
        state.value = selection.state
        alreadyDone.value = selection.done
        progress.value = poolProgress(pool, selection.state)
        item.value = await loadDailyItem(selection.item)

        if (item.value.kind === 'improve-prompt' && item.value.challengeId) {
            const entry = (await loadPromptManifest()).find(candidate => candidate.id === item.value?.challengeId)

            promptDimensions.value = entry?.file ? dimensionsFor(await loadPromptChallenge(entry)) : []
        }

        status.value = 'ready'
    } catch {
        status.value = 'error'
    }
}

void load()

const streak = computed(() => currentStreak(state.value, today))
const settings = () => ({
    provider: aiSettings.settings.provider,
    model: aiSettings.settings.model,
    allowFallback: aiSettings.settings.allowFallback,
    explanationLanguage: resolveExplanationLanguage(),
})

/** What the help request needs to know about today's task. */
const helpTask = computed<HelpTask | null>(() => {
    const active = item.value

    return active
        ? {
            promptEnglish: active.prompt,
            promptPersian: active.promptPersian,
            situation: [active.audience ? `Audience: ${active.audience}` : '', active.snippet ? `Code/log the learner is reacting to:\n${active.snippet}` : ''].filter(Boolean).join('\n\n') || undefined,
        }
        : null
})

function onHelped(kind: HelpKind) {
    assistance.value = assistanceFor(kind)

    const active = item.value

    /* "I don't know" is a real signal that must be scheduled, not a wrong answer: record a
     * no-answer on the objective the task assesses. A hint alone reveals nothing, so it is
     * only an assistance marker, not a no-answer. */
    if (kind !== 'dont-know' || !active) return

    ledger.recordMany(noAnswerEvidenceForLabTask({
        moduleKey: `engineering-lab/daily/${active.id}`,
        objectiveId: active.kind,
        ctx: `daily:${active.id}`,
        level: 'application',
        inputMethod: 'text',
        independent: true,
    }))
}

function markDone() {
    const next = completeDaily(state.value, today)

    state.value = next
    lab.saveDaily(next)
    alreadyDone.value = true
}

async function submitAnswer(active: LabDailyItem, text: string) {
    const result = await requestLabAnswerEvaluation(
        evaluateLabAnswer,
        buildLabAnswerRequest(
            { prompt: active.prompt, ...(active.audience ? { audience: active.audience } : {}) },
            active.concept ?? null,
            text,
            answerMode.value,
            { ...settings(), selfReportedLevel: learnerProfile.profile.selfReportedLevel ?? '' },
        ),
    )

    /* An empty answer never reaches the gateway, so it is not an outage either. */
    if (result.source === 'rejected') return
    if (result.source !== 'ai') { message.value = result.message; return }

    answerResult.value = result
    submittedAnswer.value = text
    submittedAt.value = Date.now()

    /* Every Daily Lab answer is kept like a module answer: one attempt per submission,
     * appended — never overwriting an earlier one. A failed review records nothing. */
    const submission = labAnswerHistory.addSubmission(`daily/${active.id}`, text, assistance.value, assistance.value === null, {
        taskTitle: active.title,
        taskTitlePersian: active.titlePersian,
        prompt: active.prompt,
        promptPersian: active.promptPersian,
    })
    labAnswerHistory.addEvaluation(submission.id, result.evaluation)
    submittedAt.value = submission.submittedAt

    const { evidence, performance: events } = evidenceForLabAnswer({
        moduleKey: `engineering-lab/daily/${active.id}`,
        objectiveId: active.kind,
        ctx: `daily:${active.id}`,
        level: 'application',
        inputMethod: answerMode.value,
        /* Helped answers are practice, never independent work. */
        independent: assistance.value === null,
        verified: true,
        outcome: outcomeFromEvaluation(result.evaluation, active.concept?.id),
    })

    /* Tag HOW the answer was produced so hint- and model-assisted stay distinguishable. */
    ledger.recordMany(evidence.map(entry => (assistance.value ? { ...entry, assistance: assistance.value } : entry)))
    for (const event of events) performance.record(event)
    markDone()
}

async function submitPrompt(active: LabDailyItem, text: string) {
    const result = await requestPromptEvaluation(sendPromptEvaluation, {
        /* The daily item is its own brief; only the dimensions are borrowed from the challenge. */
        challenge: { brief: active.prompt, context: [] },
        learnerPrompt: text,
        dimensions: promptDimensions.value,
        ...settings(),
    })

    if (result.source !== 'ai') { message.value = result.message; return }

    promptResult.value = result.evaluation

    const { evidence, performance: events } = evidenceForPromptAttempt({
        challengeId: `daily/${active.id}`,
        evaluation: result.evaluation,
        /* Seeing the model answer before answering is the same fact as a reveal. */
        afterReveal: assistance.value !== null,
    })

    ledger.recordMany(evidence.map(entry => (assistance.value ? { ...entry, assistance: assistance.value } : entry)))
    for (const event of events) performance.record(event)
    markDone()
}

async function submit() {
    const active = item.value

    if (!active || sending.value || !draft.value.trim() || !aiSettings.settings.enabled) return

    sending.value = true
    message.value = ''
    answerResult.value = null
    promptResult.value = null

    try {
        if (evaluatorFor(active) === 'prompt' && promptDimensions.value.length) await submitPrompt(active, draft.value.trim())
        else await submitAnswer(active, draft.value.trim())
    } finally {
        sending.value = false
    }
}

/* Help already seen stays seen: a retry after help is still assisted practice. */
function retry() {
    answerResult.value = null
    promptResult.value = null
    message.value = ''
}

const verdictLabel = (verdict: string) =>
    verdict === 'met' ? t('lab.pw.met') : verdict === 'partly' ? t('lab.pw.partly') : verdict === 'missing' ? t('lab.pw.missing') : t('lab.pw.cannotJudge')
</script>

<template>
    <div class="mx-auto flex max-w-3xl flex-col gap-5">
        <RouterLink to="/engineering-lab" class="inline-flex min-h-11 items-center text-sm font-medium text-accent-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
            {{ isPersian ? '→' : '←' }} {{ t('lab.back') }}
        </RouterLink>

        <StateBlock v-if="status === 'loading'" kind="loading" :title="t('lab.daily.heading')" />
        <StateBlock v-else-if="status === 'error'" kind="error" :title="t('lab.loadError')" :action-label="t('lab.retry')" @action="load" />
        <StateBlock v-else-if="status === 'empty'" kind="empty" :title="t('lab.daily.empty')" />

        <template v-else-if="item">
            <header>
                <h1 class="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{{ t('lab.daily.heading') }}</h1>
                <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
                    <span>{{ streak > 0 ? t('lab.daily.streak', { n: n(streak) }) : t('lab.daily.noStreak') }}</span>
                    <span>{{ t('lab.daily.pool', { seen: n(progress.seen), total: n(progress.total) }) }}</span>
                </div>
            </header>

            <section class="surface p-5" aria-labelledby="daily-task">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="eyebrow text-accent-ink">{{ t(`lab.daily.kind.${item.kind}`) }}</p>
                    <p class="text-xs text-gray-500">{{ t('lab.daily.minutes', { n: n(item.estimatedMinutes) }) }}</p>
                </div>
                <h2 id="daily-task" class="mt-1 text-lg font-semibold text-gray-900">{{ isPersian ? item.titlePersian : item.title }}</h2>
                <div class="mt-2 flex items-start gap-2">
                    <p class="flex-1 text-gray-900" dir="ltr" lang="en">{{ item.prompt }}</p>
                    <AudioPlayer :text="item.prompt" size="sm" :label="item.prompt" />
                </div>
                <p class="fa-text mt-1 text-sm text-gray-600" lang="fa">{{ item.promptPersian }}</p>

                <pre v-if="item.snippet" class="mt-3 overflow-x-auto rounded-xl bg-gray-50 p-3 text-xs text-gray-800" dir="ltr"><code>{{ item.snippet }}</code></pre>

                <p v-if="item.audience" class="mt-3 flex items-start gap-1.5 text-xs text-gray-600">
                    <span class="flex-1"><span class="font-semibold">{{ t('lab.sc.audience') }}:</span> <span dir="ltr" lang="en">{{ item.audience }}</span></span>
                    <SpeechButton :text="item.audience" lang="en-US" />
                </p>
                <p class="mt-3 text-xs text-gray-400">{{ t('lab.daily.fixed') }}</p>
            </section>

            <p v-if="alreadyDone" class="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
                <span class="font-semibold">{{ t('lab.daily.done') }}</span> — {{ t('lab.daily.doneNote') }}
            </p>

            <p v-if="!aiSettings.settings.enabled" class="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" role="note">{{ t('lab.daily.aiOff') }}</p>

            <section aria-labelledby="daily-answer">
                <h2 id="daily-answer" class="sr-only">{{ t('lab.daily.submit') }}</h2>
                <textarea
                    :value="draft"
                    rows="8"
                    maxlength="4000"
                    dir="auto"
                    :disabled="sending || !aiSettings.settings.enabled"
                    :placeholder="t('lab.daily.placeholder')"
                    :aria-label="isPersian ? item.titlePersian : item.title"
                    class="field w-full"
                    @input="onDraftInput(($event.target as HTMLTextAreaElement).value)"
                />
                <div class="mt-2 flex flex-wrap items-center gap-3">
                    <button type="button" class="btn-primary btn-lg" :disabled="!draft.trim() || sending || !aiSettings.settings.enabled" @click="submit">
                        {{ t('lab.daily.submit') }}
                    </button>
                    <button
                        v-if="voiceSupported"
                        type="button"
                        class="btn-secondary inline-flex items-center gap-2"
                        :disabled="listening || sending || !aiSettings.settings.enabled"
                        @click="listen"
                    >
                        <AppIcon name="mic" :size="16" />
                        {{ listening ? t('lab.voice.listening') : t('lab.voice.start') }}
                    </button>
                    <span v-if="answerMode === 'voice'" class="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-ink">{{ t('lab.produce.mode.voice') }}</span>
                    <span v-if="sending" class="text-sm text-gray-500" role="status">{{ t('lab.daily.evaluating') }}</span>
                </div>
                <p v-if="!voiceSupported" class="mt-2 text-xs text-gray-500">{{ t('lab.voice.unsupported') }}</p>
                <p v-if="voiceMessage" class="mt-2 text-xs text-gray-500" role="status">{{ voiceMessage }}</p>

                <!-- "I don't know" / "Give me a hint" / "Show an example": always within reach, never a wrong answer. -->
                <div v-if="!alreadyDone" class="mt-4">
                    <p v-if="!aiSettings.settings.enabled" class="text-xs text-gray-400">{{ t('help.aiOff') }}</p>
                    <HelpPanel
                        v-else
                        :task="helpTask!"
                        :settings="{ ...settings(), selfReportedLevel: learnerProfile.profile.selfReportedLevel ?? '' }"
                        :disabled="helpDisabled"
                        @helped="onHelped"
                    />
                </div>
            </section>

            <div v-if="message" class="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm" role="alert">
                <p class="text-amber-800">{{ message }}</p>
                <p class="mt-1 text-xs text-amber-700">{{ t('lab.daily.unavailable') }}</p>
            </div>

            <LabAnswerFeedback
                v-if="answerResult"
                :evaluation="answerResult.evaluation"
                :provider="answerResult.provider"
                :model="answerResult.model"
                :fallback-used="answerResult.fallbackUsed"
                :can-retry="true"
                :report-content-id="`lab-answer:daily/${item?.id ?? 'unknown'}`"
                :original-answer="submittedAnswer"
                :submitted-at="submittedAt || undefined"
                :attempt="labAnswerHistory.getSubmissionsForTask(`daily/${item?.id ?? ''}`).length"
                @retry="retry"
            />

            <!-- improve-prompt items are judged by the Workshop evaluator, shown the same way -->
            <section v-if="promptResult" class="surface p-5" aria-labelledby="daily-prompt-results">
                <h2 id="daily-prompt-results" class="text-lg font-semibold text-gray-900">{{ t('lab.pw.results') }}</h2>
                <p v-if="promptResult.needsHumanCheck" class="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{{ t('lab.pw.needsCheck') }}</p>

                <ul class="mt-3 space-y-2">
                    <li v-for="dimension in promptResult.dimensions" :key="dimension.id" class="rounded-xl border border-gray-200 p-3 text-sm">
                        <div class="flex flex-wrap items-baseline justify-between gap-2">
                            <span class="font-semibold text-gray-900">{{ t(`lab.pw.dim.${dimension.id}`) }}</span>
                            <span class="text-xs text-gray-600">{{ verdictLabel(dimension.verdict) }}</span>
                        </div>
                        <p v-if="dimension.quote" class="mt-1 text-xs text-gray-500 italic" dir="ltr" lang="en">{{ t('lab.pw.quoted') }} “{{ dimension.quote }}”</p>
                        <p v-if="dimension.why" class="mt-1 flex items-start gap-1.5 text-gray-800" dir="ltr" lang="en">
                            <span class="flex-1">{{ dimension.why }}</span>
                            <SpeechButton :text="dimension.why" lang="en-US" />
                        </p>
                        <p v-if="dimension.whyPersian" class="fa-text text-gray-600" lang="fa">{{ dimension.whyPersian }}</p>
                        <p v-if="dimension.verdict === 'cannot-judge'" class="mt-1 text-xs text-gray-500">{{ t('lab.pw.cannotJudgeWhy') }}</p>
                    </li>
                </ul>

                <div v-if="promptResult.nextStep" class="mt-4 rounded-xl bg-accent-soft p-3">
                    <p class="eyebrow text-accent-ink">{{ t('lab.pw.nextStep') }}</p>
                    <p class="mt-0.5 flex items-start gap-1.5 text-sm text-gray-900" dir="ltr" lang="en">
                        <span class="flex-1">{{ promptResult.nextStep }}</span>
                        <SpeechButton :text="promptResult.nextStep" lang="en-US" />
                    </p>
                    <p v-if="promptResult.nextStepPersian" class="fa-text text-sm text-gray-700" lang="fa">{{ promptResult.nextStepPersian }}</p>
                </div>

                <p class="mt-3 text-xs text-gray-400">{{ t('lab.sc.judged') }}</p>
                <button type="button" class="btn-secondary mt-3" @click="retry">{{ t('lab.daily.again') }}</button>
            </section>
        </template>
    </div>
</template>
