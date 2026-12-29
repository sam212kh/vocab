<script setup lang="ts">
import { computed } from 'vue'

import PageHeader from '../components/ui/PageHeader.vue'
import { useLocale } from '../services/locale'
import { labNumber } from '../services/labLocale'
import { useWordProgressStore } from '../stores/wordProgress'
import { useGrammarProgressStore } from '../stores/grammarProgress'

import type { StoredFsrsState } from '../services/spacedRepetition'

const { t, isPersian } = useLocale()
const n = (value: number) => labNumber(value, isPersian.value)

const wordProgress = useWordProgressStore()
const grammarProgress = useGrammarProgressStore()

const DAY = 24 * 60 * 60 * 1000

interface CompareRow {
    id: string
    reps: number
    sm2Due: number | null
    fsrsDue: number | null
    deltaDays: number | null
}

function toRow(id: string, fsrs: StoredFsrsState | undefined, sm2Due: number | null): CompareRow {
    const fsrsDue = fsrs?.due ?? null
    const deltaDays = sm2Due !== null && fsrsDue !== null ? Math.round((fsrsDue - sm2Due) / DAY) : null

    return { id, reps: fsrs?.reps ?? 0, sm2Due, fsrsDue, deltaDays }
}

/** Biggest SM-2/FSRS divergence first — that's what's worth eyeballing. */
function sortByDivergence(rows: CompareRow[]): CompareRow[] {
    return [...rows].sort((a, b) => {
        if (a.deltaDays === null) return 1
        if (b.deltaDays === null) return -1

        return Math.abs(b.deltaDays) - Math.abs(a.deltaDays)
    })
}

const vocabularyRows = computed(() =>
    sortByDivergence(
        wordProgress.progress
            .filter(item => item.fsrs && item.fsrs.reps > 0)
            .map(item => toRow(item.wordId, item.fsrs, item.nextReviewAt))
    )
)

const grammarRows = computed(() =>
    sortByDivergence(
        grammarProgress.progress
            .filter(item => item.fsrs && item.fsrs.reps > 0)
            .map(item => toRow(item.topicId, item.fsrs, item.nextReviewAt))
    )
)

function formatDate(value: number | null): string {
    if (value === null) return t('srsCompare.notScheduled')

    return new Intl.DateTimeFormat(isPersian.value ? 'fa-IR-u-ca-gregory' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(new Date(value))
}

function formatDelta(deltaDays: number | null): string {
    if (deltaDays === null) return '—'

    return `${deltaDays > 0 ? '+' : ''}${n(deltaDays)}d`
}

function deltaTone(deltaDays: number | null): string {
    if (deltaDays === null) return 'text-gray-400'

    return deltaDays > 0 ? 'text-amber-700' : 'text-emerald-700'
}
</script>

<template>
    <div class="mx-auto flex max-w-4xl flex-col gap-6">
        <PageHeader
            eyebrow="Internal diagnostic"
            title="SM-2 vs FSRS schedule comparison"
            description="Not used to schedule anything yet. Compares the live SM-2 review date against what FSRS would have scheduled for the same answers."
        />

        <section class="surface p-4 sm:p-5">
            <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500">{{ t('srsCompare.vocabulary') }}</h2>

            <p v-if="!vocabularyRows.length" class="mt-2 text-sm text-gray-500">{{ t('srsCompare.empty') }}</p>

            <div v-else class="mt-3 overflow-x-auto">
                <table class="w-full min-w-[640px] text-sm">
                    <thead>
                        <tr class="border-b border-gray-200 text-xs font-semibold uppercase tracking-wide text-gray-500">
                            <th class="py-2 pe-3 text-start">{{ t('srsCompare.column.id') }}</th>
                            <th class="px-3 py-2 text-start">{{ t('srsCompare.column.reps') }}</th>
                            <th class="px-3 py-2 text-start">{{ t('srsCompare.column.sm2Due') }}</th>
                            <th class="px-3 py-2 text-start">{{ t('srsCompare.column.fsrsDue') }}</th>
                            <th class="ps-3 py-2 text-start">{{ t('srsCompare.column.delta') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="row in vocabularyRows" :key="row.id" class="border-b border-gray-100 last:border-0">
                            <td class="py-2 pe-3 font-medium text-gray-900" dir="ltr" lang="en">{{ row.id }}</td>
                            <td class="px-3 py-2 text-gray-600">{{ n(row.reps) }}</td>
                            <td class="px-3 py-2 text-gray-600">{{ formatDate(row.sm2Due) }}</td>
                            <td class="px-3 py-2 text-gray-600">{{ formatDate(row.fsrsDue) }}</td>
                            <td class="ps-3 py-2 font-medium" :class="deltaTone(row.deltaDays)" dir="ltr">{{ formatDelta(row.deltaDays) }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>

        <section class="surface p-4 sm:p-5">
            <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500">{{ t('srsCompare.grammar') }}</h2>

            <p v-if="!grammarRows.length" class="mt-2 text-sm text-gray-500">{{ t('srsCompare.empty') }}</p>

            <div v-else class="mt-3 overflow-x-auto">
                <table class="w-full min-w-[640px] text-sm">
                    <thead>
                        <tr class="border-b border-gray-200 text-xs font-semibold uppercase tracking-wide text-gray-500">
                            <th class="py-2 pe-3 text-start">{{ t('srsCompare.column.id') }}</th>
                            <th class="px-3 py-2 text-start">{{ t('srsCompare.column.reps') }}</th>
                            <th class="px-3 py-2 text-start">{{ t('srsCompare.column.sm2Due') }}</th>
                            <th class="px-3 py-2 text-start">{{ t('srsCompare.column.fsrsDue') }}</th>
                            <th class="ps-3 py-2 text-start">{{ t('srsCompare.column.delta') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="row in grammarRows" :key="row.id" class="border-b border-gray-100 last:border-0">
                            <td class="py-2 pe-3 font-medium text-gray-900" dir="ltr" lang="en">{{ row.id }}</td>
                            <td class="px-3 py-2 text-gray-600">{{ n(row.reps) }}</td>
                            <td class="px-3 py-2 text-gray-600">{{ formatDate(row.sm2Due) }}</td>
                            <td class="px-3 py-2 text-gray-600">{{ formatDate(row.fsrsDue) }}</td>
                            <td class="ps-3 py-2 font-medium" :class="deltaTone(row.deltaDays)" dir="ltr">{{ formatDelta(row.deltaDays) }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>
    </div>
</template>
