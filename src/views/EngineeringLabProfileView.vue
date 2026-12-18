<script setup lang="ts">
import { computed, ref } from 'vue'

import StateBlock from '../components/ui/StateBlock.vue'
import SpeechButton from '../components/ui/SpeechButton.vue'
import {
    loadDailyManifest,
    loadLabLesson,
    loadLabManifest,
    loadPromptManifest,
    loadScenario,
    loadScenarioManifest,
} from '../services/engineeringLabContent'
import { isLabPreviewEnabled } from '../services/labExpressions'
import { labNumber } from '../services/labLocale'
import { buildLabProfile, conceptProfiles, emptySources, profileCoverage } from '../services/labProfile'
import { useLocale } from '../services/locale'
import { LAB_UNDERSTANDING_LEVELS } from '../types/engineeringLab'
import { useLearningEvidenceStore } from '../stores/learningEvidence'

import type { LabConceptProfile, LabProfileDimension, LabProfileSources } from '../services/labProfile'

const { t, isPersian } = useLocale()
const n = (value: number) => labNumber(value, isPersian.value)
const ledger = useLearningEvidenceStore()

const status = ref<'loading' | 'ready' | 'error'>('loading')
const dimensions = ref<LabProfileDimension[]>([])
const concepts = ref<LabConceptProfile[]>([])
const coverage = ref({ assessed: 0, available: 0 })

async function load() {
    status.value = 'loading'

    try {
        const preview = isLabPreviewEnabled()
        const sources: LabProfileSources = emptySources()

        /* Each content area is optional: a missing or broken one must not blank the profile,
         * it simply contributes no keys and leaves its dimensions unavailable. */
        const [modules, scenarioEntries, challenges, daily] = await Promise.all([
            loadLabManifest().catch(() => []),
            loadScenarioManifest().catch(() => []),
            loadPromptManifest().catch(() => []),
            loadDailyManifest().catch(() => []),
        ])

        const visible = (entryStatus: string) => entryStatus === 'live' || preview

        sources.lessons = (await Promise.all(
            modules.filter(module => module.file && visible(module.status)).map(module => loadLabLesson(module).catch(() => null)),
        )).filter(lesson => lesson !== null)

        sources.scenarios = (await Promise.all(
            scenarioEntries.filter(entry => entry.file && visible(entry.status)).map(async entry => {
                const scenario = await loadScenario(entry).catch(() => null)

                return scenario ? { entry, scenario } : null
            }),
        )).filter(pair => pair !== null)

        sources.challenges = challenges.filter(entry => entry.file && visible(entry.status))
        sources.daily = daily.filter(entry => entry.file && visible(entry.status))

        const summaryFor = (key: string) => ledger.summaryFor(key)

        dimensions.value = buildLabProfile(sources, summaryFor)
        concepts.value = conceptProfiles(sources, summaryFor).filter(concept => concept.highest !== null)
        coverage.value = profileCoverage(dimensions.value)
        status.value = 'ready'
    } catch {
        status.value = 'error'
    }
}

void load()

const available = computed(() => dimensions.value.filter(dimension => !dimension.unavailable))
const unavailable = computed(() => dimensions.value.filter(dimension => dimension.unavailable))

const statusLabel = (value: string) =>
    value === 'established' ? t('lab.pr.established') : value === 'emerging' ? t('lab.pr.emerging') : t('lab.pr.unknown')

const statusWhy = (value: string) =>
    value === 'established' ? t('lab.pr.establishedWhy') : value === 'emerging' ? t('lab.pr.emergingWhy') : t('lab.pr.unknownWhy')

const statusClass = (value: string) =>
    value === 'established'
        ? 'border-emerald-200 bg-emerald-50'
        : value === 'emerging'
            ? 'border-amber-200 bg-amber-50'
            : 'border-gray-200 bg-white'
</script>

<template>
    <div class="mx-auto flex max-w-3xl flex-col gap-5">
        <RouterLink to="/engineering-lab" class="inline-flex min-h-11 items-center text-sm font-medium text-accent-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
            {{ isPersian ? '→' : '←' }} {{ t('lab.back') }}
        </RouterLink>

        <StateBlock v-if="status === 'loading'" kind="loading" :title="t('lab.pr.heading')" />
        <StateBlock v-else-if="status === 'error'" kind="error" :title="t('lab.loadError')" :action-label="t('lab.retry')" @action="load" />

        <template v-else>
            <header>
                <h1 class="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{{ t('lab.pr.heading') }}</h1>
                <p class="mt-1 text-sm text-gray-600">{{ t('lab.pr.intro') }}</p>
                <p class="mt-2 text-sm font-medium text-gray-700">
                    {{ t('lab.pr.coverage', { assessed: n(coverage.assessed), available: n(coverage.available) }) }}
                </p>
            </header>

            <p class="rounded-xl bg-accent-soft px-4 py-3 text-sm text-gray-800">{{ t('lab.pr.honest') }}</p>

            <p v-if="!coverage.assessed" class="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600" role="note">{{ t('lab.pr.none') }}</p>

            <section aria-labelledby="profile-dimensions">
                <h2 id="profile-dimensions" class="sr-only">{{ t('lab.pr.heading') }}</h2>
                <ul class="space-y-2">
                    <li v-for="dimension in available" :key="dimension.id" class="rounded-2xl border p-4" :class="statusClass(dimension.status)">
                        <div class="flex flex-wrap items-baseline justify-between gap-2">
                            <span class="font-semibold text-gray-900">{{ t(`lab.pr.dim.${dimension.id}`) }}</span>
                            <span class="text-xs font-medium text-gray-700">{{ statusLabel(dimension.status) }}</span>
                        </div>
                        <p class="mt-1 text-sm text-gray-700">{{ statusWhy(dimension.status) }}</p>
                        <p v-if="dimension.touched" class="mt-1 text-xs text-gray-500">
                            {{ t('lab.pr.counts', { demonstrated: n(dimension.demonstrated), touched: n(dimension.touched) }) }}
                        </p>
                    </li>
                </ul>
            </section>

            <!-- named rather than hidden: an empty area is a gap in the content, not in the learner -->
            <section v-if="unavailable.length" aria-labelledby="profile-unavailable">
                <h2 id="profile-unavailable" class="sr-only">{{ t('lab.pr.unavailable') }}</h2>
                <ul class="flex flex-wrap gap-2">
                    <li v-for="dimension in unavailable" :key="dimension.id" class="rounded-full border border-dashed border-gray-300 px-3 py-1 text-xs text-gray-500">
                        {{ t(`lab.pr.dim.${dimension.id}`) }} · {{ t('lab.pr.unavailable') }}
                    </li>
                </ul>
            </section>

            <section aria-labelledby="profile-concepts">
                <h2 id="profile-concepts" class="text-lg font-semibold text-gray-900">{{ t('lab.pr.concepts') }}</h2>
                <p class="mt-1 text-sm text-gray-600">{{ t('lab.pr.conceptsIntro') }}</p>

                <p v-if="!concepts.length" class="mt-3 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">{{ t('lab.pr.noConcepts') }}</p>

                <ul v-else class="mt-3 space-y-2">
                    <li v-for="concept in concepts" :key="concept.id" class="rounded-2xl border border-gray-200 bg-white p-4">
                        <p class="flex items-center gap-1.5 font-medium text-gray-900" dir="ltr" lang="en">
                            {{ concept.term }}
                            <SpeechButton :text="concept.term" lang="en-US" />
                        </p>
                        <p v-if="concept.termPersian" class="fa-text text-sm text-gray-600" lang="fa">{{ concept.termPersian }}</p>
                        <ul class="mt-2 flex flex-wrap gap-2">
                            <li
                                v-for="level in LAB_UNDERSTANDING_LEVELS"
                                :key="level"
                                class="rounded-full px-3 py-1 text-xs"
                                :class="concept.levels[level] ? 'bg-emerald-100 text-emerald-900' : 'bg-gray-100 text-gray-400'"
                            >
                                {{ t(`lab.pr.level.${level}`) }}
                            </li>
                        </ul>
                    </li>
                </ul>
            </section>
        </template>
    </div>
</template>
