<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

import PageHeader from '../components/ui/PageHeader.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import AudioPlayer from '../components/learn/AudioPlayer.vue'

import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { useWritingHistoryStore } from '../stores/writingHistory'
import { useLabAnswerHistoryStore } from '../stores/labAnswerHistory'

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
const labAnswerHistoryStore = useLabAnswerHistoryStore()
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

/* Ordering and filters stay exactly as computed above — pagination only limits how many
 * of the already-filtered, already-ordered rows get rendered at once. */
const PAGE_SIZE = 50
const visibleCount = ref(PAGE_SIZE)
const pagedRows = computed(() => filteredRows.value.slice(0, visibleCount.value))
const hasMoreRows = computed(() => filteredRows.value.length > visibleCount.value)

watch([bucketFilter, skillFilter, resultFilter, independenceFilter, repeatedOnly, sinceDate, untilDate], () => {
    visibleCount.value = PAGE_SIZE
})

function loadMoreRows() {
    visibleCount.value += PAGE_SIZE
}

/* Separate, read-only list of the learner's own Engineering Lab written/spoken answers.
 * Deliberately NOT merged into allRows/overallAccuracy: each submission here already has a
 * matching concept/objective entry in the evidence ledger, counted once in the Professional
 * accuracy above. Listing the raw submissions here too would not change any score — this is
 * for reading back what was written, not a second scored view of the same event. */
const labAnswerSubmissions = computed(() => labAnswerHistoryStore.allSubmissions())
const labAnswerVisibleCount = ref(PAGE_SIZE)
const pagedLabAnswerSubmissions = computed(() => labAnswerSubmissions.value.slice(0, labAnswerVisibleCount.value))
const hasMoreLabAnswers = computed(() => labAnswerSubmissions.value.length > labAnswerVisibleCount.value)

function loadMoreLabAnswers() {
    labAnswerVisibleCount.value += PAGE_SIZE
}

function labAnswerIndependenceLabel(submission: { independent: boolean; assistance: 'hint' | 'model' | null }) {
    if (submission.independent) return t('history.independence.independent')
    return submission.assistance === 'model' ? t('history.independence.model') : t('history.independence.hint')
}

/*
 * Indicators are computed from the full ledger, not the current filter
 * selection — a filtered-down table should not quietly distort the headline
 * numbers. But 'language' and 'professional' are fundamentally different
 * evidence types (vocabulary/grammar correctness vs. Engineering Lab
 * technical-accuracy/communication verdicts) and must never be blended into
 * one score (Stage 8 §6), so headline stats are always split by bucket,
 * never combined, regardless of the bucket filter above.
 */
const languageRows = computed(() => filterHistory(allRows.value, { bucket: 'language' }))
const professionalRows = computed(() => filterHistory(allRows.value, { bucket: 'professional' }))
const hasProfessionalEvidence = computed(() => professionalRows.value.length > 0)

const languageAccuracy = computed(() => overallAccuracy(languageRows.value))
const professionalAccuracy = computed(() => overallAccuracy(professionalRows.value))
const languageFirstAttempt = computed(() => firstAttemptAccuracy(languageRows.value))
const professionalFirstAttempt = computed(() => firstAttemptAccuracy(professionalRows.value))
const languageIndependence = computed(() => summarizeIndependence(languageRows.value))
const professionalIndependence = computed(() => summarizeIndependence(professionalRows.value))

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
                    <p class="mt-1 text-sm font-semibold text-gray-900">
                        {{ t('history.filter.bucketLanguage') }}:
                        <span v-if="languageAccuracy.total">{{ t('history.indicators.correctOf', { correct: count(languageAccuracy.correct), total: count(languageAccuracy.total) }) }}</span>
                        <span v-else class="font-normal text-gray-400">{{ t('history.indicators.insufficientEvidence') }}</span>
                    </p>
                    <p v-if="hasProfessionalEvidence" class="mt-1 text-sm font-semibold text-gray-900">
                        {{ t('history.filter.bucketProfessional') }}:
                        <span v-if="professionalAccuracy.total">{{ t('history.indicators.correctOf', { correct: count(professionalAccuracy.correct), total: count(professionalAccuracy.total) }) }}</span>
                        <span v-else class="font-normal text-gray-400">{{ t('history.indicators.insufficientEvidence') }}</span>
                    </p>
                </div>

                <div class="rounded-2xl border border-gray-100 bg-gray-50 p-4">
                    <p class="text-xs text-gray-400">{{ t('history.indicators.firstAttempt') }}</p>
                    <p class="mt-1 text-sm font-semibold text-gray-900">
                        {{ t('history.filter.bucketLanguage') }}:
                        <span v-if="languageFirstAttempt.total">{{ t('history.indicators.correctOf', { correct: count(languageFirstAttempt.correct), total: count(languageFirstAttempt.total) }) }}</span>
                        <span v-else class="font-normal text-gray-400">{{ t('history.indicators.insufficientEvidence') }}</span>
                    </p>
                    <p v-if="hasProfessionalEvidence" class="mt-1 text-sm font-semibold text-gray-900">
                        {{ t('history.filter.bucketProfessional') }}:
                        <span v-if="professionalFirstAttempt.total">{{ t('history.indicators.correctOf', { correct: count(professionalFirstAttempt.correct), total: count(professionalFirstAttempt.total) }) }}</span>
                        <span v-else class="font-normal text-gray-400">{{ t('history.indicators.insufficientEvidence') }}</span>
                    </p>
                </div>

                <div class="rounded-2xl border border-gray-100 bg-gray-50 p-4">
                    <p class="text-xs text-gray-400">{{ t('history.indicators.independenceSplit') }}</p>
                    <p class="mt-1 text-sm text-gray-700">
                        {{ t('history.filter.bucketLanguage') }} — {{ t('history.independence.independent') }}: {{ count(languageIndependence.independentCorrect) }}/{{ count(languageIndependence.independentAttempts) }}
                        ·
                        {{ t('history.filter.assistedOnly') }}: {{ count(languageIndependence.assistedCorrect) }}/{{ count(languageIndependence.assistedAttempts) }}
                    </p>
                    <p v-if="hasProfessionalEvidence" class="mt-1 text-sm text-gray-700">
                        {{ t('history.filter.bucketProfessional') }} — {{ t('history.independence.independent') }}: {{ count(professionalIndependence.independentCorrect) }}/{{ count(professionalIndependence.independentAttempts) }}
                        ·
                        {{ t('history.filter.assistedOnly') }}: {{ count(professionalIndependence.assistedCorrect) }}/{{ count(professionalIndependence.assistedAttempts) }}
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
                <li v-for="row in pagedRows" :key="row.id" class="py-3.5" :data-history-row="row.id">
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

            <div v-if="hasMoreRows" class="mt-4 text-center">
                <button type="button" class="btn-secondary" @click="loadMoreRows">{{ t('history.loadMore') }}</button>
            </div>
        </section>

        <section v-if="labAnswerSubmissions.length" class="surface p-5">
            <h2 class="text-lg font-semibold text-gray-900">{{ t('history.labAnswers.title') }}</h2>
            <p class="mt-1 text-sm text-gray-500">{{ t('history.labAnswers.description') }}</p>
            <RouterLink to="/engineering-lab/attempts" class="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-accent-ink hover:underline">
                {{ t('history.labAnswers.openFull') }}
            </RouterLink>

            <ul class="mt-4 divide-y divide-gray-100">
                <li v-for="submission in pagedLabAnswerSubmissions" :key="submission.id" class="py-3.5">
                    <div class="flex flex-wrap items-start justify-between gap-2">
                        <div class="min-w-0">
                            <p class="text-xs text-gray-400">{{ formatWhen(submission.submittedAt) }} · {{ submission.taskKey }}</p>
                        </div>
                        <span class="shrink-0 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600">
                            {{ labAnswerIndependenceLabel(submission) }}
                        </span>
                    </div>
                    <p class="mt-2 wrap-anywhere text-sm text-gray-700">{{ submission.text }}</p>
                    <p v-if="submission.evaluations.length" class="mt-1 wrap-anywhere text-sm text-gray-500">
                        {{ t(`history.labAnswers.verdict.${submission.evaluations[submission.evaluations.length - 1].technical.verdict}`) }}
                    </p>
                </li>
            </ul>

            <div v-if="hasMoreLabAnswers" class="mt-4 text-center">
                <button type="button" class="btn-secondary" @click="loadMoreLabAnswers">{{ t('history.loadMore') }}</button>
            </div>
        </section>
    </div>
</template>
