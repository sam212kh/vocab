<script setup lang="ts">
import { computed } from 'vue'

import LabAnswerFeedback from '../components/lab/LabAnswerFeedback.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import PageHeader from '../components/ui/PageHeader.vue'
import SpeechButton from '../components/ui/SpeechButton.vue'
import { labNumber } from '../services/labLocale'
import { useLocale } from '../services/locale'
import { useLabAnswerHistoryStore } from '../stores/labAnswerHistory'

import type { LabAnswerSubmission } from '../types/engineeringLab'

/**
 * My Lab Attempts — تاریخچه پاسخ‌های من.
 *
 * The permanent, read-only record of every Engineering Lab answer: each attempt is a
 * separate submission carrying its own original text, its own question snapshot and its
 * own evaluation. Nothing here is scored again — the evidence ledger already counted
 * each attempt once — this view exists so a learner can come back and read a previous
 * submission, today or after a refresh, months later.
 */
const { t, isPersian } = useLocale()
const labAnswerHistory = useLabAnswerHistoryStore()

const n = (value: number) => labNumber(value, isPersian.value)

/** Newest first, newest attempt of a task on top. */
const submissions = computed(() => labAnswerHistory.allSubmissions())

const dateFormatter = computed(() => new Intl.DateTimeFormat(isPersian.value ? 'fa-IR-u-ca-gregory' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }))

const formatWhen = (at: number) => dateFormatter.value.format(new Date(at))

function titleOf(submission: LabAnswerSubmission): string {
    return (isPersian.value ? submission.taskTitlePersian ?? submission.taskTitle : submission.taskTitle) ?? submission.taskKey
}

function attemptChip(submission: LabAnswerSubmission): string {
    return submission.attemptNumber ? t('lab.attempts.attemptN', { n: n(submission.attemptNumber) }) : ''
}

function independenceChip(submission: LabAnswerSubmission): string {
    return submission.independent ? t('lab.produce.independent') : t('lab.produce.assisted')
}

function verdictTone(verdict: string): string {
    return verdict === 'correct' ? 'bg-emerald-100 text-emerald-800' : verdict === 'incorrect' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
}
</script>

<template>
    <div class="mx-auto max-w-3xl space-y-6">
        <RouterLink to="/engineering-lab" class="inline-flex min-h-11 items-center text-sm font-medium text-accent-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
            {{ isPersian ? '→' : '←' }} {{ t('lab.back') }}
        </RouterLink>

        <PageHeader :title="t('lab.attempts.heading')" :eyebrow="t('lab.title')" :description="t('lab.attempts.intro')" />

        <p v-if="!submissions.length" class="surface p-5 text-sm text-gray-600">{{ t('lab.attempts.empty') }}</p>

        <ul v-else class="space-y-3" :aria-label="t('lab.attempts.heading')">
            <li v-for="submission in submissions" :key="submission.id">
                <details class="surface overflow-hidden">
                    <summary class="cursor-pointer select-none p-4 sm:p-5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
                        <span class="flex flex-wrap items-center justify-between gap-2">
                            <span class="min-w-0 flex-1">
                                <span class="block truncate font-medium text-gray-900">{{ titleOf(submission) }}</span>
                                <span class="mt-0.5 block text-xs text-gray-400">{{ formatWhen(submission.submittedAt) }}</span>
                            </span>
                            <span class="flex shrink-0 flex-wrap items-center gap-1.5">
                                <span v-if="attemptChip(submission)" class="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">{{ attemptChip(submission) }}</span>
                                <span class="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-ink">{{ independenceChip(submission) }}</span>
                                <AppIcon v-if="submission.evaluations.length" name="chevron-down" :size="16" class="text-gray-400" />
                            </span>
                        </span>
                    </summary>

                    <div class="border-t border-gray-100 p-4 sm:p-5">
                        <!-- the question this attempt answered, snapshotted at submission time -->
                        <div v-if="submission.prompt" class="flex items-start gap-2">
                            <p class="flex-1 text-sm text-gray-800" dir="ltr" lang="en">{{ submission.prompt }}</p>
                            <SpeechButton :text="submission.prompt" lang="en-US" />
                        </div>
                        <p v-if="submission.promptPersian" class="fa-text mt-1 text-sm text-gray-500" lang="fa">{{ submission.promptPersian }}</p>

                        <p v-if="!submission.evaluations.length" class="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" role="note">{{ t('lab.attempts.noEvaluation') }}</p>

                        <template v-else>
                            <!-- A–E sections over the kept evaluation; provider was not recorded and stays absent, not invented -->
                            <LabAnswerFeedback
                                class="mt-3"
                                :evaluation="submission.evaluations[submission.evaluations.length - 1]"
                                provider=""
                                model=""
                                :fallback-used="false"
                                :can-retry="false"
                                :report-content-id="`lab-answer-history:${submission.id}`"
                                :original-answer="submission.text"
                                :submitted-at="submission.submittedAt"
                                :attempt="submission.attemptNumber"
                            />
                        </template>
                    </div>
                </details>
            </li>
        </ul>
    </div>
</template>