<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import StateBlock from '../components/ui/StateBlock.vue'
import SpeechButton from '../components/ui/SpeechButton.vue'
import ReportMistakeButton from '../components/report/ReportMistakeButton.vue'
import { sendPromptEvaluation } from '../services/aiClient'
import { resolveExplanationLanguage } from '../services/conversationService'
import { loadPromptChallenge, loadPromptManifest } from '../services/engineeringLabContent'
import { isLabPreviewEnabled } from '../services/labExpressions'
import { labNumber } from '../services/labLocale'
import { useLocale } from '../services/locale'
import {
    attemptProgress,
    emptyAttempt,
    evidenceForPromptAttempt,
    recordSubmission,
    referenceUnlocked,
    reveal,
} from '../services/promptWorkshop'
import { buildPromptEvaluationRequest, requestPromptEvaluation } from '../services/promptWorkshopService'
import { useAISettingsStore } from '../stores/aiSettings'
import { useEngineeringLabStore } from '../stores/engineeringLab'
import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { usePerformanceStore } from '../stores/performance'

import type { PromptEvaluationResult } from '../services/aiClient'
import type { PromptAttemptState, PromptChallenge, PromptChallengeManifestEntry } from '../types/promptWorkshop'

const route = useRoute()
const { t, isPersian } = useLocale()
const n = (value: number) => labNumber(value, isPersian.value)
const lab = useEngineeringLabStore()
const ledger = useLearningEvidenceStore()
const performance = usePerformanceStore()
const aiSettings = useAISettingsStore()

const challengeId = computed(() => (route.params.challengeId ? String(route.params.challengeId) : ''))

const status = ref<'loading' | 'list' | 'challenge' | 'error' | 'missing'>('loading')
const entries = ref<PromptChallengeManifestEntry[]>([])
const challenge = ref<PromptChallenge | null>(null)
const attempt = ref<PromptAttemptState | null>(null)
const evaluation = ref<PromptEvaluationResult | null>(null)
const sending = ref(false)
const message = ref('')
const provider = ref('')

async function load() {
    status.value = 'loading'
    evaluation.value = null
    message.value = ''

    try {
        const preview = isLabPreviewEnabled()
        const all = (await loadPromptManifest()).filter(entry => !!entry.file && (entry.status === 'live' || preview))

        entries.value = all

        if (!challengeId.value) { status.value = 'list'; return }

        const entry = all.find(item => item.id === challengeId.value)

        if (!entry) { status.value = 'missing'; return }

        challenge.value = await loadPromptChallenge(entry)
        attempt.value = lab.promptAttempt(entry.id) ?? emptyAttempt(entry.id)
        status.value = 'challenge'
    } catch {
        status.value = 'error'
    }
}

void load()
watch(challengeId, load)

const unlocked = computed(() => referenceUnlocked(attempt.value))
const revealed = computed(() => attempt.value?.revealedAt !== null && attempt.value?.revealedAt !== undefined)
const progress = computed(() => (evaluation.value ? attemptProgress(evaluation.value.dimensions, attempt.value?.submissions.length ?? 0) : null))

const draft = computed({
    get: () => attempt.value?.draft ?? '',
    set: (value: string) => {
        if (!attempt.value) return

        attempt.value = { ...attempt.value, draft: value }
        lab.savePromptAttempt(attempt.value)
    },
})

const verdictLabel = (verdict: string) =>
    verdict === 'met' ? t('lab.pw.met') : verdict === 'partly' ? t('lab.pw.partly') : verdict === 'missing' ? t('lab.pw.missing') : t('lab.pw.cannotJudge')

const verdictClass = (verdict: string) =>
    verdict === 'met'
        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
        : verdict === 'partly'
            ? 'bg-amber-50 text-amber-900 border-amber-200'
            : verdict === 'missing'
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : 'bg-gray-50 text-gray-600 border-gray-200'

async function submit() {
    const active = challenge.value

    if (!active || !attempt.value || sending.value || !draft.value.trim() || !aiSettings.settings.enabled) return

    const text = draft.value.trim()

    sending.value = true
    message.value = ''
    evaluation.value = null

    const result = await requestPromptEvaluation(
        sendPromptEvaluation,
        buildPromptEvaluationRequest(active, text, {
            provider: aiSettings.settings.provider,
            model: aiSettings.settings.model,
            allowFallback: aiSettings.settings.allowFallback,
            explanationLanguage: resolveExplanationLanguage(),
        }),
    )

    sending.value = false

    if (result.source !== 'ai') {
        /* Draft stays exactly where it was: a provider failure must not cost the learner their work. */
        message.value = result.message
        return
    }

    /* The submission is only recorded once it was actually reviewed, so the reference prompt
     * never unlocks on the back of a request that failed. */
    const next = recordSubmission(attempt.value, text, Date.now())

    attempt.value = next
    lab.savePromptAttempt(next)
    evaluation.value = result.evaluation
    provider.value = result.model || result.provider

    const { evidence, performance: events } = evidenceForPromptAttempt({
        challengeId: active.id,
        evaluation: result.evaluation,
        afterReveal: revealed.value,
    })

    ledger.recordMany(evidence)
    for (const event of events) performance.record(event)
}

function showReference() {
    if (!attempt.value) return

    attempt.value = reveal(attempt.value, Date.now())
    lab.savePromptAttempt(attempt.value)
}
</script>

<template>
    <div class="mx-auto flex max-w-3xl flex-col gap-5">
        <RouterLink to="/engineering-lab" class="inline-flex min-h-11 items-center text-sm font-medium text-accent-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
            {{ isPersian ? '→' : '←' }} {{ t('lab.back') }}
        </RouterLink>

        <StateBlock v-if="status === 'loading'" kind="loading" :title="t('lab.pw.heading')" />
        <StateBlock v-else-if="status === 'error'" kind="error" :title="t('lab.loadError')" :action-label="t('lab.retry')" @action="load" />
        <StateBlock v-else-if="status === 'missing'" kind="empty" :title="t('lab.empty')" />

        <!-- challenge list -->
        <template v-else-if="status === 'list'">
            <header>
                <h1 class="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{{ t('lab.pw.heading') }}</h1>
                <p class="mt-1 text-sm text-gray-600">{{ t('lab.pw.intro') }}</p>
            </header>

            <StateBlock v-if="!entries.length" kind="empty" :title="t('lab.empty')" />

            <ul v-else class="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
                <li v-for="entry in entries" :key="entry.id">
                    <RouterLink :to="`/prompt-workshop/${entry.id}`" class="flex min-h-16 items-center justify-between gap-4 px-4 py-3 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
                        <span class="min-w-0">
                            <span class="block font-medium text-gray-900">{{ isPersian ? entry.titlePersian : entry.title }}</span>
                            <span class="block text-xs text-gray-500">{{ t(`lab.pw.level.${entry.level}`) }}</span>
                        </span>
                        <span class="text-gray-400" aria-hidden="true">{{ isPersian ? '‹' : '›' }}</span>
                    </RouterLink>
                </li>
            </ul>
        </template>

        <!-- one challenge -->
        <template v-else-if="challenge && attempt">
            <header>
                <p class="eyebrow text-accent-ink">{{ t(`lab.pw.level.${challenge.level}`) }}</p>
                <h1 class="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{{ isPersian ? challenge.titlePersian : challenge.title }}</h1>
            </header>

            <section class="surface p-5" aria-labelledby="pw-brief">
                <h2 id="pw-brief" class="text-sm font-semibold text-gray-700">{{ t('lab.pw.brief') }}</h2>
                <p class="mt-1 flex items-start gap-1.5 text-gray-900" dir="ltr" lang="en">
                    <span class="flex-1">{{ challenge.brief }}</span>
                    <SpeechButton :text="challenge.brief" lang="en-US" />
                </p>
                <p class="fa-text mt-1 text-sm text-gray-600" lang="fa">{{ challenge.briefPersian }}</p>

                <h3 class="mt-4 text-sm font-semibold text-gray-700">{{ t('lab.pw.context') }}</h3>
                <ul class="mt-1 space-y-1">
                    <li v-for="(fact, index) in challenge.context" :key="fact" class="text-sm">
                        <span class="inline-flex items-start gap-1.5" dir="ltr" lang="en">
                            <span>• {{ fact }}</span>
                            <SpeechButton :text="fact" lang="en-US" />
                        </span>
                        <span v-if="challenge.contextPersian[index]" class="fa-text block text-gray-600" lang="fa">{{ challenge.contextPersian[index] }}</span>
                    </li>
                </ul>

                <pre v-if="challenge.snippet" class="mt-3 overflow-x-auto rounded-xl bg-gray-50 p-3 text-xs text-gray-800" dir="ltr"><code>{{ challenge.snippet }}</code></pre>
            </section>

            <p v-if="!aiSettings.settings.enabled" class="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" role="note">{{ t('lab.pw.aiOff') }}</p>

            <!-- the learner writes first -->
            <section aria-labelledby="pw-write">
                <h2 id="pw-write" class="text-sm font-semibold text-gray-700">{{ t('lab.pw.yourPrompt') }}</h2>
                <textarea
                    v-model="draft"
                    rows="10"
                    maxlength="8000"
                    dir="auto"
                    :disabled="sending || !aiSettings.settings.enabled"
                    :placeholder="t('lab.pw.placeholder')"
                    :aria-label="t('lab.pw.yourPrompt')"
                    class="field mt-1 w-full font-mono text-sm"
                />
                <div class="mt-2 flex flex-wrap items-center gap-3">
                    <button type="button" class="btn-primary btn-lg" :disabled="!draft.trim() || sending || !aiSettings.settings.enabled" @click="submit">
                        {{ attempt.submissions.length ? t('lab.pw.resubmit') : t('lab.pw.submit') }}
                    </button>
                    <span v-if="sending" class="text-sm text-gray-500" role="status">{{ t('lab.pw.evaluating') }}</span>
                </div>
                <p class="mt-2 text-xs text-gray-500">{{ t('lab.pw.judgedNote') }}</p>
            </section>

            <div v-if="message" class="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm" role="alert">
                <p class="text-amber-800">{{ message }}</p>
                <p class="mt-1 text-xs text-amber-700">{{ t('lab.pw.unavailable') }}</p>
            </div>

            <!-- per-dimension result -->
            <section v-if="evaluation && progress" class="surface p-5" aria-labelledby="pw-results">
                <div class="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 id="pw-results" class="text-lg font-semibold text-gray-900">{{ t('lab.pw.results') }}</h2>
                    <div class="flex items-center gap-2">
                        <p class="text-xs text-gray-500">{{ t('lab.pw.attempt', { n: n(progress.attempts) }) }}</p>
                        <ReportMistakeButton
                            :content-id="`prompt-workshop:${challengeId}:${attempt?.submissions.length ?? 0}`"
                            content-label="prompt workshop evaluation"
                            content-context="prompt-workshop"
                            compact
                        />
                    </div>
                </div>

                <p v-if="evaluation.needsHumanCheck" class="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{{ t('lab.pw.needsCheck') }}</p>

                <ul class="mt-3 space-y-2">
                    <li v-for="dimension in evaluation.dimensions" :key="dimension.id" class="rounded-xl border p-3" :class="verdictClass(dimension.verdict)">
                        <div class="flex flex-wrap items-baseline justify-between gap-2">
                            <span class="font-semibold">{{ t(`lab.pw.dim.${dimension.id}`) }}</span>
                            <span class="text-xs font-medium">{{ verdictLabel(dimension.verdict) }}</span>
                        </div>
                        <p v-if="dimension.quote" class="mt-1 text-xs italic" dir="ltr" lang="en">{{ t('lab.pw.quoted') }} “{{ dimension.quote }}”</p>
                        <p v-if="dimension.why" class="mt-1 flex items-start gap-1.5 text-sm" dir="ltr" lang="en">
                            <span class="flex-1">{{ dimension.why }}</span>
                            <SpeechButton :text="dimension.why" lang="en-US" />
                        </p>
                        <p v-if="dimension.whyPersian" class="fa-text mt-0.5 text-sm" lang="fa">{{ dimension.whyPersian }}</p>
                        <p v-if="dimension.verdict === 'cannot-judge'" class="mt-1 text-xs">{{ t('lab.pw.cannotJudgeWhy') }}</p>
                    </li>
                </ul>

                <div v-if="evaluation.nextStep" class="mt-4 rounded-xl bg-accent-soft p-3">
                    <p class="eyebrow text-accent-ink">{{ t('lab.pw.nextStep') }}</p>
                    <p class="mt-0.5 flex items-start gap-1.5 text-sm text-gray-900" dir="ltr" lang="en">
                        <span class="flex-1">{{ evaluation.nextStep }}</span>
                        <SpeechButton :text="evaluation.nextStep" lang="en-US" />
                    </p>
                    <p v-if="evaluation.nextStepPersian" class="fa-text text-sm text-gray-700" lang="fa">{{ evaluation.nextStepPersian }}</p>
                </div>

                <div v-if="evaluation.improved" class="mt-4">
                    <h3 class="text-sm font-semibold text-gray-700">{{ t('lab.pw.improved') }}</h3>
                    <p class="text-xs text-gray-500">{{ t('lab.pw.improvedNote') }}</p>
                    <pre class="mt-1 overflow-x-auto rounded-xl bg-gray-50 p-3 text-xs whitespace-pre-wrap text-gray-800" dir="ltr"><code>{{ evaluation.improved }}</code></pre>
                </div>

                <p v-if="provider" class="mt-3 text-xs text-gray-400">{{ t('lab.sc.judged') }}</p>
            </section>

            <!-- locked until they have written -->
            <section v-if="!unlocked" class="rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-5 text-center">
                <p class="font-medium text-gray-700">{{ t('lab.pw.locked') }}</p>
                <p class="mt-1 text-sm text-gray-500">{{ t('lab.pw.lockedWhy') }}</p>
            </section>

            <section v-else-if="!revealed" class="rounded-2xl border border-gray-200 bg-white p-5 text-center">
                <button type="button" class="btn-secondary" @click="showReference">{{ t('lab.pw.reveal') }}</button>
                <p class="mt-2 text-xs text-gray-500">{{ t('lab.pw.revealWarn') }}</p>
            </section>

            <template v-else>
                <section class="surface p-5" aria-labelledby="pw-reference">
                    <h2 id="pw-reference" class="text-lg font-semibold text-gray-900">{{ t('lab.pw.reference') }}</h2>
                    <p class="text-xs text-gray-500">{{ t('lab.pw.referenceNote') }}</p>
                    <pre class="mt-2 overflow-x-auto rounded-xl bg-gray-50 p-3 text-xs whitespace-pre-wrap text-gray-800" dir="ltr"><code>{{ challenge.reference.prompt }}</code></pre>

                    <h3 class="mt-4 text-sm font-semibold text-gray-700">{{ t('lab.pw.why') }}</h3>
                    <ul class="mt-1 space-y-2">
                        <li v-for="(note, index) in challenge.reference.notes" :key="note" class="text-sm">
                            <span class="inline-flex items-start gap-1.5" dir="ltr" lang="en">
                                <span>• {{ note }}</span>
                                <SpeechButton :text="note" lang="en-US" />
                            </span>
                            <span v-if="challenge.reference.notesPersian[index]" class="fa-text block text-gray-600" lang="fa">{{ challenge.reference.notesPersian[index] }}</span>
                        </li>
                    </ul>
                </section>

                <section v-if="challenge.ladder?.length" class="surface p-5" aria-labelledby="pw-ladder">
                    <h2 id="pw-ladder" class="text-lg font-semibold text-gray-900">{{ t('lab.pw.ladder') }}</h2>
                    <p class="text-sm text-gray-600">{{ t('lab.pw.ladderIntro') }}</p>
                    <ol class="mt-3 space-y-3">
                        <li v-for="(rung, index) in challenge.ladder" :key="rung.tier" class="rounded-xl border border-gray-200 p-3">
                            <p class="eyebrow text-accent-ink">{{ n(index + 1) }}. {{ t(`lab.pw.tier.${rung.tier}`) }}</p>
                            <pre class="mt-1 overflow-x-auto text-xs whitespace-pre-wrap text-gray-800" dir="ltr"><code>{{ rung.prompt }}</code></pre>
                            <p class="mt-2 flex items-start gap-1.5 text-sm text-gray-700">
                                <span><span class="font-semibold">{{ t('lab.pw.gap') }}:</span> <span dir="ltr" lang="en">{{ rung.gap }}</span></span>
                                <SpeechButton :text="rung.gap" lang="en-US" />
                            </p>
                            <p class="fa-text text-sm text-gray-600" lang="fa">{{ rung.gapPersian }}</p>
                        </li>
                    </ol>
                </section>

                <p class="text-center text-xs text-gray-500">{{ t('lab.pw.revealed') }}</p>
            </template>

            <details v-if="attempt.submissions.length > 1" class="surface p-4">
                <summary class="cursor-pointer text-sm font-semibold text-gray-700 select-none">{{ t('lab.pw.history') }}</summary>
                <ol class="mt-2 space-y-2">
                    <li v-for="(submission, index) in attempt.submissions.slice(0, -1)" :key="submission.at">
                        <p class="text-xs text-gray-500">{{ t('lab.pw.attempt', { n: n(index + 1) }) }}</p>
                        <pre class="overflow-x-auto rounded-xl bg-gray-50 p-2 text-xs whitespace-pre-wrap text-gray-700" dir="ltr"><code>{{ submission.text }}</code></pre>
                    </li>
                </ol>
            </details>
        </template>
    </div>
</template>
