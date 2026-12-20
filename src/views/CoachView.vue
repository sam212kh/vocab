<script setup lang="ts">
import { computed, ref } from 'vue'

import AppIcon from '../components/ui/AppIcon.vue'
import PageHeader from '../components/ui/PageHeader.vue'
import SpeechButton from '../components/ui/SpeechButton.vue'
import { requestCoachAnswer } from '../services/conversationService'
import { AIClientError } from '../services/aiClient'
import { isSpeechRecognitionSupported, recognizeSpeech } from '../services/speechRecognition'
import { useAISettingsStore } from '../stores/aiSettings'
import { useCoachHistoryStore } from '../stores/coachHistory'
import { useLocale } from '../services/locale'
import ReportMistakeButton from '../components/report/ReportMistakeButton.vue'

import type { CoachHistoryMessage } from '../services/aiClient'

/** Prior turns sent as context: must not exceed the gateway's history cap. */
const HISTORY_MESSAGES = 12

const aiSettings = useAISettingsStore()
const coachHistory = useCoachHistoryStore()
const { t, isPersian } = useLocale()

const voiceSupported = isSpeechRecognitionSupported()

const draft = ref('')
const inputMethod = ref<'text' | 'voice'>('text')
const voiceConfidence = ref<number | null>(null)
const listening = ref(false)
const voiceMessage = ref('')
const error = ref('')
const waiting = ref(false)
const showHistory = ref(false)

const suggestions = [
    'What should I practice today?',
    'Why do I keep making this mistake?',
    'How can I say this more naturally?',
    'Help me improve my speaking.',
]

const activeMessages = computed(() => coachHistory.activeConversation?.messages ?? [])

function describeError(value: unknown): string {
    if (value instanceof AIClientError) {
        if (value.code === 'gateway-unreachable') return t('coach.error.unreachable')
        if (value.code === 'timeout') return t('coach.error.timeout')
        if (value.code === 'rate-limited') return t('coach.error.rateLimited')
    }

    return t('coach.error.generic')
}

function conversationTitle(messages: { role: string; text: string }[]): string {
    const first = messages.find(message => message.role === 'learner')

    return first ? first.text.slice(0, 60) : t('coach.newConversation')
}

function onDraftInput(text: string) {
    /* Editing a transcript by hand makes it typed text again: voice evidence must stay honest. */
    if (inputMethod.value === 'voice' && text !== draft.value) {
        inputMethod.value = 'text'
        voiceConfidence.value = null
    }

    draft.value = text
}

async function listen() {
    if (listening.value || !voiceSupported) return

    listening.value = true
    voiceMessage.value = ''

    try {
        const result = await recognizeSpeech()

        if (result?.transcript?.trim()) {
            draft.value = result.transcript.trim()
            inputMethod.value = 'voice'
            voiceConfidence.value = result.confidence
        } else {
            voiceMessage.value = t('coach.couldNotHear')
        }
    } catch {
        voiceMessage.value = t('coach.couldNotHear')
    } finally {
        listening.value = false
    }
}

function newConversation() {
    coachHistory.startConversation()
    draft.value = ''
    error.value = ''
    showHistory.value = false
}

function openConversation(conversationId: string) {
    coachHistory.resumeConversation(conversationId)
    draft.value = ''
    error.value = ''
    showHistory.value = false
}

async function ask(value = draft.value) {
    const text = value.trim()
    if (!text || waiting.value || !aiSettings.settings.enabled) return

    const conversation = coachHistory.activeConversation ?? coachHistory.startConversation()

    /* Context for the gateway: turns before this one, oldest-first. */
    const history: CoachHistoryMessage[] = conversation.messages
        .slice(-HISTORY_MESSAGES)
        .map(message => ({ role: message.role, text: message.text }))

    coachHistory.appendMessage(conversation.id, {
        role: 'learner',
        text,
        inputMethod: inputMethod.value,
        voiceConfidence: inputMethod.value === 'voice' ? voiceConfidence.value : null,
    })

    draft.value = ''
    inputMethod.value = 'text'
    voiceConfidence.value = null
    error.value = ''
    waiting.value = true

    try {
        const reply = await requestCoachAnswer(text, history)
        coachHistory.appendMessage(conversation.id, { role: 'coach', text: reply, inputMethod: null, voiceConfidence: null })
    } catch (err) {
        error.value = describeError(err)
    } finally {
        waiting.value = false
    }
}
</script>

<template>
    <div class="mx-auto max-w-3xl space-y-6">
        <PageHeader
            :eyebrow="t('coach.eyebrow')"
            :title="t('coach.title')"
            serif
            :description="isPersian ? undefined : 'Ask for a practical explanation or next step. The coach uses your saved goals, review state, recurring mistakes and communication evidence; it does not invent a level or diagnose you from one answer.'"
            description-persian="دربارهٔ یادگیری‌ات سؤال بپرس. مربی از هدف‌ها، مرورها، اشتباه‌های تکرارشونده و شواهد ارتباطی ذخیره‌شده استفاده می‌کند و از یک پاسخ، سطح یا ضعف ساختگی نتیجه نمی‌گیرد."
        />

        <section class="surface p-5 sm:p-6" aria-labelledby="coach-question-title">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <h2 id="coach-question-title" class="label">{{ t('coach.askHeading') }}</h2>
                <div class="flex items-center gap-3">
                    <button type="button" class="text-sm font-semibold text-accent-ink hover:underline" @click="showHistory = !showHistory">
                        {{ showHistory ? t('coach.hidePast') : t('coach.showPast') }}
                    </button>
                    <RouterLink to="/progress" class="text-sm font-semibold text-accent-ink hover:underline">{{ t('coach.viewEvidence') }}</RouterLink>
                </div>
            </div>

            <div v-if="showHistory" class="mt-4 rounded-xl border border-gray-200">
                <p v-if="!coachHistory.pastConversations.length" class="p-4 text-sm text-gray-500">{{ t('coach.noSaved') }}</p>
                <ul v-else class="divide-y divide-gray-100">
                    <li v-for="conversation in coachHistory.pastConversations" :key="conversation.id">
                        <button
                            type="button"
                            class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-accent-soft"
                            @click="openConversation(conversation.id)"
                        >
                            <span class="min-w-0 flex-1 truncate text-sm text-gray-800" dir="auto">{{ conversationTitle(conversation.messages) }}</span>
                            <span class="shrink-0 text-xs text-gray-400">{{ new Date(conversation.startedAt).toLocaleDateString() }}</span>
                        </button>
                    </li>
                </ul>
            </div>

            <div v-if="activeMessages.length" class="mt-4 flex items-center justify-between gap-3">
                <p class="text-xs text-gray-400">{{ t('coach.continuing') }}</p>
                <button type="button" class="text-sm font-semibold text-accent-ink hover:underline" @click="newConversation">{{ t('coach.newConversation') }}</button>
            </div>

            <!-- transcript -->
            <section v-if="activeMessages.length" class="mt-4 space-y-3" aria-label="Conversation" aria-live="polite">
                <div v-for="message in activeMessages" :key="message.id" class="flex" :class="message.role === 'learner' ? 'justify-end' : 'justify-start'">
                    <div class="max-w-[85%] rounded-2xl px-4 py-3 text-sm" :class="message.role === 'learner' ? 'bg-accent text-white' : 'border border-gray-200 bg-white text-gray-900'">
                        <div class="flex items-start gap-2">
                            <p class="flex-1 whitespace-pre-wrap" dir="auto">{{ message.text }}</p>
                            <SpeechButton :text="message.text" :label="message.text" />
                        </div>
                        <span v-if="message.inputMethod === 'voice'" class="mt-1 inline-flex items-center gap-1 text-xs" :class="message.role === 'learner' ? 'text-white/70' : 'text-gray-400'">
                            <AppIcon name="mic" :size="12" /> {{ t('coach.voiceTag') }}
                        </span>
                        <ReportMistakeButton
                            v-if="message.role === 'coach' && coachHistory.activeConversation"
                            class="mt-1"
                            :content-id="`coach:${coachHistory.activeConversation.id}:${message.id}`"
                            :content-label="message.text"
                            content-context="ai-coach"
                            compact
                        />
                    </div>
                </div>
                <p v-if="waiting" class="text-center text-sm text-gray-500" role="status">{{ t('coach.thinking') }}</p>
            </section>

            <p v-if="error" class="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{{ error }}</p>

            <div class="mt-5 flex flex-wrap gap-2">
                <button
                    v-for="suggestion in suggestions"
                    :key="suggestion"
                    type="button"
                    class="rounded-full border border-gray-200 px-3 py-2 text-left text-sm text-gray-600 transition hover:border-accent hover:bg-accent-soft"
                    :disabled="waiting"
                    @click="ask(suggestion)"
                >
                    {{ suggestion }}
                </button>
            </div>

            <form class="mt-5 space-y-3" @submit.prevent="ask()">
                <label for="coach-question" class="sr-only">{{ t('coach.questionLabel') }}</label>
                <textarea
                    id="coach-question"
                    :value="draft"
                    rows="4"
                    maxlength="1000"
                    class="field w-full resize-y"
                    :placeholder="t('coach.placeholder')"
                    :disabled="waiting"
                    @input="onDraftInput(($event.target as HTMLTextAreaElement).value)"
                />
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <p class="text-xs text-gray-400">{{ aiSettings.settings.enabled ? t('coach.evidenceOnly') : t('coach.enableAI') }}</p>
                    <div class="flex flex-wrap items-center gap-3">
                        <button
                            v-if="voiceSupported"
                            type="button"
                            class="btn-secondary inline-flex items-center gap-2"
                            :disabled="listening || waiting"
                            @click="listen"
                        >
                            <AppIcon name="mic" :size="16" />
                            {{ listening ? t('journey.listening') : t('journey.speak') }}
                        </button>
                        <button type="submit" class="btn-primary" :disabled="waiting || !draft.trim() || !aiSettings.settings.enabled">
                            {{ waiting ? t('coach.thinking') : t('coach.ask') }}
                        </button>
                    </div>
                </div>
                <p v-if="!voiceSupported" class="text-xs text-gray-400">{{ t('journey.speechUnsupported') }}</p>
                <p v-if="voiceMessage" class="text-xs text-gray-500" role="status">{{ voiceMessage }}</p>
            </form>
        </section>
    </div>
</template>
