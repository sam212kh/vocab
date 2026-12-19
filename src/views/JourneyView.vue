<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { loadContentSnapshot, loadEssentialContentSnapshot } from '../services/journeyContent'
import type { ContentSnapshot } from '../services/journeyContent'
import { planJourney } from '../services/journeyPlanner'
import {
    countsForPerformance,
    evaluatedProductionEvidence,
    performanceEventFor,
    productionEvidence,
    recognitionEvidence,
    retrievalEvidence,
    speakingEvidence,
    stageCountsFrom,
    summarizeSession,
} from '../services/journeyEvidence'
import { buildRoadmap, currentRoadmapStage } from '../services/roadmap'
import { answersMatch } from '../services/textMatch'
import { checkPronunciation } from '../services/pronunciation'
import { evaluateSentence } from '../services/aiClient'
import { resolveExplanationLanguage } from '../services/conversationService'
import { buildSentenceRequest, requestSentenceEvaluation } from '../services/sentenceEvaluation'

import { useJourneyStore } from '../stores/journey'
import { useWordProgressStore } from '../stores/wordProgress'
import { useGrammarProgressStore } from '../stores/grammarProgress'
import { useMistakesStore } from '../stores/mistakes'
import { usePerformanceStore } from '../stores/performance'
import { useSessionSettingsStore } from '../stores/sessionSettings'
import { useAISettingsStore } from '../stores/aiSettings'
import { useEvidenceRecorder } from '../composables/useEvidenceRecorder'
import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { computeIntelligence } from '../services/learningIntelligence'
import { basicTransferCheck, matchedPhrases } from '../services/transfer'
import { lexKey } from '../services/evidenceBridge'
import type { JourneyExtras } from '../services/evidenceBridge'
import { useLearnerProfileStore } from '../stores/learnerProfile'

import { useSpeakingPractice } from '../composables/useSpeakingPractice'
import { useLocale } from '../services/locale'

import ExercisePlayer from '../components/exercise/ExercisePlayer.vue'
import SpeechButton from '../components/ui/SpeechButton.vue'
import WordMeaningsBlock from '../components/learn/WordMeaningsBlock.vue'
import { getMeanings, formatMeaningsInline } from '../services/vocabularyMeanings'
import SentenceFeedback from '../components/journey/SentenceFeedback.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import RoadmapTimeline from '../components/journey/RoadmapTimeline.vue'
import PageHeader from '../components/ui/PageHeader.vue'
import TransferInsight from '../components/journey/TransferInsight.vue'
import StateBlock from '../components/ui/StateBlock.vue'

import { JOURNEY_LENGTH_MINUTES } from '../types/journey'
import type {
    JourneyActivity,
    JourneyLength,
    JourneySummary,
    PlannerInput,
    RetrievalItem,
} from '../types/journey'
import type { ExerciseResult } from '../types/exercise'
import type { SentenceEvaluation } from '../types/sentenceEvaluation'
import type { SynonymSense } from '../types/vocabulary'

const router = useRouter()

const journeyStore = useJourneyStore()
const wordProgressStore = useWordProgressStore()
const grammarProgressStore = useGrammarProgressStore()
const mistakesStore = useMistakesStore()
const performanceStore = usePerformanceStore()
const sessionSettingsStore = useSessionSettingsStore()
const aiSettingsStore = useAISettingsStore()
const evidenceRecorder = useEvidenceRecorder()
const ledgerStore = useLearningEvidenceStore()
const learnerProfileStore = useLearnerProfileStore()
const { t, isPersian } = useLocale()

const {
    isSupported: voiceSupported,
    isListening,
    transcript,
    error: voiceError,
    startListening,
    reset: resetVoice,
} = useSpeakingPractice()

const loading = ref(false)
const loadError = ref('')
const backgroundPreparing = ref(false)
const backgroundError = ref('')
const snapshot = ref<ContentSnapshot | null>(null)
const length = ref<JourneyLength>('standard')

const phase = ref<'home' | 'running' | 'summary'>('home')
const summary = ref<JourneySummary | null>(null)

const wrongKeys = ref<string[]>([])

const session = computed(() => journeyStore.activeSession)

const currentActivity = computed<JourneyActivity | null>(() => {
    const active = session.value

    if (!active) return null

    return active.plan.activities[active.currentIndex] ?? null
})

const progressLabel = computed(() => {
    const active = session.value

    if (!active) return ''

    const done = Object.values(active.statuses).filter(status => status !== 'pending').length

    return `${done} / ${active.plan.activities.length}`
})

const roadmap = computed(() =>
    buildRoadmap({
        evidence: journeyStore.evidence,
        completedJourneys: journeyStore.completedJourneyCount,
        availableSources: snapshot.value?.availableSources ?? [],
    })
)

const currentStage = computed(() => currentRoadmapStage(roadmap.value))

function activityTitle(activity: JourneyActivity): string {
    return isPersian.value ? t(`journey.activity.${activity.kind}`) : activity.title
}

function activityReason(activity: JourneyActivity): string {
    if (!isPersian.value) return activity.reason

    return t(`journey.activity.${activity.kind}`)
}

/**
 * Every verified Persian sense for an intro/retrieval item — never just
 * the single prompt string. Expression-sourced items (no `synonyms` data)
 * correctly fall back to their one real gloss, not a fabricated list.
 */
function introMeanings(intro: { persian: string; synonyms?: SynonymSense[] }) {
    return getMeanings({ meaning: intro.persian, synonyms: intro.synonyms ?? [] })
}

function objectiveText(objective: string): string {
    return isPersian.value ? t('journey.objective') : objective
}

function stageLabel(stage: string): string {
    return isPersian.value ? t(`journey.stage.${stage}`) : stage
}

/* ---------- planning ---------- */

let essentialSnapshotPromise: Promise<void> | null = null
let backgroundSnapshotPromise: Promise<void> | null = null

async function ensureSnapshot() {
    if (snapshot.value) return

    if (essentialSnapshotPromise) return essentialSnapshotPromise

    loading.value = true
    loadError.value = ''

    essentialSnapshotPromise = (async () => {
        try {
            const studied = new Set(wordProgressStore.progress.map(item => item.wordId))
            const due = wordProgressStore.getDueWords()

            snapshot.value = await loadEssentialContentSnapshot(studied, due)
        } catch (err) {
            loadError.value = err instanceof Error ? err.message : 'Failed to load essential content'
        } finally {
            loading.value = false
            essentialSnapshotPromise = null
        }
    })()

    return essentialSnapshotPromise
}

function retryEssentialSnapshot() {
    snapshot.value = null
    loadError.value = ''
    void ensureSnapshot()
}

async function hydrateSnapshot(sessionId?: string) {
    if (backgroundSnapshotPromise) return backgroundSnapshotPromise

    backgroundPreparing.value = true
    backgroundError.value = ''

    backgroundSnapshotPromise = (async () => {
        try {
            const studied = new Set(wordProgressStore.progress.map(item => item.wordId))
            const due = wordProgressStore.getDueWords()
            const full = await loadContentSnapshot(studied, due)
            snapshot.value = full

            if (sessionId && journeyStore.activeSession?.id === sessionId) {
                const fullPlan = planJourney(buildPlannerInput(length.value))
                journeyStore.extendSession(sessionId, fullPlan)
            }
        } catch {
            /* Essential vocabulary is already usable; optional sources degrade silently in the plan. */
            backgroundError.value = 'Optional activities are temporarily unavailable.'
        } finally {
            backgroundPreparing.value = false
            backgroundSnapshotPromise = null
        }
    })()

    return backgroundSnapshotPromise
}

/** Transfer situations used in the last journeys (no-repeat). */
function recentTransferContexts(): string[] {
    return journeyStore.sessions
        .slice(-6)
        .flatMap(item => item.plan.activities.map(activity => activity.transfer?.contextId))
        .filter((id): id is string => !!id)
}

function buildPlannerInput(chosen: JourneyLength): PlannerInput {
    const content = snapshot.value!

    const dueItems: RetrievalItem[] = wordProgressStore
        .getDueWords()
        .map(item => content.wordIndex.get(item.wordId))
        .filter((item): item is RetrievalItem => !!item)

    const summaries = performanceStore.summarizeAll()

    return {
        length: chosen,
        dueWords: dueItems,
        newWords: content.newWords,
        dueGrammarTopics: grammarProgressStore.getDueTopics().map(topic => topic.topicId),
        grammarExercises: content.grammarExercises,
        themes: content.themes,
        dictationExercises: content.dictationExercises,
        careerQuestions: content.careerQuestions,
        recurringMistakeCategories: mistakesStore.recurringErrorCategories(),
        /* A skill is "weak" only with enough observations (≥10) — never one session. */
        weakSkills: summaries
            .filter(item => item.totalEvents >= 10 && item.accuracy < 70)
            .map(item => item.skill),
        recentlyCompleted: journeyStore.recentlyCompletedSourceIds(),
        speakingEnabled: sessionSettingsStore.settings.speakingEnabled,
        stageCounts: stageCountsFrom(journeyStore.evidence),
        evidence: computeIntelligence({
            now: Date.now(),
            items: Object.values(ledgerStore.items),
            events: performanceStore.events,
            srs: wordProgressStore.progress.map(item => ({ key: lexKey(item.wordId), status: item.status, nextReviewAt: item.nextReviewAt })),
            patterns: content.transferPatterns,
            recentContextIds: recentTransferContexts(),
        }).plannerEvidence,
        integratedUnits: content.integratedUnits,
    }
}

async function startJourney() {
    await ensureSnapshot()

    if (!snapshot.value) return

    const plan = planJourney(buildPlannerInput(length.value))

    if (!plan.activities.length) {
        loadError.value = plan.notes.join(' ') || 'No content available for a journey right now.'
        return
    }

    journeyStore.startSession(plan)
    wrongKeys.value = []
    phase.value = 'running'
    resetActivityState()
    void hydrateSnapshot(journeyStore.activeSession?.id)
}

function resumeJourney() {
    phase.value = 'running'
    resetActivityState()
}

/* ---------- activity state ---------- */

const itemIndex = ref(0)
const answer = ref('')
const hintShown = ref(false)
const revealed = ref(false)
const lastCorrect = ref(false)
const exerciseIndex = ref(0)
const exerciseAnswered = ref(false)
type ConstructionPhase = 'writing' | 'evaluating' | 'feedback' | 'unavailable' | 'basic-done'

const constructionPhase = ref<ConstructionPhase>('writing')
const constructionUsed = ref<string[]>([])
const constructionAttempt = ref(1)
const constructionHint = ref('')
const evaluation = ref<SentenceEvaluation | null>(null)
const evaluationInfo = ref({ provider: '', model: '', fallbackUsed: false })
const evaluationUnavailable = ref('')
const correctionRevealed = ref(false)
/** The correction from the previous attempt — "seen" only if it was actually shown. */
const previousCorrection = ref('')

const MAX_CONSTRUCTION_ATTEMPTS = 3
const speakIndex = ref(0)
const speakResult = ref<{ transcript: string; score: number } | null>(null)

function resetActivityState() {
    itemIndex.value = 0
    answer.value = ''
    hintShown.value = false
    revealed.value = false
    lastCorrect.value = false
    exerciseIndex.value = 0
    exerciseAnswered.value = false
    constructionPhase.value = 'writing'
    constructionUsed.value = []
    constructionAttempt.value = 1
    constructionHint.value = ''
    evaluation.value = null
    evaluationUnavailable.value = ''
    correctionRevealed.value = false
    previousCorrection.value = ''
    speakIndex.value = 0
    speakResult.value = null
    resetVoice()
}

function baseEvidence(activity: JourneyActivity, itemKey: string) {
    return {
        sessionId: session.value!.id,
        activityId: activity.id,
        kind: activity.kind,
        skill: activity.skill,
        itemKey,
        timestamp: Date.now(),
    }
}

/** Record evidence in the journey store AND the existing performance store. */
function emit(record: ReturnType<typeof retrievalEvidence>, extras?: JourneyExtras) {
    const stored = journeyStore.addEvidence(session.value!.id, record)

    if (stored) evidenceRecorder.recordJourney(stored, extras)

    /* Only first attempts feed shared skill statistics; retries are practice. */
    if (stored && countsForPerformance(record)) performanceStore.record(performanceEventFor(record))

    if (!record.correct && (record.attempt ?? 1) <= 1 && !record.transfer) wrongKeys.value.push(record.itemKey)
}

/* ---------- retrieval (typed recall → REAL SRS) ---------- */

const currentItem = computed(() => currentActivity.value?.retrievalItems?.[itemIndex.value] ?? null)

function hint() {
    hintShown.value = true
}

function submitRetrieval() {
    const activity = currentActivity.value
    const item = currentItem.value

    if (!activity || !item || revealed.value) return

    const correct = answersMatch(item.english, answer.value, { exact: false })

    lastCorrect.value = correct
    revealed.value = true

    emit(retrievalEvidence(baseEvidence(activity, item.english), correct, hintShown.value ? 1 : 0))

    /* Existing SM-2 — unchanged code path. A hinted success is NOT counted
     * as a clean correct for scheduling purposes: treat as a miss. */
    const countsAsCorrect = correct && !hintShown.value

    if (countsAsCorrect) wordProgressStore.recordCorrect(item.english, item.courseId, item.lessonId)
    else wordProgressStore.recordWrong(item.english, item.courseId, item.lessonId)
}

function nextRetrieval() {
    const activity = currentActivity.value

    if (!activity?.retrievalItems) return

    answer.value = ''
    hintShown.value = false
    revealed.value = false

    if (itemIndex.value < activity.retrievalItems.length - 1) {
        itemIndex.value++
        return
    }

    finishActivity()
}

/* ---------- exercise-based activities (recognition / grammar / dictation) ---------- */

const currentExercise = computed(() => currentActivity.value?.exercises?.[exerciseIndex.value] ?? null)

function onExerciseResult(result: ExerciseResult) {
    const activity = currentActivity.value
    const exercise = currentExercise.value

    if (!activity || !exercise) return

    exerciseAnswered.value = true

    const isSelection = ['multiple-choice', 'matching', 'listening-comprehension', 'reading-comprehension'].includes(exercise.type)

    const base = baseEvidence(activity, exercise.id)

    /* Choice exercises = recognition. Typed ones (dictation/fill/translation)
     * are recall: the learner produced the answer with no options shown. */
    const record = isSelection
        ? recognitionEvidence(base, result.correct)
        : retrievalEvidence(base, result.correct, 0)

    emit({ ...record, kind: activity.kind, skill: exercise.skill })
}

function nextExercise() {
    const activity = currentActivity.value

    if (!activity?.exercises) return

    exerciseAnswered.value = false

    if (exerciseIndex.value < activity.exercises.length - 1) {
        exerciseIndex.value++
        return
    }

    finishActivity()
}

/** A contextual-application answer is APPLICATION evidence for its pattern and situation. */
function withTransfer<T extends object>(record: T, activity: JourneyActivity): T & { transfer?: { patternId: string; contextId: string; level: number } } {
    if (!activity.transfer) return record

    return { ...record, transfer: { patternId: activity.transfer.patternId, contextId: activity.transfer.contextId, level: activity.transfer.level } }
}

/* ---------- new-material introduction (exposure only) ---------- */

function completeIntro() {
    const activity = currentActivity.value
    const introItems = activity?.introItems ?? []

    if (introItems.length > 0) evidenceRecorder.exposeMany(introItems.map(intro => intro.english), 'expression', activity?.sourceId)

    finishActivity('completed')
}

/* ---------- sentence construction (production) ---------- */

const constructionTargets = computed(() => currentActivity.value?.construction?.targetExpressions ?? [])

function attemptContext() {
    return {
        attempt: constructionAttempt.value,
        hintUsed: constructionHint.value !== '',
        /* Only a correction the learner actually saw can make an answer a "copy". */
        seenCorrection: correctionRevealed.value && previousCorrection.value ? previousCorrection.value : null,
    }
}

function showConstructionHint() {
    const first = currentActivity.value?.construction?.modelSentences[0] ?? ''
    const start = first.split(/\s+/).slice(0, 2).join(' ')

    constructionHint.value = start
        ? t('journey.startsLike', { start })
        : t('journey.thinkTargets')
}

/** Deterministic check — length + target use only. Never presented as a grammar evaluation. */
function recordBasicCheck() {
    const activity = currentActivity.value
    const prompt = activity?.construction

    if (!activity || !prompt) return

    const record = productionEvidence(
        baseEvidence(activity, prompt.id),
        answer.value,
        prompt.targetExpressions,
        attemptContext()
    )

    /* A new-situation answer may use ANY wording of the pattern, not just the two target phrases. Still unverified. */
    if (activity.transfer) {
        const pattern = { matches: activity.transfer.matches }

        record.correct = record.assistance !== 'copied-correction' && basicTransferCheck(answer.value, pattern, { targetPhrases: prompt.targetExpressions })
        record.usedTargets = [...new Set([...record.usedTargets, ...matchedPhrases(pattern, answer.value)])]
    }

    constructionUsed.value = record.usedTargets
    constructionPhase.value = 'basic-done'

    const { usedTargets, ...evidence } = record

    emit(withTransfer(evidence, activity), { usedTargets })
}

async function submitConstruction() {
    const activity = currentActivity.value
    const prompt = activity?.construction

    if (!activity || !prompt || constructionPhase.value === 'evaluating') return
    if (!answer.value.trim()) return

    /* AI is optional: with it off, the journey uses the basic check. */
    if (!aiSettingsStore.settings.enabled) {
        recordBasicCheck()
        return
    }

    constructionPhase.value = 'evaluating'
    evaluationUnavailable.value = ''

    const request = buildSentenceRequest(prompt, answer.value, {
        provider: aiSettingsStore.settings.provider,
        model: aiSettingsStore.settings.model,
        allowFallback: aiSettingsStore.settings.allowFallback,
        explanationLanguage: resolveExplanationLanguage(),
        selfReportedLevel: learnerProfileStore.profile.selfReportedLevel ?? '',
    })

    const result = await requestSentenceEvaluation(evaluateSentence, request)

    /* The learner may have skipped/ended while the provider was thinking. */
    if (currentActivity.value?.id !== activity.id) return

    if (result.source === 'ai') {
        evaluation.value = result.evaluation
        evaluationInfo.value = { provider: result.provider, model: result.model, fallbackUsed: result.fallbackUsed }
        constructionPhase.value = 'feedback'

        emit(
            withTransfer(evaluatedProductionEvidence(baseEvidence(activity, prompt.id), result.evaluation, attemptContext()), activity),
            { usedTargets: result.evaluation.content.usedTargets }
        )

        /* After the last allowed attempt, show the correction rather than loop. */
        if (!result.evaluation.passed && constructionAttempt.value >= MAX_CONSTRUCTION_ATTEMPTS) {
            correctionRevealed.value = true
        }

        return
    }

    /* Provider failure: nothing is recorded, nothing is fabricated, the answer stays in the box. */
    evaluationUnavailable.value = result.source === 'unavailable' ? result.message : ''
    constructionPhase.value = result.source === 'unavailable' ? 'unavailable' : 'writing'
}

function retryConstruction() {
    if (!evaluation.value) return

    previousCorrection.value = evaluation.value.correctedSentence
    constructionAttempt.value++
    constructionPhase.value = 'writing'
    /* The learner's text stays editable; the correction stays hidden unless they asked for it. */
}

const canRetryConstruction = computed(() => constructionAttempt.value < MAX_CONSTRUCTION_ATTEMPTS)

/* ---------- speaking (voice-gated; transcript match only) ---------- */

async function speakCurrent() {
    const activity = currentActivity.value
    const sentence = activity?.speakingSentences?.[speakIndex.value]

    if (!activity || !sentence || isListening.value) return

    resetVoice()
    await startListening()

    if (!transcript.value) return

    const { score } = checkPronunciation(sentence, transcript.value)

    speakResult.value = { transcript: transcript.value, score }

    emit(speakingEvidence(baseEvidence(activity, `${activity.sourceId}:${speakIndex.value}`), score))
}

function nextSpeak() {
    const activity = currentActivity.value

    if (!activity?.speakingSentences) return

    speakResult.value = null

    if (speakIndex.value < activity.speakingSentences.length - 1) {
        speakIndex.value++
        return
    }

    finishActivity()
}

/* ---------- completion / navigation ---------- */

function finishActivity(status: 'completed' | 'skipped' = 'completed') {
    const active = session.value
    const activity = currentActivity.value

    if (!active || !activity) return

    journeyStore.completeActivity(active.id, activity.id, status)
    resetActivityState()

    if (!journeyStore.activeSession) showSummary(active.id)
}

function skipActivity() {
    finishActivity('skipped')
}

function openHandoff() {
    const activity = currentActivity.value

    if (!activity?.route) return

    /* Completion is recorded when the learner returns and confirms — we
     * don't fake evidence for work done inside another module. */
    void router.push({ path: activity.route.path, query: activity.route.query })
}

function confirmHandoffDone() {
    finishActivity('completed')
}

function endEarly() {
    const active = session.value

    if (!active) return

    journeyStore.finishSession(active.id)
    showSummary(active.id)
}

function showSummary(sessionId: string) {
    const finished = journeyStore.sessions.find(item => item.id === sessionId)

    if (!finished) return

    const records = journeyStore.evidenceForSession(sessionId)
    const completed = Object.values(finished.statuses).filter(status => status === 'completed').length

    summary.value = summarizeSession(records, completed, finished.plan.activities.length, wrongKeys.value)
    phase.value = 'summary'
}

function backHome() {
    summary.value = null
    phase.value = 'home'
}

function skillLabel(skill: string): string {
    return isPersian.value ? t(`journey.skill.${skill}`) : skill
}

function skillList(skills: string[]): string {
    return skills.map(skillLabel).join(isPersian.value ? ' · ' : ' · ')
}

function productionBreakdown(): string {
    if (!summary.value) return ''

    const parts = [
        summary.value.production.independent ? t('journey.unaided', { count: String(summary.value.production.independent) }) : '',
        summary.value.production.hintAssisted ? t('journey.withHint', { count: String(summary.value.production.hintAssisted) }) : '',
        summary.value.production.afterFeedback ? t('journey.afterFeedback', { count: String(summary.value.production.afterFeedback) }) : '',
        summary.value.production.basicCheckOnly ? t('journey.basicCheckOnly', { count: String(summary.value.production.basicCheckOnly) }) : '',
    ].filter(Boolean)

    return parts.join(' · ')
}

const speakingEnabled = computed(() => sessionSettingsStore.settings.speakingEnabled)

onMounted(() => {
    if (journeyStore.activeSession) {
        /* Interrupted journey: offer resume (do not silently continue). */
        phase.value = 'home'
        return
    }

    /* Essential readiness starts immediately, but never blocks the route shell. */
    void ensureSnapshot()
})
/* ---------- presentation helpers (no learning logic) ---------- */

const doneCount = computed(() =>
    session.value ? Object.values(session.value.statuses).filter(status => status !== 'pending').length : 0
)

/* Introduction is exposure and application is transfer: neither should wear a recognition / production label. */
const KIND_LABEL: Record<string, string> = { 'new-material-intro': 'Introduction', 'contextual-application': 'New situation' }

const STAGE_TONE: Record<string, string> = {
    recognition: 'bg-blue-50 text-blue-700',
    recall: 'bg-practice-100 text-practice-700',
    production: 'bg-learn-100 text-learn-700',
    fluency: 'bg-amber-100 text-amber-700',
}

const STAGE_BAR: Record<string, string> = {
    recognition: 'bg-blue-600/70',
    recall: 'bg-practice-500',
    production: 'bg-learn-500',
    fluency: 'bg-amber-600/80',
}

const FLOW = [
    { key: 'recognize', icon: 'target' },
    { key: 'recall', icon: 'repeat' },
    { key: 'produce', icon: 'pen' },
    { key: 'speak', icon: 'mic' },
]

</script>

<template>
    <div class="mx-auto max-w-2xl">
        <!-- ================= HOME ================= -->
        <div v-if="phase === 'home'" class="space-y-6" data-mode="overview">
            <PageHeader
                :eyebrow="t('journey.eyebrow')"
                :title="t('journey.title')"
                serif
                :description="t('journey.description')"
            />

            <div v-if="session" class="surface flex flex-col gap-4 border-amber-200 bg-amber-50 p-5 sm:flex-row sm:items-center">
                <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-amber-700 shadow-sm"><AppIcon name="clock" /></span>
                <div class="min-w-0 flex-1">
                    <p class="font-semibold text-amber-800">{{ t('journey.resume') }}</p>
                <p class="text-sm text-amber-700">{{ objectiveText(session.plan.objective) }} · {{ t('journey.doneCount', { done: String(doneCount), total: String(session.plan.activities.length) }) }}</p>
                </div>
                <button type="button" class="btn bg-amber-600 text-white hover:bg-amber-700" @click="resumeJourney">{{ t('journey.resumeAction') }}</button>
            </div>

            <StateBlock v-if="loadError" kind="error" :title="t('journey.loadError')" :text="t('journey.checkConnection')" :action-label="t('journey.retry')" @action="retryEssentialSnapshot" />

            <section class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2c3f66] via-[#243350] to-[#19243b] p-5 text-white shadow-md sm:p-8" :aria-label="t('journey.startAria')">
                <div class="pointer-events-none absolute inset-0" aria-hidden="true">
                    <div class="absolute -right-16 -top-24 h-72 w-72 rounded-full bg-white/[0.06]" />
                    <div class="absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-learn-500/15" />
                </div>

                <div class="relative">
                    <p class="text-xs font-semibold uppercase tracking-[0.12em] text-white/60">{{ t('journey.length') }}</p>

                    <div class="mt-3 grid grid-cols-3 gap-2" role="radiogroup" :aria-label="t('journey.lengthAria')">
                        <button
                            v-for="option in (['quick', 'standard', 'extended'] as JourneyLength[])"
                            :key="option"
                            type="button"
                            role="radio"
                            :aria-checked="length === option"
                            class="min-h-16 rounded-2xl border px-2 py-3 text-center transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40"
                            :class="length === option ? 'border-white bg-white text-[#243350] shadow-sm' : 'border-white/20 bg-white/5 text-white hover:bg-white/10'"
                            @click="length = option"
                        >
                            <span class="block font-semibold">{{ t(`journey.${option}`) }}</span>
                            <span class="block text-xs" :class="length === option ? 'text-[#243350]/70' : 'text-white/60'">{{ t('journey.aboutMinutes', { minutes: String(JOURNEY_LENGTH_MINUTES[option]) }) }}</span>
                        </button>
                    </div>

                    <!-- What a journey is made of -->
                    <ol class="mt-6 flex items-center" :aria-label="t('journey.containsAria')">
                        <template v-for="(step, index) in FLOW" :key="step.key">
                            <li class="flex flex-col items-center gap-1.5 text-center">
                                <span class="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/20"><AppIcon :name="step.icon" :size="18" /></span>
                                <span class="text-[0.7rem] font-medium text-white/75 sm:text-xs">{{ t(`journey.flow.${step.key}`) }}</span>
                            </li>
                            <li v-if="index < FLOW.length - 1" class="mb-5 h-px flex-1 bg-white/20" aria-hidden="true" />
                        </template>
                    </ol>

                    <button type="button" class="btn btn-lg mt-7 w-full bg-white !text-[#243350] shadow-sm hover:bg-gray-100" :disabled="loading" @click="startJourney">
                        {{ loading ? t('journey.loadingEssential') : t('journey.start') }}
                        <AppIcon v-if="!loading" name="chevron-right" :size="18" />
                    </button>
                    <p v-if="loading" class="mt-2 text-center text-xs text-white/70" role="status">{{ t('journey.loadingEssential') }}</p>
                    <p v-if="session" class="mt-2 text-center text-xs text-white/60">{{ t('journey.replacesUnfinished') }}</p>
                </div>
            </section>

            <!-- Roadmap: a path, not a pile of cards -->
            <section :aria-label="t('journey.roadmapAria')">
                <div class="flex items-baseline justify-between gap-2">
                    <h2 class="label">{{ t('journey.roadmap') }}</h2>
                    <RouterLink to="/learning-path" class="text-xs font-medium text-accent-ink hover:underline">{{ t('journey.viewPath') }}</RouterLink>
                </div>
                    <p class="mb-3 mt-1 text-xs text-gray-400">{{ t('journey.roadmapDescription') }}</p>

                <RoadmapTimeline :roadmap="roadmap" :current-stage="currentStage" />
            </section>
        </div>

        <!-- ================= RUNNING ================= -->
        <div v-else-if="phase === 'running' && session && currentActivity" data-mode="practice">
            <p v-if="backgroundPreparing" class="mb-3 rounded-xl bg-accent-soft px-3 py-2 text-xs text-accent-ink" role="status">{{ t('journey.preparingRemaining') }}</p>
            <p v-else-if="backgroundError" class="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">{{ t('journey.optionalUnavailable') }}</p>
            <header class="mb-4">
                <div class="flex items-center justify-between gap-3">
                    <p class="eyebrow">{{ t('journey.activity', { current: String(Math.min(doneCount + 1, session.plan.activities.length)), total: String(session.plan.activities.length) }) }}</p>
                    <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold" :class="STAGE_TONE[currentActivity.stage]">
                        <span class="capitalize">{{ isPersian ? activityTitle(currentActivity) : (KIND_LABEL[currentActivity.kind] ?? currentActivity.stage) }}</span> <span class="font-normal opacity-70">· {{ t('journey.aboutMinutes', { minutes: String(currentActivity.estimatedMinutes) }) }}</span>
                    </span>
                </div>

                <ol class="mt-3 flex gap-1.5" :aria-label="t('journey.progressAria')">
                    <li
                        v-for="(activity, i) in session.plan.activities"
                        :key="activity.id"
                        class="h-1.5 flex-1 rounded-full motion-safe-only transition-colors"
                        :class="i === session.currentIndex ? 'bg-accent' : session.statuses[activity.id] === 'completed' ? 'bg-accent/50' : session.statuses[activity.id] === 'skipped' ? 'bg-gray-300' : 'bg-gray-200'"
                        :aria-current="i === session.currentIndex ? 'step' : undefined"
                        :title="activity.title"
                    />
                </ol>

                <p class="mt-3 text-sm text-gray-500"><span class="font-semibold text-gray-700">{{ t('journey.today') }}</span> {{ objectiveText(session.plan.objective) }}</p>
                <div v-if="session.plan.integratedUnit" class="mt-3 rounded-2xl border border-accent/20 bg-accent-soft px-4 py-3">
                    <p class="text-xs font-semibold uppercase tracking-wide text-accent-ink">{{ t('journey.integrated') }}</p>
                    <p class="mt-1 text-sm text-gray-700">{{ session.plan.integratedUnit.objective }}</p>
                    <p class="mt-1 text-xs text-gray-500">{{ skillList(session.plan.integratedUnit.skills) }}</p>
                </div>
            </header>

            <div class="surface p-5 sm:p-7">
                <h2 class="text-xl font-bold tracking-tight text-gray-900">{{ activityTitle(currentActivity) }}</h2>
                <p class="mt-1 text-sm text-gray-400">{{ activityReason(currentActivity) }}</p>

                <!-- NEW MATERIAL: introduction only (exposure — nothing is tested or scored) -->
                <div v-if="currentActivity.kind === 'new-material-intro' && currentActivity.introItems" class="mt-5" data-testid="intro">
                    <p class="text-sm text-gray-500">{{ t('journey.introInstruction') }}</p>

                    <ul class="mt-4 space-y-3">
                        <li v-for="intro in currentActivity.introItems" :key="intro.english" class="rounded-2xl bg-gray-50 p-4">
                            <div class="flex items-start gap-2">
                                <div class="min-w-0 flex-1">
                                    <p class="font-display wrap-anywhere text-xl font-semibold text-gray-900" dir="ltr" lang="en">{{ intro.english }}</p>
                                    <p class="fa-text text-gray-600" lang="fa">{{ formatMeaningsInline(introMeanings(intro)) }}</p>
                                    <p v-if="intro.example" class="mt-2 text-sm text-gray-700" dir="ltr" lang="en">{{ intro.example }}</p>
                                    <p v-if="intro.examplePersian" class="fa-text text-sm text-gray-500" lang="fa">{{ intro.examplePersian }}</p>
                                </div>
                                <SpeechButton :text="intro.english" lang="en-US" />
                            </div>
                        </li>
                    </ul>

                    <button type="button" class="btn-primary btn-lg mt-5 w-full" data-testid="intro-done" @click="completeIntro">{{ t('journey.introDone') }}</button>
                </div>

                <!-- RETRIEVAL (typed recall) -->
                <div v-else-if="currentActivity.kind === 'vocab-retrieval' && currentItem" class="mt-6 text-center">
                    <p class="text-xs text-gray-400">{{ itemIndex + 1 }} / {{ currentActivity.retrievalItems!.length }} — {{ t('journey.typeEnglishShort') }}</p>
                    <p class="mt-3 break-words text-2xl font-semibold text-gray-900" dir="rtl">{{ currentItem.persian }}</p>

                    <form v-if="!revealed" class="mt-6" @submit.prevent="submitRetrieval">
                        <input
                            v-model="answer"
                            autocomplete="off"
                            autocapitalize="off"
                            :placeholder="t('journey.typeEnglish')"
                            class="field w-full text-center text-lg"
                        />
                        <p v-if="hintShown" class="mt-2 text-sm text-gray-500">{{ t('journey.startsWith') }} <b>{{ currentItem.english.slice(0, 2) }}…</b></p>
                        <div class="mt-4 flex gap-2">
                            <button type="button" class="rounded-xl border px-4 py-3 text-sm text-gray-500 hover:bg-gray-50" @click="hint">{{ t('journey.hint') }}</button>
                            <button type="submit" class="btn-primary btn-lg flex-1">{{ t('journey.check') }}</button>
                        </div>
                    </form>

                    <div v-else class="mt-6">
                        <p class="text-sm" :class="lastCorrect ? 'text-green-600' : 'text-red-600'">
                            {{ lastCorrect ? (hintShown ? t('journey.correctWithHint') : t('journey.recalled')) : t('journey.notQuite') }}
                        </p>
                        <div class="mt-2 rounded-xl bg-gray-50 p-3 text-left text-sm">
                            <p class="text-xs text-gray-500">{{ t('journey.yourAnswer') }}</p>
                            <p class="font-medium text-gray-800">{{ answer || t('journey.nothing') }}</p>
                            <p class="mt-2 text-xs text-gray-500">{{ t('journey.correctAnswer') }}</p>
                            <p class="font-medium text-gray-800">{{ currentItem.english }} <SpeechButton :text="currentItem.english" lang="en-US" /></p>
                        </div>

                        <!-- The prompt above asked for ONE English word; what the learner is taught here is the word's COMPLETE verified meaning set — the two are different concepts and must not share one truncated field. -->
                        <div class="mt-3 border-t border-gray-100 pt-3 text-left">
                            <WordMeaningsBlock
                                :word="currentItem.english"
                                :meaning="currentItem.persian"
                                :synonyms="currentItem.synonyms"
                                :examples="currentItem.example ? [currentItem.example] : []"
                                :show-audio="false"
                            />
                        </div>

                        <button type="button" class="btn-primary btn-lg mt-4 w-full" @click="nextRetrieval">
                            {{ t('journey.next') }}
                        </button>
                    </div>
                </div>

                <!-- EXERCISES (recognition / grammar / dictation) -->
                <div v-else-if="currentExercise" class="mt-5">
                    <p class="mb-3 text-xs text-gray-400">{{ exerciseIndex + 1 }} / {{ currentActivity.exercises!.length }}</p>
                    <ExercisePlayer :key="currentExercise.id" :exercise="currentExercise" @result="onExerciseResult" />
                    <button
                        v-if="exerciseAnswered"
                        type="button"
                        class="btn-primary btn-lg mt-5 w-full"
                        @click="nextExercise"
                    >
                        {{ t('journey.next') }}
                    </button>
                </div>

                <!-- CONSTRUCTION (production) -->
                <div v-else-if="(currentActivity.kind === 'sentence-construction' || currentActivity.kind === 'contextual-application') && currentActivity.construction" class="mt-5">
                    <p class="text-gray-800">{{ currentActivity.construction.promptEnglish }}</p>
                    <p class="mt-1 rounded-xl bg-gray-50 p-3 text-sm text-gray-600" dir="rtl">{{ currentActivity.construction.promptPersian }}</p>
                    <p v-if="currentActivity.transfer" class="mt-3 rounded-xl bg-accent-soft p-3 text-sm text-accent-ink" data-testid="transfer-note">
                        New situation. You already know “{{ currentActivity.transfer.anchorExpression }}” — use the same kind of language here, in your own words.
                    </p>
                    <p class="mt-3 text-xs text-gray-500">{{ t('journey.tryToUse') }}: <b>{{ currentActivity.construction.targetExpressions.join(', ') }}</b></p>

                    <textarea
                        v-model="answer"
                        rows="3"
                        dir="auto"
                        data-testid="construction-input"
                        :disabled="constructionPhase === 'evaluating' || constructionPhase === 'feedback' || constructionPhase === 'basic-done'"
                        :placeholder="t('journey.writeSentence')"
                        class="field mt-3 w-full"
                    />

                    <p v-if="constructionAttempt > 1 && constructionPhase === 'writing'" class="mt-2 text-xs text-gray-500">
                        Attempt {{ constructionAttempt }} — edit your sentence and try again. Retries count as practice, not as independent production.
                    </p>
                    <p v-if="constructionHint" class="mt-2 text-xs text-amber-700">{{ constructionHint }} <span class="text-gray-400">({{ t('journey.hintNotIndependent') }})</span></p>

                    <!-- writing -->
                    <template v-if="constructionPhase === 'writing'">
                        <button type="button" class="btn-primary btn-lg mt-3 w-full" data-testid="construction-submit" :disabled="!answer.trim()" @click="submitConstruction">
                            {{ aiSettingsStore.settings.enabled ? t('journey.checkSentence') : t('journey.submit') }}
                        </button>
                        <button v-if="!constructionHint && constructionAttempt === 1" type="button" class="mt-1 inline-flex min-h-11 w-full items-center justify-center text-sm text-gray-500 hover:text-gray-800" @click="showConstructionHint">
                            Need a hint?
                        </button>
                    <p v-if="!aiSettingsStore.settings.enabled" class="mt-2 text-xs text-gray-400">{{ t('journey.aiOff') }}</p>
                    </template>

                    <!-- evaluating -->
                    <p v-else-if="constructionPhase === 'evaluating'" class="mt-3 text-center text-sm text-gray-500" data-testid="evaluating">{{ t('journey.checkingSentence') }}</p>

                    <!-- provider unavailable: answer preserved, nothing fabricated -->
                    <div v-else-if="constructionPhase === 'unavailable'" class="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm" data-testid="eval-unavailable">
                        <p class="text-amber-800">{{ evaluationUnavailable }}</p>
                        <p class="text-xs text-amber-700">{{ t('journey.answerSaved') }}</p>
                        <button type="button" class="btn-primary btn-lg w-full" data-testid="eval-retry" @click="submitConstruction">{{ t('journey.retryFeedback') }}</button>
                        <button type="button" class="w-full rounded-xl border bg-white px-4 py-2.5 text-gray-700 hover:bg-gray-50" data-testid="basic-check" @click="recordBasicCheck">
                            Continue with a basic check (length + expression use only)
                        </button>
                    </div>

                    <!-- AI feedback -->
                    <template v-else-if="constructionPhase === 'feedback' && evaluation">
                        <SentenceFeedback
                            :evaluation="evaluation"
                            :provider="evaluationInfo.provider"
                            :model="evaluationInfo.model"
                            :fallback-used="evaluationInfo.fallbackUsed"
                            :correction-visible="correctionRevealed"
                            :can-retry="canRetryConstruction"
                            :targets="constructionTargets"
                            @reveal="correctionRevealed = true"
                            @retry="retryConstruction"
                        />
                        <TransferInsight v-if="currentActivity.transfer?.learn" :learn="currentActivity.transfer.learn" />
                        <button v-if="evaluation.passed || !canRetryConstruction" type="button" class="btn-primary btn-lg mt-4 w-full" data-testid="construction-next" @click="finishActivity()">{{ t('journey.next') }}</button>
                        <button v-else type="button" class="mt-3 w-full text-xs text-gray-400 hover:text-gray-700" @click="finishActivity()">{{ t('journey.moveOn') }}</button>
                    </template>

                    <!-- basic (deterministic) check -->
                    <div v-else-if="constructionPhase === 'basic-done'" class="mt-4 space-y-2 text-sm" data-testid="basic-result">
                        <p class="text-xs font-semibold uppercase tracking-wider text-gray-400">{{ t('journey.basicCheck') }}</p>
                        <p :class="constructionUsed.length ? 'text-green-600' : 'text-amber-600'">
                            {{ constructionUsed.length ? t('journey.usedTargets', { targets: constructionUsed.join(', ') }) : t('journey.tryTargetsNextTime') }}
                        </p>
                        <p class="text-xs text-gray-400">{{ t('journey.basicCheckDescription') }}</p>
                        <p v-for="model in currentActivity.construction.modelSentences" :key="model" class="rounded-lg bg-gray-50 p-2 text-gray-700">
                            {{ model }} <SpeechButton :text="model" lang="en-US" />
                        </p>
                        <TransferInsight v-if="currentActivity.transfer?.learn" :learn="currentActivity.transfer.learn" />
                        <button type="button" class="btn-primary btn-lg mt-2 w-full" data-testid="construction-next" @click="finishActivity()">{{ t('journey.next') }}</button>
                    </div>
                </div>

                <!-- SPEAKING (voice only) -->
                <div v-else-if="currentActivity.kind === 'speaking' && currentActivity.speakingSentences" class="mt-5 text-center">
                    <p class="text-xs text-gray-400">{{ speakIndex + 1 }} / {{ currentActivity.speakingSentences.length }} — {{ t('journey.sayAloud') }}</p>
                    <p class="mt-3 text-xl font-semibold text-gray-900">
                        {{ currentActivity.speakingSentences[speakIndex] }}
                        <SpeechButton :text="currentActivity.speakingSentences[speakIndex]" lang="en-US" />
                    </p>

                    <div v-if="!speakingEnabled || !voiceSupported" class="mt-4 rounded-xl bg-gray-50 p-3 text-sm text-gray-500">
                        {{ speakingEnabled ? t('journey.speechUnsupported') : t('journey.speakingOff') }}
                        Read it aloud on your own — no speaking evidence is recorded.
                    </div>
                    <template v-else>
                        <button v-if="!isListening && !speakResult" type="button" class="mt-5 rounded-full bg-accent px-8 py-3 text-white hover:bg-accent-strong" @click="speakCurrent">{{ t('journey.speak') }}</button>
                        <p v-else-if="isListening" class="mt-5 text-gray-500">{{ t('journey.listening') }}</p>
                        <p v-if="voiceError" class="mt-2 text-xs text-red-500">{{ voiceError }}</p>
                        <div v-if="speakResult" class="mt-4 rounded-xl bg-gray-50 p-3 text-left text-sm">
                            <p class="text-xs text-gray-500">{{ t('journey.youSaid') }}</p>
                            <p class="font-medium text-gray-800">{{ speakResult.transcript }}</p>
                            <p class="mt-1 text-xs text-gray-400">Transcript match {{ speakResult.score }}% — recognition similarity, not pronunciation scoring.</p>
                        </div>
                    </template>

                    <button type="button" class="btn-primary btn-lg mt-5 w-full" @click="nextSpeak">
                        {{ speakIndex === currentActivity.speakingSentences.length - 1 ? t('journey.finish') : t('journey.next') }}
                    </button>
                </div>

                <!-- HAND-OFF (roleplay / career live in their own modules) -->
                <div v-else-if="currentActivity.route" class="mt-5 text-center">
                    <p class="text-sm text-gray-600">{{ t('journey.handoffDescription') }}</p>
                    <button type="button" class="btn-primary btn-lg mt-4 w-full" @click="openHandoff">
                        {{ t('journey.open') }} →
                    </button>
                    <button type="button" class="mt-2 w-full rounded-xl border px-4 py-3 text-gray-600 hover:bg-gray-50" @click="confirmHandoffDone">
                        {{ t('journey.markComplete') }}
                    </button>
                </div>
            </div>

            <div class="mt-3 flex justify-between text-sm text-gray-400">
                <button type="button" class="inline-flex min-h-11 items-center rounded-lg px-1 hover:text-gray-700" @click="skipActivity">{{ t('journey.skip') }}</button>
                <button type="button" class="inline-flex min-h-11 items-center rounded-lg px-1 hover:text-gray-700" @click="endEarly">{{ t('journey.end') }}</button>
            </div>
        </div>

        <!-- ================= SUMMARY ================= -->
        <div v-else-if="phase === 'summary' && summary" class="space-y-5" data-mode="overview">
            <header class="pt-2 text-center">
                <span class="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent-soft text-accent-ink"><AppIcon name="check" :size="30" /></span>
                <h1 class="font-display mt-4 font-semibold">{{ t('journey.complete') }}</h1>
                <p class="mt-1 text-sm text-gray-500">{{ t('journey.activitiesCompleted', { completed: String(summary.activitiesCompleted), total: String(summary.activitiesTotal) }) }}</p>
            </header>

            <div class="grid grid-cols-2 gap-3">
                <div class="surface p-4">
                    <p class="text-xs text-gray-400">{{ t('journey.expressions') }}</p>
                    <p class="font-display mt-1 text-3xl font-semibold tabular-nums text-gray-900">{{ summary.expressionsEncountered }}</p>
                </div>
                <div class="surface p-4">
                    <p class="text-xs text-gray-400">{{ t('journey.independent') }}</p>
                    <p class="font-display mt-1 text-3xl font-semibold tabular-nums text-gray-900">{{ summary.expressionsRecalledIndependently }}</p>
                </div>
                <div class="surface p-4">
                    <p class="text-xs text-gray-400">{{ t('journey.sentences') }}</p>
                    <p class="font-display mt-1 text-3xl font-semibold tabular-nums text-gray-900">{{ summary.productiveAttempts }}</p>
                    <p v-if="summary.productiveAttempts" class="mt-1 text-xs text-gray-400" data-testid="production-breakdown">{{ productionBreakdown() }}</p>
                </div>
                <div class="surface p-4">
                    <p class="text-xs text-gray-400">{{ t('journey.effort') }}</p>
                    <p class="font-display mt-1 text-3xl font-semibold tabular-nums text-gray-900">{{ summary.effortScore }}</p>
                </div>
            </div>

            <section class="surface p-5">
                <h2 class="label">{{ t('journey.byStage') }}</h2>
                <div v-for="(stats, stage) in summary.stageBreakdown" :key="stage" class="mt-3">
                    <div class="flex items-center justify-between text-sm">
                        <span class="capitalize text-gray-700">{{ stageLabel(stage) }}</span>
                        <span class="tabular-nums text-gray-400">{{ stats.attempts ? t('journey.correctOf', { correct: String(stats.correct), total: String(stats.attempts) }) : t('journey.notPracticed') }}</span>
                    </div>
                    <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                        <div class="h-full rounded-full" :class="STAGE_BAR[stage]" :style="{ width: stats.attempts ? `${Math.round((stats.correct / stats.attempts) * 100)}%` : '0%' }" />
                    </div>
                </div>
                <p class="mt-4 text-xs text-gray-400">{{ t('journey.stageDescription') }}</p>
            </section>

            <p v-if="summary.skillsPracticed.length" class="text-sm text-gray-600">{{ t('journey.skills') }}: <b>{{ summary.skillsPracticed.map(skillLabel).join(isPersian ? '، ' : ', ') }}</b></p>

            <section v-if="summary.mistakesWorthReviewing.length" class="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm">
                <p class="font-semibold text-amber-800">{{ t('journey.worthReviewing') }}</p>
                <p class="mt-1 text-gray-700">{{ summary.mistakesWorthReviewing.join(' · ') }}</p>
                <p class="mt-1 text-xs text-gray-500">{{ t('journey.missedRescheduled') }}</p>
            </section>

            <p class="rounded-2xl bg-accent-soft p-4 text-sm leading-relaxed text-accent-ink"><b>{{ t('journey.nextLabel') }}</b> {{ isPersian ? t('journey.nextSuggestion') : summary.nextSuggestion }}</p>

            <button type="button" class="btn-primary btn-lg w-full" @click="backHome">{{ t('journey.done') }}</button>
        </div>
    </div>
</template>
