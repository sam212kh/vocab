<script setup lang="ts">
import { computed } from 'vue'

import AppIcon from '../ui/AppIcon.vue'
import SpeechButton from '../ui/SpeechButton.vue'
import ReportMistakeButton from '../report/ReportMistakeButton.vue'
import { useLocale } from '../../services/locale'

import type { LabAnswerEvaluation, LabStatus } from '../../services/aiClient'

/**
 * Feedback on three axes that are shown — and read — separately: technical accuracy,
 * English quality, and how the point was communicated. A strong axis never hides a weak
 * one, and the technical verdict is always labelled as a model judgement that can be wrong.
 * Each axis is a <details> so a long answer's feedback does not become one unscrollable wall.
 */
const props = defineProps<{
    evaluation: LabAnswerEvaluation
    provider: string
    model: string
    fallbackUsed: boolean
    canRetry: boolean
    /** Unique id for this submission, so a mistake report can reference exactly this feedback. */
    reportContentId: string
}>()

defineEmits<{ retry: [] }>()

const { t } = useLocale()

const verdict = computed(() => props.evaluation.technical.verdict)

const verdictTone = computed(() => ({
    correct: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    partly: 'bg-amber-50 text-amber-900 border-amber-200',
    incorrect: 'bg-rose-50 text-rose-900 border-rose-200',
    'cannot-judge': 'bg-gray-50 text-gray-700 border-gray-200',
}[verdict.value]))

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
</script>

<template>
    <div class="mt-4 space-y-4" role="status" aria-live="polite">
        <!-- axis 1: technical accuracy -->
        <details class="rounded-2xl border p-4" :class="verdictTone" open>
            <summary class="flex flex-wrap items-center gap-2 cursor-pointer select-none">
                <h3 class="text-sm font-semibold uppercase tracking-wide">{{ t('lab.fb.technical') }}</h3>
                <span class="rounded-full bg-white/70 px-2.5 py-0.5 text-sm font-medium">{{ t(`lab.fb.verdict.${verdict}`) }}</span>
            </summary>

            <p v-if="verdict === 'cannot-judge'" class="mt-2 text-sm">{{ t('lab.fb.cannotJudgeWhy') }}</p>

            <ul v-if="evaluation.technical.accurate.length" class="mt-2 space-y-1 text-sm">
                <li v-for="point in evaluation.technical.accurate" :key="point" class="flex gap-2">
                    <AppIcon name="check" :size="16" class="mt-0.5 shrink-0" />
                    <span dir="ltr" lang="en">{{ point }}</span>
                </li>
            </ul>

            <div v-if="evaluation.technical.wrong.length" class="mt-3 space-y-2">
                <p class="text-xs font-semibold uppercase tracking-wide">{{ t('lab.fb.wrong') }}</p>
                <div v-for="item in evaluation.technical.wrong" :key="item.claim" class="rounded-xl bg-white/70 p-3 text-sm">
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

            <div v-if="evaluation.technical.missing.length" class="mt-3">
                <p class="text-xs font-semibold uppercase tracking-wide">{{ t('lab.fb.missing') }}</p>
                <ul class="mt-1 list-disc space-y-1 ps-5 text-sm" dir="ltr" lang="en">
                    <li v-for="point in evaluation.technical.missing" :key="point">{{ point }}</li>
                </ul>
            </div>

            <p v-if="evaluation.technical.needsHumanCheck && verdict !== 'cannot-judge'" class="mt-3 text-xs">{{ t('lab.fb.lowConfidence') }}</p>
        </details>

        <!-- axis 2: English (independent of whether the content was right) -->
        <details class="surface p-4" open>
            <summary class="cursor-pointer select-none text-sm font-semibold uppercase tracking-wide text-gray-500">{{ t('lab.fb.language') }}</summary>

            <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <li v-for="dimension in languageDimensions" :key="dimension.key" :class="statusTone(dimension.status)">
                    {{ t(`lab.fb.dim.${dimension.key}`) }}: {{ t(`lab.fb.status.${dimension.status}`) }}
                </li>
            </ul>

            <p v-if="evaluation.language.correct" class="mt-2 text-sm text-emerald-700">{{ t('lab.fb.noLanguageIssues') }}</p>

            <ul v-else class="mt-3 space-y-2">
                <li v-for="issue in evaluation.language.issues" :key="issue.original" class="rounded-xl bg-gray-50 p-3 text-sm">
                    <p class="flex items-start gap-1.5" dir="ltr" lang="en">
                        <span class="flex-1"><s class="text-rose-700">{{ issue.original }}</s> → <b class="text-emerald-800">{{ issue.corrected }}</b></span>
                        <SpeechButton :text="issue.corrected" lang="en-US" />
                    </p>
                    <p class="mt-1 flex items-start gap-1.5 text-gray-700" dir="ltr" lang="en">
                        <span class="flex-1">{{ issue.explanation }}</span>
                        <SpeechButton :text="issue.explanation" lang="en-US" />
                    </p>
                    <p v-if="issue.explanationPersian" class="fa-text mt-1 text-gray-600" lang="fa">{{ issue.explanationPersian }}</p>
                </li>
            </ul>
        </details>

        <!-- axis 3: how it was communicated -->
        <details class="surface p-4" open>
            <summary class="cursor-pointer select-none text-sm font-semibold uppercase tracking-wide text-gray-500">{{ t('lab.fb.communication') }}</summary>

            <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <li v-for="dimension in communicationDimensions" :key="dimension.key" :class="statusTone(dimension.status)">
                    {{ t(`lab.fb.dim.${dimension.key}`) }}: {{ t(`lab.fb.status.${dimension.status}`) }}
                </li>
            </ul>

            <ul v-if="evaluation.communication.notes.length" class="mt-2 list-disc space-y-1 ps-5 text-sm text-gray-700" dir="ltr" lang="en">
                <li v-for="note in evaluation.communication.notes" :key="note">{{ note }}</li>
            </ul>
        </details>

        <!-- the learner's own content, said more naturally -->
        <details class="surface p-4" open>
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
            <p class="text-xs text-gray-400">{{ model ? t('lab.fb.by', { provider, model }) : t('lab.fb.byProvider', { provider }) }}<span v-if="fallbackUsed"> · {{ t('lab.fb.fallback') }}</span></p>
            <button v-if="canRetry" type="button" class="btn-secondary" @click="$emit('retry')">{{ t('lab.produce.again') }}</button>
        </div>
    </div>
</template>
