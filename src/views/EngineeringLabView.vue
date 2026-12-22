<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import PageHeader from '../components/ui/PageHeader.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import { loadLabLesson, loadLabManifest, loadScenario, loadScenarioManifest } from '../services/engineeringLabContent'
import { isLabPreviewEnabled, visibleModules } from '../services/labExpressions'
import { lexKey } from '../services/evidenceBridge'
import { labNumber } from '../services/labLocale'
import { useLocale } from '../services/locale'
import { useEngineeringLabStore, LAB_STEPS } from '../stores/engineeringLab'
import { useLabAnswerHistoryStore } from '../stores/labAnswerHistory'
import { useLearningEvidenceStore } from '../stores/learningEvidence'

import { LAB_TRACK_IDS } from '../types/engineeringLab'

import type { LabLesson, LabModuleManifest, LabScenarioManifestEntry, LabTrackId } from '../types/engineeringLab'

const { t, isPersian } = useLocale()
const n = (value: number) => labNumber(value, isPersian.value)
const lab = useEngineeringLabStore()
const labAnswerHistory = useLabAnswerHistoryStore()
const ledger = useLearningEvidenceStore()

const preview = isLabPreviewEnabled()
const status = ref<'loading' | 'ready' | 'error'>('loading')
const modules = ref<LabModuleManifest[]>([])
const lessons = ref<Record<string, LabLesson>>({})
const scenarios = ref<LabScenarioManifestEntry[]>([])
const interviews = ref<LabScenarioManifestEntry[]>([])
const scenarioSteps = ref<Record<string, number>>({})

async function load() {
    status.value = 'loading'

    try {
        modules.value = visibleModules(await loadLabManifest(), preview)

        const loaded = await Promise.all(modules.value.map(module => loadLabLesson(module).then(lesson => [module.id, lesson] as const)))

        lessons.value = Object.fromEntries(loaded)

        /* Scenarios are optional content: a failure there must not blank the whole page. */
        try {
            const all = await loadScenarioManifest()
            const visible = (entry: LabScenarioManifestEntry) => entry.status === 'live' || preview

            scenarios.value = all.filter(entry => !!entry.file && (entry.kind ?? 'simulation') === 'simulation' && visible(entry))
            /* Interviews keep their planned entries: the eight types are the roadmap, shown as
             * unwritten rather than hidden, so the list does not look arbitrarily short. */
            interviews.value = all.filter(entry => entry.kind === 'interview' && (visible(entry) || !entry.file))

            const withFiles = [...scenarios.value, ...interviews.value.filter(entry => !!entry.file)]
            const counts = await Promise.all(withFiles.map(async entry => [entry.id, (await loadScenario(entry)).steps.length] as const))

            scenarioSteps.value = Object.fromEntries(counts)
        } catch {
            scenarios.value = []
            interviews.value = []
        }

        status.value = 'ready'
    } catch {
        status.value = 'error'
    }
}

onMounted(load)

/* Evidence-derived: expressions the learner has produced independently (never "lesson completed"). */
function independentCount(moduleId: string): { done: number; total: number } {
    const teach = lessons.value[moduleId]?.teach ?? []
    const done = teach.filter(expression => ledger.summaryFor(lexKey(expression.english))?.stages.produced.satisfied).length

    return { done, total: teach.length }
}

const nextModule = computed(() => {
    const last = lab.state.last
    const resumed = last ? modules.value.find(module => module.id === last.moduleId) : undefined

    if (resumed) return { module: resumed, resuming: true }

    const fresh = modules.value.find(module => lab.stepsDone(module.id).length === 0) ?? modules.value[0]

    return fresh ? { module: fresh, resuming: false } : null
})

/* Only tracks that actually have content are shown — an empty heading is not a feature. */
const tracks = computed(() =>
    LAB_TRACK_IDS
        .map((id: LabTrackId) => ({ id, modules: modules.value.filter(module => module.track === id) }))
        .filter(track => track.modules.length > 0),
)

/**
 * Simulation progress is evidence-shaped too: goals reached unaided, not steps clicked through.
 * Before a first attempt there is nothing to report, so the row says how long it is instead of
 * repeating the section's own description under every item.
 */
function scenarioProgressLabel(id: string): string {
    const state = lab.scenarioState(id)
    const total = scenarioSteps.value[id] ?? 0

    if (!state) return total ? t('lab.sc.steps', { n: n(total) }) : ''

    return t('lab.sc.doneSummary', { met: n(state.metSteps.length), total: n(total) })
}

const title = (module: LabModuleManifest) => (isPersian.value ? module.titlePersian : module.title)
</script>

<template>
    <div class="mx-auto max-w-3xl space-y-6">
        <PageHeader :title="t('lab.title')" :eyebrow="t('lab.eyebrow')" :description="t('lab.subtitle')" />

        <p v-if="preview" class="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" role="note">{{ t('lab.preview') }}</p>

        <StateBlock v-if="status === 'loading'" kind="loading" :title="t('lab.title')" />
        <StateBlock v-else-if="status === 'error'" kind="error" :title="t('lab.loadError')" :action-label="t('lab.retry')" @action="load" />
        <StateBlock v-else-if="!modules.length && !scenarios.length && !interviews.length" kind="empty" :title="t('lab.empty')" />

        <template v-else>

            <section v-if="nextModule" class="surface p-5" aria-labelledby="lab-next">
                <p id="lab-next" class="eyebrow">{{ t('lab.nextStep') }}</p>
                <h2 class="mt-1 text-xl font-semibold text-gray-900">{{ title(nextModule.module) }}</h2>
                <RouterLink :to="`/engineering-lab/${nextModule.module.id}`" class="btn-primary btn-lg mt-4 inline-flex">
                    {{ nextModule.resuming ? t('lab.resume') : t('lab.start') }}
                </RouterLink>
            </section>

            <section v-for="track in tracks" :key="track.id" :aria-labelledby="`lab-track-${track.id}`">
                <h2 :id="`lab-track-${track.id}`" class="text-lg font-semibold text-gray-900">{{ t(`lab.track.${track.id}`) }}</h2>
                <ul class="mt-3 divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
                    <li v-for="module in track.modules" :key="module.id">
                        <RouterLink :to="`/engineering-lab/${module.id}`" class="flex min-h-16 items-center justify-between gap-4 px-4 py-3 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
                            <span class="min-w-0">
                                <span class="block font-medium text-gray-900">{{ title(module) }}</span>
                                <span class="block text-xs text-gray-500">
                                    {{ t('lab.progress', { done: n(independentCount(module.id).done), total: n(independentCount(module.id).total) }) }}
                                    ·
                                    {{ t('lab.stepsDone', { done: n(lab.stepsDone(module.id).length), total: n(LAB_STEPS.length) }) }}
                                </span>
                            </span>
                            <span class="text-gray-400" aria-hidden="true">{{ isPersian ? '‹' : '›' }}</span>
                        </RouterLink>
                    </li>
                </ul>
            </section>

            <section aria-labelledby="lab-profile">
                <h2 id="lab-profile" class="text-lg font-semibold text-gray-900">{{ t('lab.pr.heading') }}</h2>
                <p class="mt-1 text-sm text-gray-600">{{ t('lab.pr.intro') }}</p>
                <RouterLink to="/engineering-lab/profile" class="mt-3 flex min-h-16 items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white px-4 py-3 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
                    <span class="font-medium text-gray-900">{{ t('lab.pr.heading') }}</span>
                    <span class="text-gray-400" aria-hidden="true">{{ isPersian ? '‹' : '›' }}</span>
                </RouterLink>
            </section>

            <section aria-labelledby="lab-daily">
                <h2 id="lab-daily" class="text-lg font-semibold text-gray-900">{{ t('lab.daily.heading') }}</h2>
                <p class="mt-1 text-sm text-gray-600">{{ t('lab.daily.intro') }}</p>
                <RouterLink to="/engineering-lab/daily" class="mt-3 flex min-h-16 items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white px-4 py-3 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
                    <span class="font-medium text-gray-900">{{ t('lab.daily.today') }}</span>
                    <span class="text-gray-400" aria-hidden="true">{{ isPersian ? '‹' : '›' }}</span>
                </RouterLink>
            </section>

            <section aria-labelledby="lab-attempts">
                <h2 id="lab-attempts" class="text-lg font-semibold text-gray-900">{{ t('lab.attempts.heading') }}</h2>
                <p class="mt-1 text-sm text-gray-600">{{ t('lab.attempts.intro') }}</p>
                <RouterLink to="/engineering-lab/attempts" class="mt-3 flex min-h-16 items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white px-4 py-3 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
                    <span class="font-medium text-gray-900">{{ t('lab.attempts.heading') }}</span>
                    <span v-if="labAnswerHistory.allSubmissions().length" class="text-xs text-gray-500">{{ t('lab.attempts.count', { n: n(labAnswerHistory.allSubmissions().length) }) }}</span>
                    <span class="text-gray-400" aria-hidden="true">{{ isPersian ? '‹' : '›' }}</span>
                </RouterLink>
            </section>

            <section v-if="interviews.length" aria-labelledby="lab-interviews">
                <h2 id="lab-interviews" class="text-lg font-semibold text-gray-900">{{ t('lab.iv.heading') }}</h2>
                <p class="mt-1 text-sm text-gray-600">{{ t('lab.iv.intro') }}</p>
                <ul class="mt-3 divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
                    <li v-for="entry in interviews" :key="entry.id">
                        <RouterLink
                            v-if="entry.file"
                            :to="`/engineering-lab/scenario/${entry.id}`"
                            class="flex min-h-16 items-center justify-between gap-4 px-4 py-3 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30"
                        >
                            <span class="min-w-0">
                                <span class="block font-medium text-gray-900">{{ isPersian ? entry.titlePersian : entry.title }}</span>
                                <span class="block text-xs text-gray-500">{{ scenarioProgressLabel(entry.id) }}</span>
                            </span>
                            <span class="text-gray-400" aria-hidden="true">{{ isPersian ? '‹' : '›' }}</span>
                        </RouterLink>
                        <div v-else class="flex min-h-16 items-center justify-between gap-4 px-4 py-3">
                            <span class="font-medium text-gray-400">{{ isPersian ? entry.titlePersian : entry.title }}</span>
                            <span class="text-xs text-gray-400">{{ t('lab.iv.planned') }}</span>
                        </div>
                    </li>
                </ul>
            </section>

            <section aria-labelledby="lab-workshop">
                <h2 id="lab-workshop" class="text-lg font-semibold text-gray-900">{{ t('lab.pw.heading') }}</h2>
                <p class="mt-1 text-sm text-gray-600">{{ t('lab.pw.intro') }}</p>
                <RouterLink to="/prompt-workshop" class="mt-3 flex min-h-16 items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white px-4 py-3 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
                    <span class="font-medium text-gray-900">{{ t('lab.pw.heading') }}</span>
                    <span class="text-gray-400" aria-hidden="true">{{ isPersian ? '‹' : '›' }}</span>
                </RouterLink>
            </section>

            <section v-if="scenarios.length" aria-labelledby="lab-scenarios">
                <h2 id="lab-scenarios" class="text-lg font-semibold text-gray-900">{{ t('lab.sc.heading') }}</h2>
                <p class="mt-1 text-sm text-gray-600">{{ t('lab.sc.intro') }}</p>
                <ul class="mt-3 divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
                    <li v-for="entry in scenarios" :key="entry.id">
                        <RouterLink :to="`/engineering-lab/scenario/${entry.id}`" class="flex min-h-16 items-center justify-between gap-4 px-4 py-3 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30">
                            <span class="min-w-0">
                                <span class="block font-medium text-gray-900">{{ isPersian ? entry.titlePersian : entry.title }}</span>
                                <span class="block text-xs text-gray-500">{{ scenarioProgressLabel(entry.id) }}</span>
                            </span>
                            <span class="text-gray-400" aria-hidden="true">{{ isPersian ? '‹' : '›' }}</span>
                        </RouterLink>
                    </li>
                </ul>
            </section>

        </template>
    </div>
</template>
