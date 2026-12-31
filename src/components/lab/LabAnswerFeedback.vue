<script setup lang="ts">
import { computed, ref } from 'vue'

import AppIcon from '../ui/AppIcon.vue'
import SpeechButton from '../ui/SpeechButton.vue'
import ReportMistakeButton from '../report/ReportMistakeButton.vue'
import CorrectionDiff from '../shared/CorrectionDiff.vue'
import { diffCorrection } from '../../services/answerDiff'
import { labNumber } from '../../services/labLocale'
import { useLocale } from '../../services/locale'

import type { LabAnswerEvaluation, LabStatus } from '../../services/aiClient'

/**
 * Answer review in five clearly separated sections, so submitted content and AI-generated
 * content are never mixed into one block:
 *
 *   A. پاسخ شما — the learner's exact original answer, never modified.
 *   B. پاسخ کامل و صحیح — one complete, technically correct answer, AI-generated.
 *   C. بررسی و اصلاح پاسخ — verdict + corrections: what to change and why, per item.
 *   D. توضیح فنی و آموزشی — Persian technical explanation of the correct answer.
 *   E. واژگان و اصطلاحات — technical terms with Persian meanings.
 *
 * Technical accuracy, English quality and communication are still read on their own —
 * a strong axis never hides a weak one — and the technical verdict is always labelled as
 * a model judgement that can be wrong. Sections the evaluation does not carry (older
 * records, a gateway without them) are simply not shown rather than filled with guesses.
 * English text stays plain selectable text so the universal click-to-lookup works on it.
 */
const props = defineProps<{
    evaluation: LabAnswerEvaluation
    provider: string
    model: string
    fallbackUsed: boolean
    canRetry: boolean
    /** Unique id for this submission, so a mistake report can reference exactly this feedback. */
    reportContentId: string
    /** Section A — the learner's exact submitted text. Omitted by pre-redesign callers. */
    originalAnswer?: string
    /** Epoch milliseconds of the submission, shown with the original answer. */
    submittedAt?: number
    /** 1-based attempt number on this task, snapshotted with the submission. */
    attempt?: number
}>()

defineEmits<{ retry: [] }>()

const { t, isPersian } = useLocale()

const verdict = computed(() => props.evaluation.technical.verdict)

const verdictTone = computed(() => ({
    correct: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    partly: 'bg-amber-50 text-amber-900 border-amber-200',
    incorrect: 'bg-rose-50 text-rose-900 border-rose-200',
    'cannot-judge': 'bg-gray-50 text-gray-700 border-gray-200',
}[verdict.value]))

/** One actionable line next to the verdict, so the learner doesn't have to open the
 * full breakdown just to find out what to fix first. */
const takeaway = computed(() => {
    if (verdict.value === 'correct' || verdict.value === 'cannot-judge') return ''
    return props.evaluation.technical.wrong[0]?.why ?? props.evaluation.technical.missing[0] ?? ''
})

const statusTone = (status: LabStatus | 'not-applicable') => ({
    ok: 'text-emerald-700',
    minor: 'text-amber-700',
    problem: 'text-rose-700',
    'not-applicable': 'text-gray-400',
}[status])

const languageDimensions = computed(() => ([
    { key: 'grammar', status: props.evaluation.language.grammar },
    { key: 'vocabulary', status: props.evaluation.language.vocabulary },
    { key: 'naturalness', status: props.evaluation.language.naturalness },
    { key: 'tone', status: props.evaluation.language.tone },
] as const))

const communicationDimensions = computed(() => ([
    { key: 'structure', status: props.evaluation.communication.structure },
    { key: 'completeness', status: props.evaluation.communication.completeness },
    { key: 'tradeoffs', status: props.evaluation.communication.tradeoffs },
] as const))

const languageIssues = computed(() => props.evaluation.language.issues)

const submittedLabel = computed(() =>
    props.submittedAt
        ? new Intl.DateTimeFormat(isPersian.value ? 'fa-IR-u-ca-gregory' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(props.submittedAt))
        : '')

const attemptLabel = computed(() => (props.attempt ? t('lab.attempts.attemptN', { n: labNumber(props.attempt, isPersian.value) }) : ''))

const completeAnswer = computed(() => props.evaluation.completeAnswer?.trim() ?? '')
const technicalExplanation = computed(() => props.evaluation.technicalExplanation?.trim() ?? '')
const vocabulary = computed(() => props.evaluation.vocabulary?.filter(term => !!term?.term?.trim() && !!term?.meaningPersian?.trim()) ?? [])

/* Section B copy control. Clipboard API with a textarea fallback so copy works even where
 * clipboard permissions are missing — and never throws away the rest of the card. */
const copied = ref(false)

async function copyCompleteAnswer() {
    if (!completeAnswer.value) return

    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(completeAnswer.value)
        } else {
            const area = document.createElement('textarea')

            area.value = completeAnswer.value
            area.setAttribute('readonly', '')
            area.style.position = 'fixed'
            area.style.opacity = '0'
            document.body.appendChild(area)
            area.select()
            document.execCommand('copy')
            document.body.removeChild(area)
        }

        copied.value = true
        setTimeout(() => { copied.value = false }, 2000)
    } catch {
        copied.value = false
    }
}
</script>

<template>
    <div class="mt-4 space-y-3 sm:space-y-4" role="status" aria-live="polite">
        <!-- Verdict, up front — never buried under the complete answer below it -->
        <div class="flex flex-wrap items-center gap-2">
            <span class="rounded-full border px-2.5 py-0.5 text-sm font-semibold" :class="verdictTone">{{ t(`lab.fb.verdict.${verdict}`) }}</span>
            <span v-if="takeaway" class="flex-1 text-sm text-gray-700" dir="ltr" lang="en">{{ takeaway }}</span>
        </div>

        <!-- A. پاسخ شما — the learner's own answer, untouched -->
        <section v-if="originalAnswer" class="rounded-2xl border border-gray-200 bg-white p-3" :aria-label="t('lab.fb.original')">
            <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-sm font-semibold uppercase tracking-wide text-gray-500">{{ t('lab.fb.original') }}</h3>
                <span v-if="attemptLabel" class="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">{{ attemptLabel }}</span>
                <span v-if="submittedLabel" class="text-xs text-gray-400">{{ submittedLabel }}</span>
            </div>

            <div class="mt-2 flex items-start gap-2">
                <p class="flex-1 text-gray-900" dir="ltr" lang="en">{{ originalAnswer }}</p>
                <SpeechButton :text="originalAnswer" lang="en-US" />
            </div>

            <p class="mt-2 text-xs text-gray-400">{{ t('lab.fb.originalNote') }}</p>
        </section>

        <!-- B. پاسخ کامل و صحیح — one complete, technically correct answer -->
        <section v-if="completeAnswer" class="rounded-2xl border-2 border-accent/40 bg-accent-soft/50 p-4 sm:p-5" :aria-label="t('lab.fb.complete')">
            <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-base font-bold text-accent-ink">{{ t('lab.fb.complete') }}</h3>
                <span class="rounded-full bg-white/70 px-2.5 py-0.5 text-xs font-medium text-gray-600">{{ t('lab.fb.completeNote') }}</span>
            </div>

            <div class="mt-3 flex items-start gap-2">
                <p class="flex-1 whitespace-pre-line text-gray-900" dir="ltr" lang="en">{{ completeAnswer }}</p>
                <div class="flex shrink-0 flex-col items-center gap-2">
                    <SpeechButton :text="completeAnswer" :label="completeAnswer" />
                    <button
                        type="button"
                        class="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3 text-xs font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30"
                        @click="copyCompleteAnswer"
                    >
                        <AppIcon name="check" v-if="copied" :size="14" />
                        <span>{{ copied ? t('lab.fb.copied') : t('lab.fb.copy') }}</span>
                    </button>
                </div>
            </div>
        </section>

        <!-- C. بررسی و اصلاح پاسخ — verdict + corrections, each with why -->
        <section class="rounded-2xl border p-4" :class="verdictTone" :aria-label="t('lab.fb.corrections')">
            <h3 class="text-sm font-semibold uppercase tracking-wide">{{ t('lab.fb.corrections') }}</h3>

            <p v-if="verdict === 'cannot-judge'" class="mt-2 text-sm">{{ t('lab.fb.cannotJudgeWhy') }}</p>

            <!-- quick-scan status, always visible; the detail behind it is one tap away -->
            <ul class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <li v-for="dimension in languageDimensions" :key="dimension.key" :class="statusTone(dimension.status)">
                    {{ t(`lab.fb.dim.${dimension.key}`) }}: {{ t(`lab.fb.status.${dimension.status}`) }}
                </li>
            </ul>
            <ul class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <li v-for="dimension in communicationDimensions" :key="dimension.key" :class="statusTone(dimension.status)">
                    {{ t(`lab.fb.dim.${dimension.key}`) }}: {{ t(`lab.fb.status.${dimension.status}`) }}
                </li>
            </ul>

            <details class="mt-3 border-t border-black/10 pt-3" :open="verdict !== 'correct'">
                <summary class="cursor-pointer select-none text-xs font-semibold uppercase tracking-wide">{{ t('lab.fb.detailsToggle') }}</summary>

                <div class="mt-3 space-y-3">
                    <ul v-if="evaluation.technical.accurate.length" class="space-y-1 text-sm">
                        <li v-for="point in evaluation.technical.accurate" :key="point" class="flex gap-2">
                            <AppIcon name="check" :size="16" class="mt-0.5 shrink-0" />
                            <span dir="ltr" lang="en">{{ point }}</span>
                        </li>
                    </ul>

                    <div v-if="evaluation.technical.wrong.length" class="space-y-2.5">
                        <p class="text-xs font-semibold uppercase tracking-wide">{{ t('lab.fb.wrong') }}</p>
                        <div v-for="(item, index) in evaluation.technical.wrong" :key="item.claim" class="text-sm" :class="index > 0 ? 'border-t border-black/5 pt-2.5' : ''">
                            <p class="flex items-start gap-1.5 font-medium" dir="ltr" lang="en">
                                <span class="flex-1">“{{ item.claim }}”</span>
                                <SpeechButton :text="item.claim" lang="en-US" />
                            </p>
                            <p class="mt-1 flex items-start gap-1.5" dir="ltr" lang="en">
                                <span class="flex-1">{{ item.why }}</span>
                                <SpeechButton :text="item.why" lang="en-US" />
                            </p>
                            <p v-if="item.whyPersian" class="fa-text mt-1 text-gray-600" lang="fa">{{ item.whyPersian }}</p>
                        </div>
                    </div>

                    <div v-if="evaluation.technical.missing.length">
                        <p class="text-xs font-semibold uppercase tracking-wide">{{ t('lab.fb.missing') }}</p>
                        <ul class="mt-1 list-disc space-y-1 ps-5 text-sm" dir="ltr" lang="en">
                            <li v-for="point in evaluation.technical.missing" :key="point">{{ point }}</li>
                        </ul>
                    </div>

                    <p v-if="evaluation.technical.needsHumanCheck && verdict !== 'cannot-judge'" class="text-xs">{{ t('lab.fb.lowConfidence') }}</p>

                    <!-- English corrections: original → improved, with the reason in English and Persian -->
                    <div class="border-t border-black/5 pt-3">
                        <p v-if="!languageIssues.length" class="text-sm text-emerald-700">{{ t('lab.fb.noLanguageIssues') }}</p>

                        <ul v-else class="space-y-2.5">
                            <li v-for="(issue, index) in languageIssues" :key="issue.original" class="text-sm" :class="index > 0 ? 'border-t border-black/5 pt-2.5' : ''">
                                <div class="flex flex-wrap items-baseline gap-x-2">
                                    <span class="text-xs font-semibold uppercase tracking-wide text-gray-500">{{ t('lab.fb.correction.youWrote') }}</span>
                                    <CorrectionDiff :ops="diffCorrection(issue.original, issue.corrected)" />
                                </div>
                                <div class="mt-1 flex flex-wrap items-baseline gap-x-2">
                                    <span class="text-xs font-semibold uppercase tracking-wide text-gray-500">{{ t('lab.fb.correction.better') }}</span>
                                    <b class="text-emerald-800" dir="ltr" lang="en">{{ issue.corrected }}</b>
                                    <SpeechButton :text="issue.corrected" lang="en-US" />
                                </div>
                                <p class="mt-1 flex items-start gap-1.5 text-gray-700" dir="ltr" lang="en">
                                    <span class="text-xs font-semibold uppercase tracking-wide text-gray-500">{{ t('lab.fb.correction.why') }}:</span>
                                    <span class="flex-1">{{ issue.explanation }}</span>
                                </p>
                                <p v-if="issue.explanationPersian" class="fa-text mt-1 text-gray-600" lang="fa">{{ issue.explanationPersian }}</p>
                            </li>
                        </ul>
                    </div>

                    <!-- how the point was communicated -->
                    <ul v-if="evaluation.communication.notes.length" class="list-disc space-y-1 border-t border-black/5 pt-3 ps-5 text-sm text-gray-700" dir="ltr" lang="en">
                        <li v-for="note in evaluation.communication.notes" :key="note">{{ note }}</li>
                    </ul>
                </div>
            </details>
        </section>

        <!-- D. توضیح فنی و آموزشی — Persian explanation of the correct answer, expandable -->
        <details v-if="technicalExplanation" class="surface p-4" :aria-label="t('lab.fb.explanation')">
            <summary class="cursor-pointer select-none">
                <h3 class="inline text-sm font-semibold uppercase tracking-wide text-gray-700">{{ t('lab.fb.explanation') }}</h3>
                <span class="mt-0.5 block text-xs text-gray-400">{{ t('lab.fb.explanationNote') }}</span>
            </summary>
            <p class="fa-text mt-3 whitespace-pre-line text-sm leading-7 text-gray-800" dir="rtl" lang="fa">{{ technicalExplanation }}</p>
        </details>

        <!-- E. واژگان و اصطلاحات — technical terms with Persian meanings, closed by default -->
        <details v-if="vocabulary.length" class="surface p-3" :aria-label="t('lab.fb.vocabulary')">
            <summary class="cursor-pointer select-none text-sm font-semibold uppercase tracking-wide text-gray-500">{{ t('lab.fb.vocabulary') }} ({{ vocabulary.length }})</summary>
            <ul class="mt-3 space-y-3">
                <li v-for="term in vocabulary" :key="term.term" class="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
                    <div class="flex items-start gap-2">
                        <p class="flex-1 font-semibold text-gray-900" dir="ltr" lang="en">{{ term.term }}</p>
                        <SpeechButton :text="term.term" lang="en-US" />
                    </div>
                    <p class="fa-text mt-1 text-sm text-gray-700" lang="fa"><span class="text-xs text-gray-400">{{ t('lab.fb.term.meaning') }}: </span>{{ term.meaningPersian }}</p>
                    <p v-if="term.contextPersian" class="fa-text mt-1 text-sm text-gray-600" lang="fa"><span class="text-xs text-gray-400">{{ t('lab.fb.term.context') }}: </span>{{ term.contextPersian }}</p>
                    <p v-if="term.example" class="mt-1 flex items-start gap-1.5 text-sm text-gray-600" dir="ltr" lang="en">
                        <span class="text-xs text-gray-400">{{ t('lab.fb.term.example') }}: </span>
                        <span class="flex-1">{{ term.example }}</span>
                        <SpeechButton :text="term.example" lang="en-US" />
                    </p>
                </li>
            </ul>
        </details>

        <!-- the learner's own content, said more naturally — secondary to the complete answer -->
        <details class="surface p-4">
            <summary class="cursor-pointer select-none text-sm font-semibold uppercase tracking-wide text-gray-500">{{ t('lab.fb.natural') }}</summary>
            <div class="mt-2 flex items-start gap-2">
                <p class="flex-1 text-gray-900" dir="ltr" lang="en">{{ evaluation.naturalVersion }}</p>
                <SpeechButton :text="evaluation.naturalVersion" :label="evaluation.naturalVersion" />
            </div>
            <p v-if="evaluation.naturalVersionPersian" class="mt-1 text-sm text-gray-600" dir="rtl">{{ evaluation.naturalVersionPersian }}</p>
            <p class="mt-1 text-xs text-gray-500">{{ t('lab.fb.naturalNote') }}</p>

            <ul v-if="evaluation.alternatives.length" class="mt-3 space-y-1 text-sm" dir="ltr" lang="en">
                <li v-for="alternative in evaluation.alternatives" :key="alternative.insteadOf">
                    <span class="text-gray-500">{{ alternative.insteadOf }}</span> → <span class="text-gray-900">{{ alternative.try }}</span>
                </li>
            </ul>

            <ReportMistakeButton
                class="mt-3"
                :content-id="reportContentId"
                :content-label="evaluation.naturalVersion"
                content-context="engineering-lab"
                compact
            />
        </details>

        <p v-if="evaluation.followUp" class="flex items-start gap-1.5 rounded-2xl border border-gray-200 bg-white p-4 text-sm">
            <span class="flex-1"><span class="font-semibold text-gray-500">{{ t('lab.fb.followUp') }}: </span><span class="text-gray-900" dir="ltr" lang="en">{{ evaluation.followUp }}</span></span>
            <SpeechButton :text="evaluation.followUp" lang="en-US" />
        </p>

        <div class="flex flex-wrap items-center justify-between gap-3">
            <p v-if="provider" class="text-xs text-gray-400">{{ model ? t('lab.fb.by', { provider, model }) : t('lab.fb.byProvider', { provider }) }}<span v-if="fallbackUsed"> · {{ t('lab.fb.fallback') }}</span></p>
            <button v-if="canRetry" type="button" class="btn-secondary" @click="$emit('retry')">{{ t('lab.produce.again') }}</button>
        </div>
    </div>
</template>