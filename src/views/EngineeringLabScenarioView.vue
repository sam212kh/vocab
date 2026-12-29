<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import AppIcon from '../components/ui/AppIcon.vue'
import HelpPanel from '../components/help/HelpPanel.vue'
import { assistanceFor, buildHelpRequest, requestHelp } from '../services/guidedHelp'
import { clearActiveGlossary, setActiveGlossary } from '../services/activeGlossary'
import SpeechButton from '../components/ui/SpeechButton.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import { requestModelAnswer, sendLabScenarioTurn } from '../services/aiClient'
import { resolveExplanationLanguage } from '../services/conversationService'
import { loadScenario, loadScenarioManifest } from '../services/engineeringLabContent'
import { buildScenarioTurnRequest, requestScenarioTurn } from '../services/labScenarioService'
import {
    appendAiTurn,
    appendLearnerTurn,
    currentStep,
    evidenceForScenarioStep,
    recordModelAnswer,
    revealHint,
    noAnswerEvidenceForScenarioStep,
    scenarioProgress,
    startScenario,
    stepAssistance,
    turnsLeftInStep,
} from '../services/labSimulation'
import { isLabPreviewEnabled } from '../services/labExpressions'
import { labNumber } from '../services/labLocale'
import { useLocale } from '../services/locale'
import { isSpeechRecognitionSupported, recognizeSpeech } from '../services/speechRecognition'
import { useAISettingsStore } from '../stores/aiSettings'
import { useEngineeringLabStore } from '../stores/engineeringLab'
import { useLearnerProfileStore } from '../stores/learnerProfile'
import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { usePerformanceStore } from '../stores/performance'

import type { LabScenario, LabScenarioState, LabScenarioStep } from '../types/engineeringLab'
import type { HelpKind, HelpTask, HelpContext } from '../services/guidedHelp'
import type { ModelAnswerHelp } from '../services/aiClient'

const route = useRoute()
const { t, isPersian } = useLocale()
const n = (value: number) => labNumber(value, isPersian.value)
const lab = useEngineeringLabStore()
const ledger = useLearningEvidenceStore()
const performance = usePerformanceStore()
const aiSettings = useAISettingsStore()
const learnerProfile = useLearnerProfileStore()

const scenarioId = computed(() => String(route.params.scenarioId))

const status = ref<'loading' | 'ready' | 'error' | 'missing'>('loading')
const scenario = ref<LabScenario | null>(null)
const state = ref<LabScenarioState | null>(null)
const draft = ref('')
const sending = ref(false)
const message = ref('')
const notice = ref('')
const technicalPushback = ref<{ claim: string; why: string; whyPersian: string }[]>([])
const inputMethod = ref<'text' | 'voice'>('text')
const voiceConfidence = ref<number | null>(null)
const listening = ref(false)
const transcriptEnd = ref<HTMLElement | null>(null)

const voiceSupported = isSpeechRecognitionSupported()

async function load() {
    status.value = 'loading'

    try {
        const entry = (await loadScenarioManifest()).find(item => item.id === scenarioId.value && (item.status === 'live' || isLabPreviewEnabled()))

        if (!entry) { status.value = 'missing'; return }

        scenario.value = await loadScenario(entry)
        state.value = lab.scenarioState(scenarioId.value) ?? startScenario(scenario.value)

        /* Restore the complete answer for the step the learner just finished, so a refresh
         * or a later visit still shows it instead of only the ephemeral guidance ref. */
        const lastEndedStep = scenario.value.steps[state.value.stepIndex - 1]
        const savedAnswer = lastEndedStep && state.value.stepModelAnswers?.[lastEndedStep.id]
        if (savedAnswer) guidance.value = { kind: 'example', help: savedAnswer }

        setActiveGlossary(
            (scenario.value.concepts ?? [])
                .filter(concept => concept.termPersian)
                .map(concept => ({ word: concept.term, meaning: concept.termPersian as string })),
        )
        status.value = 'ready'
        void scrollToEnd()
    } catch {
        status.value = 'error'
    }
}

onMounted(load)
watch(scenarioId, load)
onUnmounted(clearActiveGlossary)

async function scrollToEnd() {
    await nextTick()
    transcriptEnd.value?.scrollIntoView({ block: 'end', behavior: 'smooth' })
}

const step = computed(() => (scenario.value && state.value ? currentStep(scenario.value, state.value) : null))
const progress = computed(() => (scenario.value && state.value ? scenarioProgress(scenario.value, state.value) : { done: 0, total: 0, met: 0 }))
const turnsLeft = computed(() => (scenario.value && state.value ? turnsLeftInStep(scenario.value, state.value) : 0))
const hintShown = computed(() => !!step.value && !!state.value?.hintedSteps.includes(step.value.id))
const finished = computed(() => state.value?.status === 'completed')

function showHint() {
    if (!state.value || !step.value) return

    state.value = revealHint(state.value, step.value.id, 'hint')
    lab.saveScenario(state.value)
}

/* ---------- guided help: "I don't know" / hint / example ---------- */

/** The help card shown above the composer. The conversation is NOT ended by asking for help. */
const guidance = ref<{ kind: HelpKind; help: ModelAnswerHelp } | null>(null)

function taskForStep(sc: LabScenario, st: LabScenarioStep): HelpTask {
    return {
        promptEnglish: st.objective,
        promptPersian: st.objectivePersian,
        situation: [
            `Role-play. You are: ${sc.learnerRole}. The other person is: ${sc.role}. Situation: ${sc.situation}.`,
            st.audience ? `You are speaking to: ${st.audience}.` : '',
            st.snippet ? `You are reacting to this code/log:\n${st.snippet}` : '',
        ].filter(Boolean).join('\n'),
    }
}

const helpTask = computed<HelpTask | null>(() => (step.value && scenario.value ? taskForStep(scenario.value, step.value) : null))

const helpContext = computed<HelpContext | null>(() => {
    if (!scenario.value || !state.value) return null

    const turns = state.value.turns.slice(-6).map(turn => ({ role: turn.role === 'learner' ? 'learner' as const : 'partner' as const, text: turn.text }))

    return turns.length ? { kind: 'scenario', turns } : null
})

const helpSettings = computed(() => ({
    provider: aiSettings.settings.provider,
    model: aiSettings.settings.model,
    allowFallback: aiSettings.settings.allowFallback,
    explanationLanguage: resolveExplanationLanguage(),
    selfReportedLevel: learnerProfile.profile.selfReportedLevel ?? '',
}))

/**
 * Any help marks the step as assisted (the existing rule for a hinted step, unchanged), and
 * records WHICH kind. "I don't know" and "show an example" also put the opening in the box so
 * the learner says the line themselves and the role-play carries on.
 */
function onHelped(kind: HelpKind, help: ModelAnswerHelp) {
    if (!state.value || !step.value) return

    guidance.value = { kind, help }
    state.value = assistanceFor(kind) === 'model'
        ? recordModelAnswer(state.value, step.value.id, help)
        : revealHint(state.value, step.value.id, 'hint')
    lab.saveScenario(state.value)

    if (kind === 'hint') return

    if (!draft.value.trim()) {
        draft.value = help.opening || help.modelAnswer
        inputMethod.value = 'text'
    }
}

/** "I don't know" is a real signal: a no-answer for this step, re-taught later — not a wrong turn. */
function onGaveUp() {
    if (!state.value || !step.value || !scenario.value) return

    ledger.recordMany(noAnswerEvidenceForScenarioStep({ scenario: scenario.value, step: step.value }))
}

async function listen() {
    if (listening.value || !voiceSupported) return

    listening.value = true
    message.value = ''

    try {
        const result = await recognizeSpeech()

        if (result?.transcript?.trim()) {
            draft.value = result.transcript.trim()
            inputMethod.value = 'voice'
            voiceConfidence.value = result.confidence
        } else {
            message.value = t('lab.voice.failed')
        }
    } catch {
        message.value = t('lab.voice.failed')
    } finally {
        listening.value = false
    }
}

function onDraftInput(text: string) {
    /* Hand-editing a transcript makes it typed text again: voice evidence stays honest. */
    if (inputMethod.value === 'voice' && text !== draft.value) {
        inputMethod.value = 'text'
        voiceConfidence.value = null
    }

    draft.value = text
}

async function send() {
    const activeScenario = scenario.value
    const activeStep = step.value

    if (!activeScenario || !activeStep || !state.value || sending.value || !draft.value.trim() || !aiSettings.settings.enabled) return

    const sent = draft.value.trim()
    const mode = inputMethod.value
    const confidence = voiceConfidence.value

    const withLearner = appendLearnerTurn(activeScenario, state.value, { text: sent, inputMethod: mode, voiceConfidence: confidence })

    state.value = withLearner
    lab.saveScenario(withLearner)
    draft.value = ''
    sending.value = true
    message.value = ''
    notice.value = ''
    technicalPushback.value = []
    void scrollToEnd()

    const request = buildScenarioTurnRequest(activeScenario, activeStep, withLearner, {
        provider: aiSettings.settings.provider,
        model: aiSettings.settings.model,
        allowFallback: aiSettings.settings.allowFallback,
        explanationLanguage: resolveExplanationLanguage(),
        selfReportedLevel: learnerProfile.profile.selfReportedLevel ?? '',
    })

    const result = await requestScenarioTurn(sendLabScenarioTurn, request)

    sending.value = false

    if (result.source !== 'ai') {
        /* Nothing advances and nothing is recorded; the learner's words go back in the box. */
        message.value = result.message
        draft.value = sent
        inputMethod.value = mode
        voiceConfidence.value = confidence
        state.value = { ...withLearner, turns: withLearner.turns.slice(0, -1) }
        lab.saveScenario(state.value)
        return
    }

    const outcome = appendAiTurn(activeScenario, withLearner, { reply: result.turn.reply, stepStatus: result.turn.stepStatus })

    state.value = outcome.state
    lab.saveScenario(outcome.state)
    technicalPushback.value = result.turn.technical.wrong

    if (result.turn.stepStatus === 'needs-prompt' && !outcome.stepEnded) notice.value = t('lab.sc.nudge')

    if (outcome.stepEnded) {
        notice.value = outcome.stepIncomplete ? t('lab.sc.movedOn') : t('lab.sc.objectiveMet')

        const helpResult = await requestHelp(
            requestModelAnswer,
            buildHelpRequest(taskForStep(activeScenario, activeStep), helpSettings.value, helpContext.value),
        )

        if (helpResult.source === 'help') {
            guidance.value = { kind: 'example', help: helpResult.help }
            state.value = recordModelAnswer(state.value, activeStep.id, helpResult.help)
            lab.saveScenario(state.value)
        }

        const learnerTurns = withLearner.turns.filter(turn => turn.role === 'learner' && turn.stepId === activeStep.id)

        const { evidence, performance: events } = evidenceForScenarioStep({
            scenario: activeScenario,
            step: activeStep,
            met: !outcome.stepIncomplete,
            assisted: withLearner.hintedSteps.includes(activeStep.id),
            assistance: stepAssistance(withLearner, activeStep.id),
            learnerTurns,
            technical: result.turn.technical.verdict,
        })

        ledger.recordMany(evidence)
        for (const event of events) performance.record(event)
    }

    void scrollToEnd()
}

function restart() {
    if (!scenario.value) return

    lab.resetScenario(scenarioId.value)
    state.value = startScenario(scenario.value)
    draft.value = ''
    notice.value = ''
    message.value = ''
    technicalPushback.value = []
    guidance.value = null
    void scrollToEnd()
}
</script>

<template>
    <div class="mx-auto flex max-w-3xl flex-col gap-4">
        <RouterLink to="/engineering-lab" class="inline-flex min-h-11 items-center text-sm font-medium text-accent-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
            {{ isPersian ? '→' : '←' }} {{ t('lab.back') }}
        </RouterLink>

        <StateBlock v-if="status === 'loading'" kind="loading" :title="t('lab.sc.heading')" />
        <StateBlock v-else-if="status === 'error'" kind="error" :title="t('lab.loadError')" :action-label="t('lab.retry')" @action="load" />
        <StateBlock v-else-if="status === 'missing'" kind="empty" :title="t('lab.empty')" />

        <template v-else-if="scenario && state">
            <header>
                <div class="flex items-start gap-2">
                    <h1 class="flex-1 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{{ isPersian ? scenario.titlePersian : scenario.title }}</h1>
                    <SpeechButton :text="scenario.title" :label="scenario.title" />
                </div>
                <p class="mt-1 flex items-center gap-1 text-sm text-gray-600"><span class="font-semibold">{{ t('lab.sc.yourRole') }}:</span> <span dir="ltr" lang="en">{{ scenario.learnerRole }}</span><SpeechButton :text="scenario.learnerRole" :label="scenario.learnerRole" /></p>
            </header>

            <details class="surface p-4">
                <summary class="cursor-pointer text-sm font-semibold text-gray-700 select-none">{{ t('lab.sc.situation') }}</summary>
                <div class="mt-2 flex items-start gap-2">
                    <p class="flex-1 text-sm text-gray-800" dir="ltr" lang="en">{{ scenario.situation }}</p>
                    <SpeechButton :text="scenario.situation" :label="scenario.situation" />
                </div>
                <p class="fa-text mt-2 text-sm text-gray-600" lang="fa">{{ scenario.situationPersian }}</p>
                <p class="mt-3 flex items-start gap-1 text-xs text-gray-500"><span class="font-semibold">{{ t('lab.sc.criteria') }}:</span> <span class="flex-1" dir="ltr" lang="en">{{ scenario.completionCriteria }}</span><SpeechButton :text="scenario.completionCriteria" :label="scenario.completionCriteria" /></p>
            </details>

            <p v-if="!aiSettings.settings.enabled" class="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" role="note">{{ t('lab.sc.aiOff') }}</p>

            <!-- current goal, pinned above the conversation -->
            <section v-if="step" class="rounded-2xl border border-accent/30 bg-accent-soft p-4" aria-labelledby="lab-sc-objective">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <p id="lab-sc-objective" class="eyebrow text-accent-ink">{{ t('lab.sc.objective') }} · {{ t('lab.sc.step', { n: n(progress.done + 1), total: n(progress.total) }) }}</p>
                    <p class="text-xs text-accent-ink">{{ turnsLeft === 1 ? t('lab.sc.lastTurn') : t('lab.sc.turnsLeft', { n: n(turnsLeft) }) }}</p>
                </div>
                <div class="mt-1 flex items-start gap-2">
                    <p class="flex-1 text-gray-900" dir="ltr" lang="en">{{ step.objective }}</p>
                    <SpeechButton :text="step.objective" :label="step.objective" />
                </div>
                <p class="fa-text mt-1 text-sm text-gray-700" lang="fa">{{ step.objectivePersian }}</p>
                <p v-if="step.audience" class="mt-2 flex items-start gap-1 text-xs text-gray-600"><span class="font-semibold">{{ t('lab.sc.audience') }}:</span> <span class="flex-1" dir="ltr" lang="en">{{ step.audience }}</span><SpeechButton :text="step.audience" :label="step.audience" /></p>
            </section>

            <pre v-if="step?.snippet" class="surface overflow-x-auto p-4 text-xs leading-relaxed text-gray-800" dir="ltr" :aria-label="t('lab.sc.snippet')"><code>{{ step.snippet }}</code></pre>

            <!-- conversation -->
            <section class="space-y-3" :aria-label="t('lab.sc.heading')" aria-live="polite">
                <div v-for="(turn, index) in state.turns" :key="index" class="flex" :class="turn.role === 'learner' ? 'justify-end' : 'justify-start'">
                    <div class="max-w-[85%] rounded-2xl px-4 py-3 text-sm" :class="turn.role === 'learner' ? 'bg-accent text-white' : 'border border-gray-200 bg-white text-gray-900'">
                        <p class="mb-1 text-xs font-semibold" :class="turn.role === 'learner' ? 'text-white/70' : 'text-gray-400'">
                            {{ turn.role === 'learner' ? t('lab.sc.youLabel') : scenario.learnerRole && '' }}{{ turn.role === 'ai' ? t(`lab.sc.role.${scenario.role}`) : '' }}
                        </p>
                        <div class="flex items-start gap-2">
                            <p class="flex-1 whitespace-pre-wrap" dir="ltr" lang="en">{{ turn.text }}</p>
                            <SpeechButton :text="turn.text" :label="turn.text" />
                        </div>
                    </div>
                </div>
                <div ref="transcriptEnd" />
            </section>

            <p v-if="sending" class="text-center text-sm text-gray-500" role="status">{{ t('lab.sc.thinking') }}</p>
            <p v-if="notice" class="rounded-xl bg-gray-100 px-4 py-2 text-sm text-gray-700" role="status">{{ notice }}</p>

            <section v-if="technicalPushback.length" class="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm">
                <p class="font-semibold text-amber-900">{{ t('lab.sc.technicalNote') }}</p>
                <div v-for="item in technicalPushback" :key="item.claim" class="mt-2">
                    <p class="flex items-start gap-1 text-amber-900"><span class="flex-1" dir="ltr" lang="en">“{{ item.claim }}” — {{ item.why }}</span><SpeechButton :text="`${item.claim}. ${item.why}`" :label="item.claim" /></p>
                    <p v-if="item.whyPersian" class="fa-text mt-0.5 text-amber-800" lang="fa">{{ item.whyPersian }}</p>
                </div>
                <p class="mt-2 text-xs text-amber-700">{{ t('lab.sc.judged') }}</p>
            </section>

            <div v-if="message" class="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm" role="alert">
                <p class="text-amber-800">{{ message }}</p>
                <p class="mt-1 text-xs text-amber-700">{{ t('lab.sc.unavailable') }}</p>
                <button type="button" class="btn-primary btn-lg mt-2 w-full" @click="send">{{ t('lab.sc.retry') }}</button>
            </div>

            <!-- finished -->
            <section v-if="finished" class="surface p-5" role="status">
                <h2 class="text-lg font-semibold text-gray-900">{{ t('lab.sc.done') }}</h2>
                <p class="mt-1 text-sm text-gray-600">{{ t('lab.sc.doneSummary', { met: n(progress.met), total: n(progress.total) }) }}</p>
                <div class="mt-4 flex flex-wrap gap-2">
                    <button type="button" class="btn-secondary" @click="restart">{{ t('lab.sc.restart') }}</button>
                    <RouterLink to="/engineering-lab" class="btn-secondary">{{ t('lab.back') }}</RouterLink>
                </div>
            </section>

            <template v-else>
                <!-- help tools: scroll with the conversation so the composer below stays a fixed, short height on small screens -->
                <div v-if="aiSettings.settings.enabled" data-testid="scenario-help">
                    <HelpPanel
                        v-if="helpTask"
                        compact
                        :task="helpTask"
                        :settings="helpSettings"
                        :context="helpContext"
                        :disabled="sending"
                        @helped="onHelped"
                        @gave-up="onGaveUp"
                    />
                </div>

                <!-- What to say next. A hint is a nudge; "I don't know" shows the full line, then the learner says it. -->
                <div v-if="guidance" class="rounded-xl border border-accent/30 bg-accent-soft/40 p-3" role="region" :aria-label="t('help.modelTitle')" data-testid="scenario-help-card">
                    <template v-if="guidance.kind === 'hint'">
                        <p class="eyebrow text-accent-ink">{{ t('help.hintTitle') }}</p>
                        <p v-if="guidance.help.hint" class="mt-1 text-sm text-gray-900" dir="ltr" lang="en">{{ guidance.help.hint }}</p>
                        <p v-if="guidance.help.hintPersian" class="fa-text text-xs text-gray-600" dir="rtl" lang="fa">{{ guidance.help.hintPersian }}</p>
                        <p v-if="guidance.help.opening" class="mt-1 text-sm font-semibold text-gray-900" dir="ltr" lang="en">{{ t('help.openingTitle') }}: {{ guidance.help.opening }}…</p>
                    </template>
                    <template v-else>
                        <p class="eyebrow text-accent-ink">{{ t('help.modelTitle') }}</p>
                        <p class="mt-1 flex items-start gap-2">
                            <span class="min-w-0 flex-1 text-sm font-semibold text-gray-900" dir="ltr" lang="en">{{ guidance.help.modelAnswer }}</span>
                            <SpeechButton :text="guidance.help.modelAnswer" :label="guidance.help.modelAnswer" />
                        </p>
                        <p class="fa-text text-xs text-gray-700" dir="rtl" lang="fa">{{ guidance.help.modelAnswerPersian }}</p>
                        <p class="mt-1 text-xs text-gray-600">{{ t('help.tryNote') }}</p>
                    </template>
                </div>

                <p v-if="hintShown && step?.hint" class="text-sm text-amber-800">
                    <span class="inline-flex items-start gap-1"><span dir="ltr" lang="en">{{ step.hint }}</span><SpeechButton :text="step.hint" :label="step.hint" /></span>
                    <span class="fa-text block text-xs" lang="fa">{{ step.hintPersian }}</span>
                    <span class="block text-xs text-gray-500">{{ t('lab.sc.hintNote') }}</span>
                </p>

                <!-- composer: kept to just voice + input + send, so it never grows to cover the conversation on small screens -->
                <section class="sticky bottom-0 -mx-4 border-t border-gray-200 bg-surface px-4 pb-[env(safe-area-inset-bottom)] pt-3 sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0">
                    <div class="flex flex-wrap items-center gap-2">
                        <button v-if="voiceSupported" type="button" class="btn-secondary inline-flex items-center gap-2" :disabled="listening || sending" @click="listen">
                            <AppIcon name="mic" :size="16" />
                            {{ listening ? t('lab.voice.listening') : t('lab.voice.start') }}
                        </button>
                    </div>

                    <div class="mt-2 flex items-end gap-2">
                        <textarea
                            :value="draft"
                            rows="2"
                            maxlength="2000"
                            dir="auto"
                            :disabled="sending || !aiSettings.settings.enabled"
                            :placeholder="t('lab.sc.placeholder')"
                            :aria-label="step?.objective"
                            class="field min-h-12 flex-1"
                            @input="onDraftInput(($event.target as HTMLTextAreaElement).value)"
                            @keydown.enter.exact.prevent="send"
                        />
                        <button type="button" class="btn-primary btn-lg" :disabled="!draft.trim() || sending || !aiSettings.settings.enabled" @click="send">{{ t('lab.sc.send') }}</button>
                    </div>
                </section>
            </template>
        </template>
    </div>
</template>
