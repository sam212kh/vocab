<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import PageHeader from '../components/ui/PageHeader.vue'
import RoadmapTimeline from '../components/journey/RoadmapTimeline.vue'
import { buildRoadmap, currentRoadmapStage } from '../services/roadmap'
import { loadManifest } from '../services/vocabulary'
import type { CourseManifest } from '../types/vocabulary'
import { useJourneyStore } from '../stores/journey'
import { useSkillProfileStore } from '../stores/skillProfile'
import { PLACEMENT_SKILLS } from '../services/placementSummary'
import { useLocale } from '../services/locale'
import { loadGrammarManifest } from '../services/grammarContent'
import { nextGrammarLesson } from '../services/grammarCurriculum'
import { useGrammarProgressStore } from '../stores/grammarProgress'
import { SKILL_NAMES } from '../types/skillProfile'
import type { CefrLevel } from '../types/cefr'
import { buildPersonalizedPath } from '../services/personalizedPath'
import type { CandidateLevel, PathCandidate } from '../services/personalizedPath'

const CEFR_SINGLE: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

/** Map a manifest CEFR tag (single or range) to a single band, or 'unknown' — never a guessed A1. */
function bandOf(label: string | undefined): CandidateLevel {
    const first = label?.split('-')[0]?.trim().toUpperCase()
    return (CEFR_SINGLE as string[]).includes(first ?? '') ? (first as CefrLevel) : 'unknown'
}

const router = useRouter()
const journeyStore = useJourneyStore()
const skillProfileStore = useSkillProfileStore()
const { t } = useLocale()
const grammarProgressStore = useGrammarProgressStore()
const pathStart = ref<CefrLevel>('A1')

const courses = ref<CourseManifest[]>([])
const grammarManifest = ref<Awaited<ReturnType<typeof loadGrammarManifest>> | null>(null)

onMounted(async () => {
    try {
        courses.value = (await loadManifest()).courses
    } catch {
        courses.value = []
    }
    try {
        grammarManifest.value = await loadGrammarManifest()
    } catch {
        grammarManifest.value = null
    }
})

const nextGrammar = computed(() => grammarManifest.value
    ? nextGrammarLesson(grammarManifest.value, grammarProgressStore.progress, skillProfileStore.profile)
    : undefined)

/*
 * Same availableSources set journeyContent.ts actually produces today
 * (vocabulary, grammar, real-life, career, conversation) — 'advanced-content'
 * is never added anywhere in the codebase, so the final roadmap stage is
 * genuinely, permanently content-pending right now. See
 * docs/PHASE11_CURRICULUM_MAP.md §1 for why this isn't faked here.
 */
const roadmap = computed(() =>
    buildRoadmap({
        evidence: journeyStore.evidence,
        completedJourneys: journeyStore.completedJourneyCount,
        availableSources: ['vocabulary', 'grammar', 'real-life', 'career', 'conversation'],
    })
)

const currentStage = computed(() => currentRoadmapStage(roadmap.value))

/*
 * Read-only CEFR view built directly from the real manifests' own cefrLevel
 * fields — not a new content model. Vocabulary courses outside Oxford carry
 * no CEFR tag at all, so they're intentionally left out of this table
 * rather than guessed at (docs/PHASE11_CURRICULUM_MAP.md §2).
 */
const CEFR_BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const

const oxfordCourses = computed(() => courses.value.filter(course => course.id.startsWith('oxford-')))
const guidedCourse = computed(() => courses.value.find(course => course.id === 'oxford-elementary') ?? courses.value[0] ?? null)

const recommendedStart = computed<CefrLevel>(() => skillProfileStore.profile.assessedOverall?.level ?? skillProfileStore.profile.skills.grammar.assessed?.level ?? 'A1')

const personalizedPath = computed(() => {
    const candidates: PathCandidate[] = courses.value.flatMap(course => course.lessons.map(lesson => ({
        id: `vocab:${course.id}:${lesson.id}`,
        skill: 'vocabulary' as const,
        // No per-lesson CEFR tag exists yet → 'unknown', NEVER a false A1 (P0-3).
        level: bandOf(lesson.cefrLevel ?? course.cefrLevel),
        title: lesson.title,
        route: `/courses/${course.id}/lessons/${lesson.id}`,
    })))
    if (grammarManifest.value) {
        for (const topic of grammarManifest.value.topics) candidates.push({
            id: `grammar:${topic.id}`,
            skill: 'grammar' as const,
            level: bandOf(topic.cefrLevel),
            title: topic.title,
            route: '/grammar',
        })
    }
    const selected = skillProfileStore.profile.learningStart ?? { level: pathStart.value, mode: 'manual' as const, chosenAt: Date.now() }
    return buildPersonalizedPath({
        learningStart: selected,
        skills: SKILL_NAMES.map(skill => ({
            skill,
            assessedLevel: skillProfileStore.profile.skills[skill].assessed?.level,
            currentLevel: skillProfileStore.profile.skills[skill].current?.level,
            weaknesses: skillProfileStore.profile.skills[skill].weaknesses,
        })),
        candidates,
        completedIds: [],
        masteredIds: [],
    })
})

function chooseStart(mode: 'recommended' | 'beginner' | 'manual', level: CefrLevel) {
    pathStart.value = level
    skillProfileStore.setLearningStart({ level, mode, chosenAt: Date.now() })
}

function bandsOf(label: string | undefined): string[] {
    if (!label) return []
    const indexes = label.split('-').map(part => CEFR_BANDS.indexOf(part.trim().toUpperCase() as typeof CEFR_BANDS[number]))
    if (indexes.some(index => index < 0)) return []
    return CEFR_BANDS.slice(Math.min(...indexes), Math.max(...indexes) + 1)
}
</script>

<template>
    <div class="mx-auto max-w-3xl space-y-8">
        <PageHeader
            :eyebrow="t('roadmap.eyebrow')"
            :title="t('roadmap.title')"
            :description="t('roadmap.description')"
            serif
        >
            <div class="flex flex-wrap gap-2">
                <button type="button" class="btn-primary" @click="router.push(guidedCourse ? `/courses/${guidedCourse.id}/lessons/${guidedCourse.lessons[0]?.id}` : '/lessons')">{{ t('roadmap.continueLearning') }}</button>
                <button type="button" class="btn-secondary" @click="router.push('/daily-journey')">{{ t('roadmap.startJourney') }}</button>
            </div>
        </PageHeader>

        <section class="surface space-y-4 p-5 sm:p-6" aria-labelledby="learning-start-title">
            <div>
                <p class="label">Learning start</p>
                <h2 id="learning-start-title" class="mt-1 text-lg font-semibold text-gray-900">Choose where your path begins</h2>
                <p class="mt-1 text-sm text-gray-500">This choice never changes your assessment history or current skill evidence.</p>
            </div>
            <div class="flex flex-wrap gap-2">
                <button type="button" class="btn-secondary" @click="chooseStart('recommended', recommendedStart)">{{ t('roadmap.recommendedStart', { level: recommendedStart }) }}</button>
                <button type="button" class="btn-secondary" @click="chooseStart('beginner', 'A1')">Start from beginner (A1)</button>
                <label class="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm">
                    <span>Choose level</span>
                    <select class="field min-h-10 py-1" :value="skillProfileStore.profile.learningStart?.level ?? pathStart" @change="chooseStart('manual', ($event.target as HTMLSelectElement).value as CefrLevel)">
                        <option v-for="level in CEFR_BANDS" :key="level" :value="level">{{ level }}</option>
                    </select>
                </label>
            </div>
        </section>

        <section class="space-y-3" aria-label="Personalized skill paths">
            <div v-for="skill in SKILL_NAMES" :key="skill" class="surface p-5">
                <div class="flex items-center justify-between gap-3">
                    <div>
                        <p class="label">{{ t(`roadmap.skill.${skill}`) }}</p>
                        <p class="text-sm text-gray-500">{{ t('roadmap.assessedCurrent', { assessed: skillProfileStore.profile.skills[skill].assessed?.level ?? t('roadmap.notAssessed'), current: skillProfileStore.profile.skills[skill].current?.level ?? t('roadmap.evidencePending') }) }}</p>
                    </div>
                    <RouterLink v-if="personalizedPath.next.find(item => item.skill === skill)" :to="personalizedPath.next.find(item => item.skill === skill)!.route" class="btn-primary">Continue</RouterLink>
                </div>
                <p v-if="!personalizedPath.bySkill[skill].length" class="mt-3 text-sm text-gray-500">No mapped content yet; evidence remains unassessed.</p>
                <ul v-else class="mt-3 space-y-2">
                    <li v-for="item in personalizedPath.bySkill[skill].slice(0, 4)" :key="item.id" class="flex items-center justify-between gap-3 rounded-lg bg-gray-50 px-3 py-2 text-sm">
                        <span>{{ item.title }}</span><span class="chip">{{ t('roadmap.levelStatus', { level: item.level, status: t(`roadmap.status.${item.status}`) }) }}</span>
                    </li>
                </ul>
            </div>
        </section>

        <section :aria-label="t('roadmap.thematic')">
            <RoadmapTimeline :roadmap="roadmap" :current-stage="currentStage" />
        </section>

        <section v-if="guidedCourse" class="surface p-5 sm:p-6" :aria-label="t('roadmap.guidedCurriculum')">
            <p class="label">{{ t('roadmap.guidedCurriculum') }}</p>
            <h2 class="mt-1 text-lg font-semibold text-gray-900">{{ guidedCourse.title }}</h2>
            <p class="mt-1 text-sm text-gray-500">{{ t('roadmap.guidedDescription') }}</p>
            <RouterLink :to="`/courses/${guidedCourse.id}`" class="btn-secondary mt-4">{{ t('roadmap.openLessons') }}</RouterLink>
        </section>

        <section v-if="nextGrammar" class="surface border-practice-200 bg-practice-50 p-5 sm:p-6" :aria-label="t('roadmap.grammarNext')">
            <p class="label">{{ t('roadmap.grammarNext') }}</p>
            <h2 class="mt-1 text-lg font-semibold text-gray-900">{{ nextGrammar.title }}</h2>
            <p class="mt-1 text-sm text-gray-600">{{ t('roadmap.grammarReason') }}</p>
            <button type="button" class="btn-primary mt-4" @click="router.push('/grammar')">{{ t('roadmap.openGrammar') }}</button>
        </section>

        <section class="surface p-5 sm:p-6" :aria-label="t('roadmap.cefrView')">
            <h2 class="text-lg font-semibold text-gray-900">{{ t('roadmap.cefrView') }}</h2>
            <p class="mt-1 text-sm text-gray-500">
                {{ t('roadmap.cefrDescription') }}
            </p>

            <div class="mt-4 space-y-3">
                <div v-for="course in oxfordCourses" :key="course.id" class="flex items-center justify-between gap-3 rounded-xl border border-gray-100 p-3">
                    <div class="min-w-0 flex-1">
                        <p class="truncate font-medium text-gray-900">{{ course.title }}</p>
                        <p class="text-xs text-gray-400">{{ t('roadmap.lessons', { count: String(course.lessons.length) }) }}</p>
                    </div>
                    <div class="flex shrink-0 gap-1">
                        <span
                            v-for="band in CEFR_BANDS"
                            :key="band"
                            class="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold"
                            :class="bandsOf(course.cefrLevel).includes(band) ? 'bg-accent text-white' : 'bg-gray-100 text-gray-300'"
                        >{{ band }}</span>
                    </div>
                </div>
            </div>

            <div class="mt-4 border-t border-gray-100 pt-4">
                <p class="label">{{ t('roadmap.verifiedLevels') }}</p>
                <div class="mt-2 flex flex-wrap gap-2">
                    <span v-for="skill in PLACEMENT_SKILLS" :key="skill" class="chip" aria-pressed="true">
                        {{ t(`roadmap.skill.${skill}`) }}: {{ skillProfileStore.profile.skills[skill].current?.level ?? t('roadmap.notAssessed') }}
                    </span>
                </div>
                <button
                    v-if="!PLACEMENT_SKILLS.some(skill => skillProfileStore.profile.skills[skill].current?.source === 'verified')"
                    type="button"
                    class="btn-secondary mt-3"
                    @click="router.push('/placement')"
                >
                    {{ t('roadmap.placement') }}
                </button>
            </div>
        </section>
    </div>
</template>
