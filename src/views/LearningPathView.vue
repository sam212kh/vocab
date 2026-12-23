<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import PageHeader from '../components/ui/PageHeader.vue'
import RoadmapTimeline from '../components/journey/RoadmapTimeline.vue'
import { buildRoadmap, currentRoadmapStage } from '../services/roadmap'
import { loadManifest, loadLesson } from '../services/vocabulary'
import type { CourseManifest, Word } from '../types/vocabulary'
import { useJourneyStore } from '../stores/journey'
import { useSkillProfileStore } from '../stores/skillProfile'
import { useWordProgressStore } from '../stores/wordProgress'
import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { PLACEMENT_SKILLS } from '../services/placementSummary'
import { useLocale } from '../services/locale'
import { loadGrammarManifest } from '../services/grammarContent'
import { nextGrammarLesson } from '../services/grammarCurriculum'
import { useGrammarProgressStore } from '../stores/grammarProgress'
import { loadSpeakingManifest } from '../services/speakingContent'
import { useSpeakingProgressStore } from '../stores/speakingProgress'
import { loadWritingManifest } from '../services/writingContent'
import { useWritingHistoryStore } from '../stores/writingHistory'
import { loadReadingManifest } from '../services/readingContent'
import { loadListeningManifest } from '../services/listeningContent'
import { useContentProgressStore } from '../stores/contentProgress'
import { guidedStepStatuses, lessonComplete } from '../services/guidedLearning'
import { SKILL_NAMES } from '../types/skillProfile'
import type { CefrLevel } from '../types/cefr'
import { buildPersonalizedPath } from '../services/personalizedPath'
import type { CandidateLevel, PathCandidate } from '../services/personalizedPath'

/** Levels a learner can actually choose to start from — excludes C2, which has no course or assessment content anywhere (Stage 8 §8). */
const SELECTABLE_START_LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1']

const CEFR_SINGLE: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

/** Map a manifest CEFR tag (single or range) to a single band, or 'unknown' — never a guessed A1. */
function bandOf(label: string | undefined): CandidateLevel {
    const first = label?.split('-')[0]?.trim().toUpperCase()
    return (CEFR_SINGLE as string[]).includes(first ?? '') ? (first as CefrLevel) : 'unknown'
}

const router = useRouter()
const journeyStore = useJourneyStore()
const skillProfileStore = useSkillProfileStore()
const wordProgressStore = useWordProgressStore()
const evidenceStore = useLearningEvidenceStore()
const { t } = useLocale()
const grammarProgressStore = useGrammarProgressStore()
const speakingProgressStore = useSpeakingProgressStore()
const writingHistoryStore = useWritingHistoryStore()
const contentProgressStore = useContentProgressStore()
const pathStart = ref<CefrLevel>('A1')

const courses = ref<CourseManifest[]>([])
const grammarManifest = ref<Awaited<ReturnType<typeof loadGrammarManifest>> | null>(null)
const speakingManifest = ref<Awaited<ReturnType<typeof loadSpeakingManifest>> | null>(null)
const writingManifest = ref<Awaited<ReturnType<typeof loadWritingManifest>> | null>(null)
const readingManifest = ref<Awaited<ReturnType<typeof loadReadingManifest>> | null>(null)
const listeningManifest = ref<Awaited<ReturnType<typeof loadListeningManifest>> | null>(null)
/** `${courseId}:${lessonId}` → that lesson's words, loaded via the same cached loadLesson() CourseView.vue uses. */
const lessonWordsByKey = ref<Record<string, Word[]>>({})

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
    try {
        speakingManifest.value = await loadSpeakingManifest()
    } catch {
        speakingManifest.value = null
    }
    try {
        writingManifest.value = await loadWritingManifest()
    } catch {
        writingManifest.value = null
    }
    try {
        readingManifest.value = await loadReadingManifest()
    } catch {
        readingManifest.value = null
    }
    try {
        listeningManifest.value = await loadListeningManifest()
    } catch {
        listeningManifest.value = null
    }
    const entries = await Promise.all(courses.value.flatMap(course => course.lessons.map(async lesson => {
        try {
            return [`${course.id}:${lesson.id}`, await loadLesson(lesson)] as const
        } catch {
            return [`${course.id}:${lesson.id}`, []] as const
        }
    })))
    lessonWordsByKey.value = Object.fromEntries(entries)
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

/**
 * Real completion signal reused from CourseView.vue's own logic (same
 * guidedStepStatuses/lessonComplete call), not a new scoring model —
 * fixes Stage 8 §8 item 9 (completed lessons were previously always
 * re-shown as new because this view hardcoded empty arrays here).
 */
const completedVocabLessonIds = computed(() => {
    const ids: string[] = []
    for (const course of courses.value) {
        for (const lesson of course.lessons) {
            const words = lessonWordsByKey.value[`${course.id}:${lesson.id}`] ?? []
            if (!words.length) continue
            const statuses = guidedStepStatuses(
                words,
                wordProgressStore.progress.filter(item => item.courseId === course.id && item.lessonId === lesson.id),
                key => evidenceStore.summaryFor(key),
            )
            if (lessonComplete(statuses)) ids.push(`vocab:${course.id}:${lesson.id}`)
        }
    }
    return ids
})

/** Grammar topics the existing SM-2 tracker already calls 'mastered' — same signal GrammarView uses, not a new one. */
const masteredGrammarTopicIds = computed(() => grammarProgressStore.progress
    .filter(item => item.status === 'mastered')
    .map(item => `grammar:${item.topicId}`))

/** Speaking topics GuidedSpeakingView already marks completedAt on — same signal it shows as a completed badge (Stage 8.1 §8). */
const completedSpeakingTopicIds = computed(() => (speakingManifest.value?.topics ?? [])
    .filter(topic => speakingProgressStore.forTopic(topic.id)?.completedAt)
    .map(topic => `speaking:${topic.id}`))

/**
 * A writing prompt counts as done once it has a real AI-evaluated submission
 * — never on a draft or a failed/pending attempt (Stage 9 Final §7). This is
 * path-progress only (lets the slot stop being "next"), the same role
 * completedSpeakingTopicIds plays above; it is NOT the independent/assisted
 * evidence distinction, which stays owned by writingEvidence.ts untouched.
 */
const completedWritingPromptIds = computed(() => (writingManifest.value?.prompts ?? [])
    .filter(prompt => writingHistoryStore.getSubmissionsForPrompt(prompt.id).some(submission => submission.evaluations.length > 0))
    .map(prompt => `writing:${prompt.id}`))

/** A passage/activity is done once contentProgress has actually seen it through to 'completed' — never merely opened (Stage 9 Final §7). */
const completedReadingPassageIds = computed(() => (readingManifest.value?.passages ?? [])
    .filter(passage => contentProgressStore.statusFor('reading', passage.id) === 'completed')
    .map(passage => `reading:${passage.id}`))
const completedListeningActivityIds = computed(() => (listeningManifest.value?.activities ?? [])
    .filter(activity => contentProgressStore.statusFor('listening', activity.id) === 'completed')
    .map(activity => `listening:${activity.id}`))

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
    if (speakingManifest.value) {
        for (const topic of speakingManifest.value.topics) candidates.push({
            id: `speaking:${topic.id}`,
            skill: 'speaking' as const,
            level: bandOf(topic.cefrLevel),
            title: topic.title,
            route: '/guided-speaking',
        })
    }
    if (writingManifest.value) {
        for (const prompt of writingManifest.value.prompts) candidates.push({
            id: `writing:${prompt.id}`,
            skill: 'writing' as const,
            level: bandOf(prompt.cefrLevel),
            title: prompt.title,
            route: '/writing',
        })
    }
    if (readingManifest.value) {
        for (const passage of readingManifest.value.passages) candidates.push({
            id: `reading:${passage.id}`,
            skill: 'reading' as const,
            level: bandOf(passage.cefrLevel),
            title: passage.title,
            route: '/reading',
        })
    }
    if (listeningManifest.value) {
        for (const activity of listeningManifest.value.activities) candidates.push({
            id: `listening:${activity.id}`,
            skill: 'listening' as const,
            level: bandOf(activity.cefrLevel),
            title: activity.title,
            route: '/listening',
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
        completedIds: [
            ...completedVocabLessonIds.value,
            ...completedSpeakingTopicIds.value,
            ...completedWritingPromptIds.value,
            ...completedReadingPassageIds.value,
            ...completedListeningActivityIds.value,
        ],
        masteredIds: masteredGrammarTopicIds.value,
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
                <p class="label">{{ t('roadmap.learningStartLabel') }}</p>
                <h2 id="learning-start-title" class="mt-1 text-lg font-semibold text-gray-900">{{ t('roadmap.learningStartHeading') }}</h2>
                <p class="mt-1 text-sm text-gray-500">{{ t('roadmap.learningStartNote') }}</p>
            </div>
            <div class="flex flex-wrap gap-2">
                <button type="button" class="btn-secondary" @click="chooseStart('recommended', recommendedStart)">{{ t('roadmap.recommendedStart', { level: recommendedStart }) }}</button>
                <button type="button" class="btn-secondary" @click="chooseStart('beginner', 'A1')">{{ t('roadmap.beginnerStart') }}</button>
                <label class="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm">
                    <span>{{ t('roadmap.chooseLevel') }}</span>
                    <select class="field min-h-10 py-1" :value="skillProfileStore.profile.learningStart?.level ?? pathStart" @change="chooseStart('manual', ($event.target as HTMLSelectElement).value as CefrLevel)">
                        <option v-for="level in SELECTABLE_START_LEVELS" :key="level" :value="level">{{ level }}</option>
                    </select>
                </label>
            </div>
        </section>

        <section class="space-y-3" :aria-label="t('roadmap.personalizedSkillPaths')">
            <div v-for="skill in SKILL_NAMES" :key="skill" class="surface p-5">
                <div class="flex items-center justify-between gap-3">
                    <div>
                        <p class="label">{{ t(`roadmap.skill.${skill}`) }}</p>
                        <p class="text-sm text-gray-500">{{ t('roadmap.assessedCurrent', { assessed: skillProfileStore.profile.skills[skill].assessed?.level ?? t('roadmap.notAssessed'), current: skillProfileStore.profile.skills[skill].current?.level ?? t('roadmap.evidencePending') }) }}</p>
                    </div>
                    <RouterLink v-if="personalizedPath.next.find(item => item.skill === skill)" :to="personalizedPath.next.find(item => item.skill === skill)!.route" class="btn-primary">{{ t('roadmap.continue') }}</RouterLink>
                </div>
                <p v-if="!personalizedPath.bySkill[skill].length" class="mt-3 text-sm text-gray-500">{{ t('learningPath.noMappedContent') }}</p>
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
