<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import PageHeader from '../components/ui/PageHeader.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import AudioPlayer from '../components/learn/AudioPlayer.vue'

import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { useWritingHistoryStore } from '../stores/writingHistory'

import {
    buildLearningHistory,
    filterHistory,
    firstAttemptAccuracy,
    overallAccuracy,
    repeatedMistakes,
    summarizeIndependence,
} from '../services/learningHistory'
import type { HistoryBucket, HistoryEntry, HistoryResult } from '../services/learningHistory'
import { loadWritingManifest } from '../services/writingContent'
import { SKILL_NAMES } from '../types/skillProfile'
import type { SkillName } from '../types/skillProfile'
import { useLocale } from '../services/locale'
import { labNumber } from '../services/labLocale'

const ledger = useLearningEvidenceStore()
const writingHistoryStore = useWritingHistoryStore()
const { t, locale, isPersian } = useLocale()

const promptTitles = ref<Record<string, string>>({})

onMounted(async () => {
    try {
        const manifest = await loadWritingManifest()
        promptTitles.value = Object.fromEntries(manifest.prompts.map(prompt => [prompt.id, prompt.title]))
    } catch {
        /* Writing content may be unavailable (offline, dev server down) — labels fall back to the prompt id. */
    }
})

/* Pure presentation over the existing evidence ledger and writing history — this view writes nothing, so visiting it can never change a learner's recorded history. */
const allRows = computed(() => buildLearningHistory(ledger.items, writingHistoryStore.submissions, promptTitles.value))

type IndependenceFilter = 'all' | 'independent' | 'assisted'

const bucketFilter = ref<HistoryBucket | 'all'>('all')
const skillFilter = ref<SkillName | 'all'>('all')
const resultFilter = ref<HistoryResult | 'all'>('all')
const independenceFilter = ref<IndependenceFilter>('all')
const repeatedOnly = ref(false)
const sinceDate = ref('')
const untilDate = ref('')

const repeated = computed(() => repeatedMistakes(allRows.value))
const repeatedLabels = computed(() => new Set(repeated.value.map(mistake => mistake.label)))

const filteredRows = computed(() => {
    const base = filterHistory(allRows.value, {
        bucket: bucketFilter.value === 'all' ? undefined : bucketFilter.value,
        skill: skillFilter.value === 'all' ? undefined : skillFilter.value,
        result: resultFilter.value === 'all' ? undefined : resultFilter.value,
        independent: independenceFilter.value === 'all' ? undefined : independenceFilter.value === 'independent',
        since: sinceDate.value ? new Date(sinceDate.value).getTime() : undefined,
        until: untilDate.value ? new Date(`${untilDate.value}T23:59:59.999`).getTime() : undefined,
    })

    if (!repeatedOnly.value) return base
    return base.filter(row => repeatedLabels.value.has(row.activityLabel))
})

function resetFilters() {
    bucketFilter.value = 'all'
    skillFilter.value = 'all'
    resultFilter.value = 'all'
    independenceFilter.value = 'all'
    repeatedOnly.value = false
    sinceDate.value = ''
    untilDate.value = ''
}

/* Indicators are computed from the full ledger, not the current filter selection — a filtered-down table should not quietly distort the headline numbers. */
const accuracy = computed(() => overallAccuracy(allRows.value))
const firstAttempt = computed(() => firstAttemptAccuracy(allRows.value))
const independence = computed(() => summarizeIndependence(allRows.value))

const dateFormatter = computed(() => new Intl.DateTimeFormat(isPersian.value ? 'fa-IR-u-ca-gregory' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }))
const formatWhen = (at: number) => dateFormatter.value.format(new Date(at))

const resultLabel = (result: HistoryResult) =>
    result === 'correct' ? t('history.result.correct') : result === 'incorrect' ? t('history.result.incorrect') : t('history.result.noAnswer')

const independenceLabel = (row: HistoryEntry) => {
    if (row.independent) return t('history.independence.independent')
    return row.assistance === 'model' ? t('history.independence.model') : t('history.independence.hint')
}

const skillLabel = (skill: SkillName) => t(`progress.skill.${skill}`)

function count(value: number) {
    return labNumber(value, isPersian.value)
}
</script>

<template>
    <div class="mx-auto max-w-5xl space-y-6" :dir="locale === 'fa' ? 'rtl' : 'ltr'">
        <PageHeader eyebrow="History" title="Learning History" description="Every answer you have given, in order — nothing here is summarized away." />

        <RouterLink to="/progress" class="inline-flex items-center gap-1 text-sm font-semibold text-accent-ink hover:underline">
            <AppIcon name="arrow-left" :size="15" /> {{ t('history.backToProgress') }}
        </RouterLink>

        <!-- Indicators -->
        <section class="surface p-5 sm:p-6" aria-labelledby="history-indicators-title">
            <h2 id="history-indicators-title" class="label">{{ t('history.indicators.title') }}</h2>

            <div class="mt-4 grid gap-3 sm:grid-cols-2">
                <div class="rounded-2xl border border-gray-100 bg-gray-50 p-4">
                    <p class="text-xs text-gray-400">{{ t('history.indicators.accuracy') }}</p>
                    <p class="mt-1 text-lg font-semibold text-gray-900">
                        <span v-if="accuracy.total">{{ t('history.indicators.correctOf', { correct: count(accuracy.correct), total: count(accuracy.total) }) }}</span>
                        <span v-else class="text-sm font-normal text-gray-400">{{ t('history.indicators.insufficientEvidence') }}</span>
                    </p>
                </div>

                <div class="rounded-2xl border border-gray-100 bg-gray-50 p-4">
                    <p class="text-xs text-gray-400">{{ t('history.indicators.firstAttempt') }}</p>
                    <p class="mt-1 text-lg font-semibold text-gray-900">
                        <span v-if="firstAttempt.total">{{ t('history.indicators.correctOf', { correct: count(firstAttempt.correct), total: count(firstAttempt.total) }) }}</span>
                        <span v-else class="text-sm font-normal text-gray-400">{{ t('history.indicators.insufficientEvidence') }}</span>
                    </p>
                </div>

                <div class="rounded-2xl border border-gray-100 bg-gray-50 p-4">
                    <p class="text-xs text-gray-400">{{ t('history.indicators.independenceSplit') }}</p>
                    <p class="mt-1 text-sm text-gray-700">
                        {{ t('history.independence.independent') }}: {{ count(independence.independentCorrect) }}/{{ count(independence.independentAttempts) }}
                        ·
                        {{ t('history.filter.assistedOnly') }}: {{ count(independence.assistedCorrect) }}/{{ count(independence.assistedAttempts) }}
                    </p>
                </div>

                <div class="rounded-2xl border border-gray-100 bg-gray-50 p-4">
                    <p class="text-xs text-gray-400">{{ t('history.indicators.repeated') }}</p>
                    <ul v-if="repeated.length" class="mt-1 space-y-0.5 text-sm text-gray-700">
                        <li v-for="mistake in repeated.slice(0, 5)" :key="mistake.key">{{ mistake.label }} — {{ count(mistake.count) }}</li>
                    </ul>
                    <p v-else class="mt-1 text-sm text-gray-400">{{ t('history.indicators.repeatedEmpty') }}</p>
                </div>
            </div>
        </section>

        <!-- Filters -->
        <section class="surface p-5 sm:p-6" aria-labelledby="history-filters-title">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 id="history-filters-title" class="label">{{ t('history.filter.bucket') }} / {{ t('history.filter.skill') }} / {{ t('history.filter.result') }}</h2>
                <button type="button" class="btn-ghost text-xs" @click="resetFilters">{{ t('history.filter.reset') }}</button>
            </div>

            <div class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label class="block text-xs text-gray-500">
                    {{ t('history.filter.bucket') }}
                    <select v-model="bucketFilter" class="field mt-1 w-full">
                        <option value="all">{{ t('history.filter.bucketAll') }}</option>
                        <option value="language">{{ t('history.filter.bucketLanguage') }}</option>
                        <option value="professional">{{ t('history.filter.bucketProfessional') }}</option>
                    </select>
                </label>

                <label class="block text-xs text-gray-500">
                    {{ t('history.filter.skill') }}
                    <select v-model="skillFilter" class="field mt-1 w-full">
                        <option value="all">{{ t('history.filter.skillAll') }}</option>
                        <option v-for="skill in SKILL_NAMES" :key="skill" :value="skill">{{ skillLabel(skill) }}</option>
                    </select>
                </label>

                <label class="block text-xs text-gray-500">
                    {{ t('history.filter.result') }}
                    <select v-model="resultFilter" class="field mt-1 w-full">
                        <option value="all">{{ t('history.filter.resultAll') }}</option>
                        <option value="correct">{{ t('history.result.correct') }}</option>
                        <option value="incorrect">{{ t('history.result.incorrect') }}</option>
                        <option value="no-answer">{{ t('history.result.noAnswer') }}</option>
                    </select>
                </label>

                <label class="block text-xs text-gray-500">
                    {{ t('history.filter.independence') }}
                    <select v-model="independenceFilter" class="field mt-1 w-full">
                        <option value="all">{{ t('history.filter.independenceAll') }}</option>
                        <option value="independent">{{ t('history.filter.independentOnly') }}</option>
                        <option value="assisted">{{ t('history.filter.assistedOnly') }}</option>
                    </select>
                </label>

                <label class="block text-xs text-gray-500">
                    {{ t('history.column.when') }} ≥
                    <input v-model="sinceDate" type="date" class="field mt-1 w-full" />
                </label>

                <label class="block text-xs text-gray-500">
                    {{ t('history.column.when') }} ≤
                    <input v-model="untilDate" type="date" class="field mt-1 w-full" />
                </label>
            </div>

            <label class="mt-3 flex items-center gap-2 text-sm text-gray-600">
                <input v-model="repeatedOnly" type="checkbox" class="h-4 w-4 rounded border-gray-300" />
                {{ t('history.filter.repeatedOnly') }}
            </label>
        </section>

        <!-- Chronological history -->
        <section class="surface overflow-x-auto p-5 sm:p-6" aria-labelledby="history-table-title">
            <h2 id="history-table-title" class="label">{{ t('history.title') }}</h2>

            <p v-if="!filteredRows.length" class="mt-4 text-sm text-gray-500">{{ t('history.empty') }}</p>

            <ul v-else class="mt-4 divide-y divide-gray-100">
                <li v-for="row in filteredRows" :key="row.id" class="py-3.5" :data-history-row="row.id">
                    <div class="flex flex-wrap items-start justify-between gap-2">
                        <div class="min-w-0">
                            <p class="text-xs text-gray-400">{{ formatWhen(row.at) }} · {{ row.skill ? skillLabel(row.skill) : row.kind }}</p>
                            <p class="mt-0.5 flex items-center gap-1.5 font-semibold text-gray-900">
                                <span class="wrap-anywhere">{{ row.activityLabel }}</span>
                                <AudioPlayer v-if="row.kind === 'word' || row.kind === 'expression'" :text="row.activityLabel" size="sm" :label="row.activityLabel" />
                            </p>
                        </div>
                        <span
                            class="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold"
                            :class="row.result === 'correct' ? 'bg-green-100 text-green-700' : row.result === 'incorrect' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'"
                        >{{ resultLabel(row.result) }}</span>
                    </div>

                    <dl class="mt-2 grid gap-x-4 gap-y-1 text-sm text-gray-600 sm:grid-cols-2">
                        <div>
                            <dt class="text-xs text-gray-400">{{ t('history.column.answer') }}</dt>
                            <dd class="wrap-anywhere">{{ row.learnerAnswer ?? t('history.notRecorded') }}</dd>
                        </div>
                        <div>
                            <dt class="text-xs text-gray-400">{{ t('history.column.correctAnswer') }}</dt>
                            <dd class="wrap-anywhere">{{ row.correctAnswer ?? t('history.notRecorded') }}</dd>
                        </div>
                        <div>
                            <dt class="text-xs text-gray-400">{{ t('history.column.independence') }}</dt>
                            <dd>{{ independenceLabel(row) }}</dd>
                        </div>
                        <div v-if="row.feedback">
                            <dt class="text-xs text-gray-400">{{ t('history.column.feedback') }}</dt>
                            <dd class="wrap-anywhere">{{ row.feedback }}</dd>
                        </div>
                    </dl>
                </li>
            </ul>
        </section>
    </div>
</template>
