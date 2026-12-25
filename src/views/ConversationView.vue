<script setup lang="ts">
import AppIcon from '../components/ui/AppIcon.vue'
import SpeechButton from '../components/ui/SpeechButton.vue'
import { computed, nextTick, onMounted, ref } from 'vue'

import { loadScenarios } from '../services/conversationContent'
import {
    requestSessionSummary,
    requestTutorTurn,
    resolveExplanationLanguage,
} from '../services/conversationService'
import { evidenceForTurn } from '../services/conversationEvidence'
import { AIClientError } from '../services/aiClient'

import { useConversationsStore } from '../stores/conversations'
import { useLearnerProfileStore } from '../stores/learnerProfile'
import { useAISettingsStore } from '../stores/aiSettings'
import { useSessionSettingsStore } from '../stores/sessionSettings'
import { useMistakesStore } from '../stores/mistakes'
import { usePerformanceStore } from '../stores/performance'
import { useSavedExpressionsStore } from '../stores/savedExpressions'
import { useToastStore } from '../stores/toast'

import { useSpeakingPractice } from '../composables/useSpeakingPractice'
import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { useLocale } from '../services/locale'

import MessageBubble from '../components/conversation/MessageBubble.vue'
import HelpPanel from '../components/help/HelpPanel.vue'
import { assistanceFor } from '../services/guidedHelp'

import { CEFR_LEVELS } from '../types/cefr'
import { NO_ANSWER } from '../types/evidence'
import type { CefrLevel } from '../types/cefr'
import type {
    ConversationMode,
    ConversationSession,
    FeedbackMode,
    RoleplayScenario,
} from '../types/conversation'
import type { HelpContext, HelpKind, HelpTask } from '../services/guidedHelp'
import type { ModelAnswerHelp } from '../services/aiClient'

const conversationsStore = useConversationsStore()
const learnerProfileStore = useLearnerProfileStore()
const aiSettingsStore = useAISettingsStore()
const sessionSettingsStore = useSessionSettingsStore()
const mistakesStore = useMistakesStore()
const performanceStore = usePerformanceStore()
const savedExpressionsStore = useSavedExpressionsStore()
const toastStore = useToastStore()
const { t } = useLocale()

const {
    isSupported: voiceSupported,
    isListening,
    transcript,
    confidence,
    error: voiceError,
    startListening,
    reset: resetVoice,
} = useSpeakingPractice()

/* ---------- state ---------- */

const phase = ref<'setup' | 'chat' | 'summary'>('setup')
const scenarios = ref<RoleplayScenario[]>([])
const scenarioError = ref('')

const setupMode = ref<ConversationMode>('free')
const setupScenarioId = ref<string | null>(null)
const setupDifficulty = ref<CefrLevel>(learnerProfileStore.profile.selfReportedLevel ?? 'B1')
const setupFeedbackMode = ref<FeedbackMode>('gentle')

const session = ref<ConversationSession | null>(null)
const draft = ref('')
const draftFromVoice = ref(false)
const draftVoiceConfidence = ref<number | null>(null)
const waitingForTutor = ref(false)
const turnError = ref('')
const summarizing = ref(false)
const summaryError = ref('')

const messagesContainer = ref<HTMLElement | null>(null)

/* ---------- derived ---------- */

const MODES: { id: ConversationMode; label: string; hint: string }[] = [
    { id: 'free', label: 'Free Conversation', hint: 'Natural chat on topics you enjoy' },
    { id: 'daily-life', label: 'Daily Life', hint: 'Routines, plans, everyday topics' },
    { id: 'professional', label: 'Professional', hint: 'Work and career English' },
    { id: 'interview', label: 'Job Interview', hint: 'Realistic interview questions' },
    { id: 'workplace', label: 'Workplace', hint: 'Meetings, updates, colleagues' },
    { id: 'technical', label: 'Technical', hint: 'Software and engineering talk' },
    { id: 'travel', label: 'Travel', hint: 'Everyday situations abroad' },
    { id: 'roleplay', label: 'Roleplay', hint: 'Structured real-world scenarios' },
]

const FEEDBACK_MODES: { id: FeedbackMode; label: string; hint: string }[] = [
    { id: 'natural', label: 'Natural', hint: 'No corrections — just talk' },
    { id: 'gentle', label: 'Gentle', hint: 'Occasional important corrections' },
    { id: 'teacher', label: 'Teacher', hint: 'Detailed feedback on each message' },
]

const activeScenario = computed(() =>
    session.value?.scenarioId
        ? scenarios.value.find(item => item.id === session.value!.scenarioId) ?? null
        : null
)

const speakingEnabled = computed(() => sessionSettingsStore.settings.speakingEnabled)

const cloudSelected = computed(() => aiSettingsStore.settings.provider === 'cloud')

/* ---------- setup ---------- */

function scrollToBottom() {
    void nextTick(() => {
        messagesContainer.value?.scrollTo({ top: messagesContainer.value.scrollHeight })
    })
}

async function startConversation() {
    if (!aiSettingsStore.settings.enabled) {
        toastStore.push('AI is disabled in AI Settings — conversation needs it.', 'error')
        return
    }

    const scenario = setupMode.value === 'roleplay'
        ? scenarios.value.find(item => item.id === setupScenarioId.value) ?? null
        : null

    if (setupMode.value === 'roleplay' && !scenario) {
        toastStore.push('Pick a scenario first.', 'info')
        return
    }

    const created = conversationsStore.startSession({
        mode: setupMode.value,
        scenarioId: scenario?.id ?? null,
        difficulty: setupDifficulty.value,
        feedbackMode: setupFeedbackMode.value,
    })

    session.value = created
    phase.value = 'chat'
    turnError.value = ''

    /* Roleplay opens with the scenario's deterministic opening line;
     * other modes open with a generated tutor greeting. */
    if (scenario) {
        conversationsStore.appendMessage(created.id, {
            role: 'tutor',
            text: scenario.opening,
            inputMethod: null,
            voiceConfidence: null,
            corrections: [],
            translation: null,
        })
        scrollToBottom()
    } else {
        await requestOpening(created)
    }
}

async function requestOpening(createdSession: ConversationSession) {
    waitingForTutor.value = true

    try {
        /* Seed with a synthetic learner "hello" that is not persisted. */
        const seeded: ConversationSession = {
            ...createdSession,
            messages: [{
                id: 'seed',
                role: 'learner',
                text: 'Hi! Please start our conversation with a short, friendly opening and one question.',
                inputMethod: null,
                voiceConfidence: null,
                corrections: [],
                translation: null,
                timestamp: Date.now(),
            }],
            feedbackMode: 'natural',
        }

        const turn = await requestTutorTurn(seeded, null)

        conversationsStore.appendMessage(createdSession.id, {
            role: 'tutor',
            text: turn.reply,
            inputMethod: null,
            voiceConfidence: null,
            corrections: [],
            translation: null,
        })
    } catch (err) {
        turnError.value = describeError(err)
    } finally {
        waitingForTutor.value = false
        scrollToBottom()
    }
}

function resumeSession(existing: ConversationSession) {
    session.value = existing
    phase.value = 'chat'
    scrollToBottom()
}

/* ---------- guided help: "I don't know" / hint / example ---------- */

const ledger = useLearningEvidenceStore()
/** The model answer currently shown above the composer. Cleared once the learner sends a message. */
const guidance = ref<ModelAnswerHelp | null>(null)
const guidanceKind = ref<HelpKind | null>(null)
/** True once help was shown for the message being composed — that message is assisted practice. */
const turnAssisted = ref(false)

/** What the learner needs to say next, with the last few turns so the answer fits the conversation. */
const helpTask = computed<HelpTask | null>(() => {
    const active = session.value

    if (!active) return null

    const scenario = activeScenario.value
    const lastTutor = [...active.messages].reverse().find(message => message.role === 'tutor')

    return {
        promptEnglish: lastTutor?.text ?? 'Start the conversation.',
        promptPersian: '',
        situation: scenario
            ? `Role-play. You are: ${scenario.learnerRole}. The other person is: ${scenario.aiRole}. Situation: ${scenario.context}. Your goal: ${scenario.objective}. The other person just said: "${lastTutor?.text ?? scenario.opening}"`
            : `You are having a ${active.mode} conversation. The other person just said: "${lastTutor?.text ?? ''}"`,
        targetExpressions: scenario?.vocabulary ?? [],
    }
})

const helpContext = computed<HelpContext | null>(() => {
    const active = session.value

    if (!active) return null

    const turns = active.messages.slice(-6).map(message => ({ role: message.role === 'learner' ? 'learner' as const : 'partner' as const, text: message.text }))

    return turns.length ? { kind: activeScenario.value ? 'scenario' : 'conversation', turns } : null
})

const helpSettings = computed(() => ({
    provider: aiSettingsStore.settings.provider,
    model: aiSettingsStore.settings.model,
    allowFallback: aiSettingsStore.settings.allowFallback,
    explanationLanguage: resolveExplanationLanguage(),
    selfReportedLevel: learnerProfileStore.profile.selfReportedLevel ?? '',
}))

/**
 * Help is shown ABOVE the composer and the conversation is NOT ended: the learner reads the
 * model, then types or says their own reply and sends it like any other turn.
 */
function onHelped(kind: HelpKind, help: ModelAnswerHelp) {
    guidance.value = help
    guidanceKind.value = kind
    turnAssisted.value = true

    /* Seed the box with the opening so the learner starts speaking instead of facing a blank
     * page — then finishes the sentence in their own words. A hint-only reply is left to them. */
    if (kind === 'hint') return

    const opener = help.opening || help.modelAnswer

    if (!draft.value.trim()) draft.value = opener
    draftFromVoice.value = false
    scrollToBottom()
}

/** An "I don't know" is a real signal: record a no-answer for the scenario, so it is re-taught, not treated as a wrong reply. */
function onGaveUp() {
    const active = session.value

    if (!active) return

    ledger.record({
        key: `exercise:conversation:${active.scenarioId ?? active.mode}`,
        kind: 'exercise',
        mode: 'production',
        ok: false,
        independent: true,
        verified: true,
        q: NO_ANSWER,
        ctx: active.scenarioId ?? active.mode,
        skill: 'writing',
    })
}

/* ---------- chat ---------- */

function describeError(err: unknown): string {
    if (err instanceof AIClientError) {
        const messages: Record<string, string> = {
            'gateway-unreachable': 'The AI service is not running. Your conversation is saved — start it and retry.',
            unreachable: 'The AI provider is not reachable. Your conversation is saved.',
            timeout: 'The AI provider timed out. Your conversation is saved — retry.',
            'rate-limited': 'Rate limit reached — wait a minute and retry.',
            'invalid-model-output': 'The model returned an unusable response — retry or switch model in AI Settings.',
        }

        return messages[err.code] ?? `${err.message} Your conversation is saved.`
    }

    return 'Unexpected error. Your conversation is saved.'
}

async function sendDraft() {
    const active = session.value

    if (!active || waitingForTutor.value) return

    const text = draft.value.trim()

    if (!text) return

    /* A reply written after help is practice, never independent production. Recorded on the
     * scenario with the kind of help, so the recovery queue can reduce help step by step. */
    if (turnAssisted.value && guidanceKind.value) {
        ledger.record({
            key: `exercise:conversation:${active.scenarioId ?? active.mode}`,
            kind: 'exercise',
            mode: 'production',
            ok: true,
            independent: false,
            verified: false,
            assistance: assistanceFor(guidanceKind.value),
            ctx: active.scenarioId ?? active.mode,
            skill: 'writing',
        })
    }

    guidance.value = null
    guidanceKind.value = null
    turnAssisted.value = false

    const inputMethod = draftFromVoice.value ? 'voice' as const : 'text' as const
    const voiceConfidence = draftFromVoice.value ? draftVoiceConfidence.value : null

    const learnerMessage = conversationsStore.appendMessage(active.id, {
        role: 'learner',
        text,
        inputMethod,
        voiceConfidence,
        corrections: [],
        translation: null,
    })

    draft.value = ''
    draftFromVoice.value = false
    draftVoiceConfidence.value = null
    turnError.value = ''
    waitingForTutor.value = true
    scrollToBottom()

    try {
        const turn = await requestTutorTurn(active, activeScenario.value)

        if (learnerMessage && turn.corrections.length) {
            conversationsStore.setCorrections(active.id, learnerMessage.id, turn.corrections)

            /* Mistake tracking — per-message dedup key, same store as writing. */
            mistakesStore.recordFromEvaluation(
                `${active.id}:${learnerMessage.id}`,
                turn.corrections.map(correction => ({
                    original: correction.original,
                    corrected: correction.corrected,
                    category: correction.category,
                    kind: correction.kind,
                    explanation: correction.explanation,
                    explanationPersian: correction.explanationPersian,
                    example: correction.example,
                }))
            )
        }

        /*
         * Performance evidence rules live in conversationEvidence.ts:
         * speaking events only for voice input, correctness events only
         * when a feedback mode produced evidence.
         */
        if (learnerMessage) {
            for (const event of evidenceForTurn({
                mode: active.mode,
                scenarioId: active.scenarioId,
                feedbackMode: active.feedbackMode,
                inputMethod,
                voiceConfidence,
                corrections: turn.corrections,
            })) {
                performanceStore.record(event)
            }
        }

        conversationsStore.appendMessage(active.id, {
            role: 'tutor',
            text: turn.reply,
            inputMethod: null,
            voiceConfidence: null,
            corrections: [],
            translation: null,
        })

        if (turn.fallbackUsed) {
            toastStore.push(`This reply came from the fallback provider (${turn.provider}).`, 'info')
        }
    } catch (err) {
        turnError.value = describeError(err)
    } finally {
        waitingForTutor.value = false
        scrollToBottom()
    }
}

async function recordVoice() {
    if (!voiceSupported || isListening.value) return

    resetVoice()
    await startListening()

    if (transcript.value) {
        /* Transcript is editable before sending — recognition is not perfect. */
        draft.value = transcript.value
        draftFromVoice.value = true
        draftVoiceConfidence.value = confidence.value || null
    }
}

function changeFeedbackMode(mode: FeedbackMode) {
    if (!session.value) return

    conversationsStore.changeFeedbackMode(session.value.id, mode)
    session.value.feedbackMode = mode
}

/* ---------- end + summary ---------- */

async function endConversation() {
    const active = session.value

    if (!active) return

    const hasLearnerMessages = active.messages.some(message => message.role === 'learner')

    if (!hasLearnerMessages) {
        conversationsStore.endSession(active.id)
        backToSetup()
        return
    }

    summarizing.value = true
    summaryError.value = ''
    phase.value = 'summary'

    try {
        const summary = await requestSessionSummary(active, activeScenario.value)

        conversationsStore.endSession(active.id, summary)

        /* Summary corrections feed mistake tracking too (deduped per session). */
        mistakesStore.recordFromEvaluation(
            `${active.id}:summary`,
            summary.corrections.map(correction => ({
                original: correction.original,
                corrected: correction.corrected,
                category: correction.category,
                kind: correction.kind,
                explanation: correction.explanation,
                explanationPersian: correction.explanationPersian,
                example: '',
            }))
        )
    } catch (err) {
        /* Summary failure must never lose the conversation. */
        conversationsStore.endSession(active.id)
        summaryError.value = describeError(err)
    } finally {
        summarizing.value = false
    }
}

function saveExpressionFromSummary(expression: string, meaning: string, meaningPersian: string) {
    savedExpressionsStore.saveExpression(expression, meaning, meaningPersian, session.value?.id ?? null)
}

function deleteSession(sessionId: string) {
    conversationsStore.deleteSession(sessionId)
    savedExpressionsStore.detachSession(sessionId)
    toastStore.push('Conversation deleted.', 'info')
}

function backToSetup() {
    session.value = null
    phase.value = 'setup'
    draft.value = ''
    turnError.value = ''
    summaryError.value = ''
}

const sessionDurationMinutes = computed(() => {
    const active = session.value

    if (!active) return 0

    const end = active.endedAt ?? Date.now()

    return Math.max(1, Math.round((end - active.startedAt) / 60000))
})

onMounted(async () => {
    try {
        scenarios.value = await loadScenarios()
    } catch (err) {
        scenarioError.value = err instanceof Error ? err.message : 'Failed to load scenarios'
    }

    /* Resume a dangling active session if one exists. */
    if (conversationsStore.activeSession) {
        session.value = conversationsStore.activeSession
        phase.value = 'chat'
        scrollToBottom()
    }
})
</script>

<template>
    <!-- dvh: tracks the Android Chrome visual viewport so the input row is
         not pushed under the keyboard the way 100vh is. -->
    <div class="mx-auto flex h-[calc(100dvh-8.5rem)] max-w-3xl flex-col md:h-[calc(100dvh-6rem)]">
        <!-- ============ SETUP ============ -->
        <div v-if="phase === 'setup'" class="overflow-y-auto">
            <div class="mb-6">
                <h1>Conversation</h1>
                <p class="mt-2 text-gray-500">
                    Practice real English with an AI tutor — text, or voice when Speaking is on.
                </p>
            </div>

            <p v-if="cloudSelected" class="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
                Cloud provider selected: your conversation messages will be sent to the configured cloud API.
                Switch to Local (Ollama) in AI Settings to keep everything on your machine.
            </p>

            <p v-if="scenarioError" class="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {{ scenarioError }}
            </p>

            <!-- Mode -->
            <h2 class="mb-2 text-sm font-semibold uppercase tracking-wider text-gray-400">Mode</h2>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button
                    v-for="mode in MODES"
                    :key="mode.id"
                    type="button"
                    class="rounded-xl border p-3 text-left transition"
                    :class="setupMode === mode.id ? 'border-accent bg-accent text-white' : 'border-gray-200 bg-white hover:bg-gray-50'"
                    @click="setupMode = mode.id"
                >
                    <p class="text-sm font-semibold">{{ mode.label }}</p>
                    <p class="mt-0.5 text-xs" :class="setupMode === mode.id ? 'text-gray-300' : 'text-gray-400'">{{ mode.hint }}</p>
                </button>
            </div>

            <!-- Scenario picker -->
            <template v-if="setupMode === 'roleplay'">
                <h2 class="mb-2 mt-5 text-sm font-semibold uppercase tracking-wider text-gray-400">Scenario</h2>
                <div class="grid gap-2 sm:grid-cols-2">
                    <button
                        v-for="scenario in scenarios"
                        :key="scenario.id"
                        type="button"
                        class="rounded-xl border p-3 text-left transition"
                        :class="setupScenarioId === scenario.id ? 'border-accent bg-accent text-white' : 'border-gray-200 bg-white hover:bg-gray-50'"
                        @click="setupScenarioId = scenario.id"
                    >
                        <div class="flex items-start justify-between gap-2">
                            <p class="text-sm font-semibold">{{ scenario.title }}</p>
                            <span class="shrink-0 rounded-full px-1.5 py-0.5 text-xs" :class="setupScenarioId === scenario.id ? 'bg-white/20' : 'bg-gray-100 text-gray-500'">
                                {{ scenario.cefrLevel }}
                            </span>
                        </div>
                        <p class="mt-1 text-xs" :class="setupScenarioId === scenario.id ? 'text-gray-300' : 'text-gray-400'">
                            You: {{ scenario.learnerRole }}
                        </p>
                    </button>
                </div>
            </template>

            <!-- Difficulty + feedback -->
            <div class="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                    <h2 class="mb-2 text-sm font-semibold uppercase tracking-wider text-gray-400">Difficulty</h2>
                    <div class="flex flex-wrap gap-1.5">
                        <button
                            v-for="level in CEFR_LEVELS"
                            :key="level"
                            type="button"
                            class="rounded-full border px-3 py-1.5 text-sm transition"
                            :class="setupDifficulty === level ? 'border-accent bg-accent text-white' : 'border-gray-200 text-gray-600 hover:bg-gray-100'"
                            @click="setupDifficulty = level"
                        >
                            {{ level }}
                        </button>
                    </div>
                </div>

                <div>
                    <h2 class="mb-2 text-sm font-semibold uppercase tracking-wider text-gray-400">Feedback</h2>
                    <div class="flex flex-wrap gap-1.5">
                        <button
                            v-for="mode in FEEDBACK_MODES"
                            :key="mode.id"
                            type="button"
                            class="rounded-full border px-3 py-1.5 text-sm transition"
                            :class="setupFeedbackMode === mode.id ? 'border-accent bg-accent text-white' : 'border-gray-200 text-gray-600 hover:bg-gray-100'"
                            :title="mode.hint"
                            @click="setupFeedbackMode = mode.id"
                        >
                            {{ mode.label }}
                        </button>
                    </div>
                </div>
            </div>

            <button
                type="button"
                class="btn-primary btn-lg mt-6 w-full"
                @click="startConversation"
            >
                Start conversation
            </button>

            <!-- History -->
            <div v-if="conversationsStore.endedSessions.length" class="mt-8 pb-8">
                <h2 class="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-400">
                    Previous conversations
                </h2>
                <div class="space-y-2">
                    <div
                        v-for="item in conversationsStore.endedSessions"
                        :key="item.id"
                        class="flex items-center justify-between rounded-xl border border-gray-200 bg-white p-3 text-sm shadow-sm"
                    >
                        <div class="min-w-0">
                            <p class="font-medium text-gray-900">
                                {{ MODES.find(m => m.id === item.mode)?.label ?? item.mode }}
                                <span v-if="item.scenarioId" class="text-gray-400">
                                    · {{ scenarios.find(s => s.id === item.scenarioId)?.title ?? item.scenarioId }}
                                </span>
                            </p>
                            <p class="text-xs text-gray-400">
                                {{ new Date(item.startedAt).toLocaleString() }}
                                · {{ item.messages.filter(m => m.role === 'learner').length }} messages
                                <span v-if="item.summary"> · summarized</span>
                            </p>
                        </div>
                        <div class="flex shrink-0 gap-2">
                            <button type="button" class="rounded-lg px-2 py-1 text-gray-500 hover:bg-gray-100" @click="resumeSession(item)">
                                View
                            </button>
                            <button type="button" class="rounded-lg px-2 py-1 text-red-400 hover:bg-red-50" @click="deleteSession(item.id)">
                                Delete
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- ============ CHAT ============ -->
        <template v-else-if="phase === 'chat' && session">
            <!-- Header -->
            <div class="flex items-center justify-between border-b pb-3">
                <div class="min-w-0">
                    <p class="truncate font-semibold text-gray-900">
                        {{ activeScenario?.title ?? MODES.find(m => m.id === session!.mode)?.label }}
                    </p>
                    <p class="text-xs text-gray-400">{{ session.difficulty }} · {{ sessionDurationMinutes }} min</p>
                </div>

                <div class="flex items-center gap-2">
                    <select
                        :value="session.feedbackMode"
                        class="field text-xs"
                        :disabled="session.endedAt !== null"
                        @change="changeFeedbackMode(($event.target as HTMLSelectElement).value as FeedbackMode)"
                    >
                        <option value="natural">Natural</option>
                        <option value="gentle">Gentle</option>
                        <option value="teacher">Teacher</option>
                    </select>

                    <button
                        v-if="session.endedAt === null"
                        type="button"
                        class="rounded-lg border px-3 py-1 text-xs text-gray-600 hover:bg-gray-100"
                        @click="endConversation"
                    >
                        End
                    </button>
                    <button
                        v-else
                        type="button"
                        class="rounded-lg border px-3 py-1 text-xs text-gray-600 hover:bg-gray-100"
                        @click="backToSetup"
                    >
                        ← Back
                    </button>
                </div>
            </div>

            <!-- Messages -->
            <div ref="messagesContainer" class="min-h-0 flex-1 space-y-3 overflow-y-auto py-4">
                <MessageBubble
                    v-for="message in session.messages"
                    :key="message.id"
                    :message="message"
                    :session-id="session.id"
                />

                <div v-if="waitingForTutor" class="flex justify-start">
                    <div class="rounded-2xl rounded-bl-sm border border-gray-200 bg-white px-4 py-3 shadow-sm">
                        <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900 align-middle motion-reduce:animate-none" />
                        <span class="ml-2 text-sm text-gray-400">thinking…</span>
                    </div>
                </div>

                <div v-if="turnError" class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
                    {{ turnError }}
                </div>
            </div>

            <!-- Guided help: what to say next. Shown in the flow; the conversation continues below. -->
            <div v-if="guidance && guidanceKind" class="mx-auto w-full max-w-2xl rounded-2xl border border-accent/30 bg-accent-soft/40 p-4" role="region" :aria-label="t('help.modelTitle')" data-testid="conversation-help-card">
                <template v-if="guidanceKind === 'hint'">
                    <p class="eyebrow text-accent-ink">{{ t('help.hintTitle') }}</p>
                    <p v-if="guidance.hint" class="mt-1 flex items-start gap-1.5 text-gray-900" dir="ltr" lang="en">
                        <span class="flex-1">{{ guidance.hint }}</span>
                        <SpeechButton :text="guidance.hint" lang="en-US" />
                    </p>
                    <p v-if="guidance.hintPersian" class="fa-text mt-1 text-sm text-gray-600" dir="rtl" lang="fa">{{ guidance.hintPersian }}</p>
                    <p v-if="guidance.opening" class="mt-2 flex items-start gap-1.5">
                        <span class="font-semibold text-gray-900" dir="ltr" lang="en">{{ t('help.openingTitle') }}: {{ guidance.opening }}…</span>
                        <SpeechButton :text="guidance.opening" lang="en-US" />
                    </p>
                </template>
                <template v-else>
                    <p class="eyebrow text-accent-ink">{{ t('help.modelTitle') }}</p>
                    <p class="mt-1 flex items-start gap-1.5 font-display text-lg font-semibold text-gray-900" dir="ltr" lang="en">
                        <span class="flex-1">{{ guidance.modelAnswer }}</span>
                        <SpeechButton :text="guidance.modelAnswer" lang="en-US" />
                    </p>
                    <p class="fa-text mt-1 text-gray-700" dir="rtl" lang="fa">{{ guidance.modelAnswerPersian }}</p>
                    <p class="mt-2 text-xs text-gray-600">{{ t('help.tryNote') }}</p>
                </template>
            </div>

            <!-- Input -->
            <div v-if="session.endedAt === null" class="border-t pt-3">
                <!-- "I don't know" / "Give me a hint" / "Show an example": always within reach. -->
                <div v-if="aiSettingsStore.settings.enabled" class="mb-2" data-testid="conversation-help">
                    <HelpPanel
                        v-if="helpTask"
                        :task="helpTask"
                        :settings="helpSettings"
                        :context="helpContext"
                        :disabled="waitingForTutor"
                        compact
                        @helped="onHelped"
                        @gave-up="onGaveUp"
                    />
                </div>

                <p v-if="draftFromVoice" class="mb-1 text-xs text-gray-400">
                    Transcribed — edit before sending if the recognition made mistakes.
                </p>
                <p v-if="voiceError" class="mb-1 text-xs text-red-600">{{ voiceError }}</p>

                <div class="flex items-end gap-2">
                    <button
                        v-if="speakingEnabled && voiceSupported"
                        type="button"
                        class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30"
                        :class="isListening ? 'animate-pulse bg-red-100 text-red-600 motion-reduce:animate-none' : 'bg-accent-soft text-accent-ink hover:bg-gray-100'"
                        :title="isListening ? 'Listening…' : 'Speak your message'"
                        :disabled="waitingForTutor"
                        @click="recordVoice"
                    ><AppIcon name="mic" :size="20" /><span class="sr-only">Speak your message</span></button>

                    <textarea
                        v-model="draft"
                        rows="1"
                        dir="auto"
                        placeholder="Write in English…"
                        class="field max-h-32 flex-1 resize-y"
                        :disabled="waitingForTutor"
                        @keydown.enter.exact.prevent="sendDraft"
                        @input="draftFromVoice = false"
                    />

                    <button
                        type="button"
                        class="btn-primary btn-lg shrink-0"
                        :disabled="!draft.trim() || waitingForTutor"
                        @click="sendDraft"
                    >
                        Send
                    </button>
                </div>

                <p v-if="!speakingEnabled" class="mt-1 text-xs text-gray-400">
                    Voice input is off (Speaking disabled in Review Due Words settings). Text chat works normally.
                </p>
            </div>
        </template>

        <!-- ============ SUMMARY ============ -->
        <div v-else-if="phase === 'summary'" class="overflow-y-auto pb-8">
            <div v-if="summarizing" class="py-16 text-center">
                <div class="inline-block h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900 motion-reduce:animate-none" />
                <p class="mt-4 text-gray-500">Writing your session summary…</p>
            </div>

            <template v-else>
                <div class="mb-6 text-center">
                    <span class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent-ink"><AppIcon name="chat" :size="26" /></span>
                    <h1 class="mt-3">Conversation complete</h1>
                    <p class="mt-1 text-sm text-gray-400">
                        {{ sessionDurationMinutes }} min ·
                        {{ session?.messages.filter(m => m.role === 'learner').length ?? 0 }} messages from you
                    </p>
                </div>

                <p v-if="summaryError" class="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
                    {{ summaryError }} The conversation itself was saved.
                </p>

                <template v-if="session?.summary">
                    <div class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                        <p class="text-gray-800">{{ session.summary.overall }}</p>
                        <p class="mt-2 text-xs text-gray-300">AI teaching feedback — not a certified assessment</p>
                    </div>

                    <div class="mt-4 grid gap-4 sm:grid-cols-2">
                        <div v-if="session.summary.strengths.length" class="rounded-2xl border border-green-100 bg-green-50/50 p-4">
                            <h3 class="text-sm font-semibold text-green-800">Strengths</h3>
                            <ul class="mt-2 list-inside list-disc space-y-1 text-sm text-gray-700">
                                <li v-for="item in session.summary.strengths" :key="item">{{ item }}</li>
                            </ul>
                        </div>

                        <div v-if="session.summary.improvements.length" class="rounded-2xl border border-amber-100 bg-amber-50/50 p-4">
                            <h3 class="text-sm font-semibold text-amber-800">Work on next</h3>
                            <ul class="mt-2 list-inside list-disc space-y-1 text-sm text-gray-700">
                                <li v-for="item in session.summary.improvements" :key="item">{{ item }}</li>
                            </ul>
                        </div>
                    </div>

                    <div v-if="session.summary.corrections.length" class="mt-4 space-y-2">
                        <h3 class="text-sm font-semibold uppercase tracking-wider text-gray-400">Key corrections</h3>
                        <div
                            v-for="(correction, index) in session.summary.corrections"
                            :key="index"
                            class="rounded-xl border border-gray-200 bg-white p-3 text-sm shadow-sm"
                        >
                            <p class="text-gray-500 line-through decoration-red-300">{{ correction.original }}</p>
                            <p class="font-medium text-gray-900">{{ correction.corrected }}</p>
                            <p v-if="correction.correctedPersian" class="rounded bg-gray-50 p-1.5 text-gray-700" dir="rtl">
                                {{ correction.correctedPersian }}
                            </p>
                            <p class="mt-1 text-gray-600">{{ correction.explanation }}</p>
                            <p v-if="correction.explanationPersian" class="mt-1 rounded bg-gray-50 p-1.5 text-gray-600" dir="rtl">
                                {{ correction.explanationPersian }}
                            </p>
                        </div>
                    </div>

                    <div v-if="session.summary.usefulExpressions.length" class="mt-4">
                        <h3 class="mb-2 text-sm font-semibold uppercase tracking-wider text-gray-400">Useful expressions</h3>
                        <div class="space-y-2">
                            <div
                                v-for="item in session.summary.usefulExpressions"
                                :key="item.expression"
                                class="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3 text-sm shadow-sm"
                            >
                                <div class="min-w-0">
                                    <p class="font-medium text-gray-900">{{ item.expression }}</p>
                                    <p class="text-gray-500">{{ item.meaning }}</p>
                                    <p v-if="item.meaningPersian" class="text-gray-500" dir="rtl">{{ item.meaningPersian }}</p>
                                </div>
                                <button
                                    type="button"
                                    class="shrink-0 rounded-lg border px-2 py-1 text-xs text-gray-600 hover:bg-gray-100"
                                    @click="saveExpressionFromSummary(item.expression, item.meaning, item.meaningPersian)"
                                >
                                    ☆ Save
                                </button>
                            </div>
                        </div>
                    </div>

                    <p v-if="session.summary.suggestedNextActivity" class="mt-4 rounded-xl bg-gray-50 p-3 text-sm text-gray-600">
                        <span class="font-medium">Next:</span> {{ session.summary.suggestedNextActivity }}
                    </p>
                </template>

                <button
                    type="button"
                    class="btn-primary btn-lg mt-6 w-full"
                    @click="backToSetup"
                >
                    Done
                </button>
            </template>
        </div>
    </div>
</template>
