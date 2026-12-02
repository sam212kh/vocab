<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import PageHeader from '../components/ui/PageHeader.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import { loadLabLesson, loadLabManifest } from '../services/engineeringLabContent'
import { isLabPreviewEnabled, visibleModules } from '../services/labExpressions'
import { lexKey } from '../services/evidenceBridge'
import { useLocale } from '../services/locale'
import { useEngineeringLabStore, LAB_STEPS } from '../stores/engineeringLab'
import { useLearningEvidenceStore } from '../stores/learningEvidence'

import { LAB_TRACK_IDS } from '../types/engineeringLab'

import type { LabLesson, LabModuleManifest, LabTrackId } from '../types/engineeringLab'

const { t, isPersian } = useLocale()
const lab = useEngineeringLabStore()
const ledger = useLearningEvidenceStore()

const preview = isLabPreviewEnabled()
const status = ref<'loading' | 'ready' | 'error'>('loading')
const modules = ref<LabModuleManifest[]>([])
const lessons = ref<Record<string, LabLesson>>({})

async function load() {
    status.value = 'loading'

    try {
        modules.value = visibleModules(await loadLabManifest(), preview)

        const loaded = await Promise.all(modules.value.map(module => loadLabLesson(module).then(lesson => [module.id, lesson] as const)))

        lessons.value = Object.fromEntries(loaded)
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

const title = (module: LabModuleManifest) => (isPersian.value ? module.titlePersian : module.title)
</script>

<template>
    <div class="mx-auto max-w-3xl space-y-6">
        <PageHeader :title="t('lab.title')" :eyebrow="t('lab.eyebrow')" :description="t('lab.subtitle')" />

        <p v-if="preview" class="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" role="note">{{ t('lab.preview') }}</p>

        <StateBlock v-if="status === 'loading'" kind="loading" :title="t('lab.title')" />
        <StateBlock v-else-if="status === 'error'" kind="error" :title="t('lab.loadError')" :action-label="t('lab.retry')" @action="load" />
        <StateBlock v-else-if="!modules.length" kind="empty" :title="t('lab.empty')" />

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
                                    {{ t('lab.progress', { done: independentCount(module.id).done, total: independentCount(module.id).total }) }}
                                    ·
                                    {{ t('lab.stepsDone', { done: lab.stepsDone(module.id).length, total: LAB_STEPS.length }) }}
                                </span>
                            </span>
                            <span class="text-gray-400" aria-hidden="true">{{ isPersian ? '‹' : '›' }}</span>
                        </RouterLink>
                    </li>
                </ul>
            </section>

        </template>
    </div>
</template>
