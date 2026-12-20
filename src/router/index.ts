import { createRouter, createWebHistory } from 'vue-router'

import { titleForRoute } from './titles'

const DashboardView = () => import('../views/DashboardView.vue')
const NotFoundView = () => import('../views/NotFoundView.vue')
const ProgressView = () => import('../views/ProgressView.vue')
const LearningHistoryView = () => import('../views/LearningHistoryView.vue')
const PracticeView = () => import('../views/PracticeView.vue')
const MeaningRecallView = () => import('../views/MeaningRecallView.vue')
const ClozeView = () => import('../views/ClozeView.vue')
const ListenGuessView = () => import('../views/ListenGuessView.vue')
const MatchingView = () => import('../views/MatchingView.vue')
const QuizView = () => import('../views/QuizView.vue')
const LessonsView = () => import('../views/LessonsView.vue')
const LessonView = () => import('../views/LessonView.vue')
const CourseView = () => import('../views/CourseView.vue')
const ListenRepeat = () => import('../views/ListenRepeatView.vue')
const HardWordsView = () => import('../views/HardWordsView.vue')
const SpeakingPracticeView = () => import('../views/SpeakingPracticeView.vue')
const ReviewView = () => import('../views/ReviewView.vue')
const SessionView = () => import('../views/SessionView.vue')
const ProfileView = () => import('../views/ProfileView.vue')
const SkillsView = () => import('../views/SkillsView.vue')
const GrammarView = () => import('../views/GrammarView.vue')
const ReadingView = () => import('../views/ReadingView.vue')
const WritingView = () => import('../views/WritingView.vue')
const ListeningView = () => import('../views/ListeningView.vue')
const GuidedSpeakingView = () => import('../views/GuidedSpeakingView.vue')
const AISettingsView = () => import('../views/AISettingsView.vue')
const ConversationView = () => import('../views/ConversationView.vue')
const CoachView = () => import('../views/CoachView.vue')
const ImmersiveView = () => import('../views/ImmersiveView.vue')
const RealLifeView = () => import('../views/RealLifeView.vue')
const CareerView = () => import('../views/CareerView.vue')
const JourneyView = () => import('../views/JourneyView.vue')
const OnboardingView = () => import('../views/OnboardingView.vue')
const PlacementView = () => import('../views/PlacementView.vue')
const EngineeringLabView = () => import('../views/EngineeringLabView.vue')
const EngineeringLabModuleView = () => import('../views/EngineeringLabModuleView.vue')
const EngineeringLabScenarioView = () => import('../views/EngineeringLabScenarioView.vue')
const PromptWorkshopView = () => import('../views/PromptWorkshopView.vue')
const EngineeringLabDailyView = () => import('../views/EngineeringLabDailyView.vue')
const EngineeringLabProfileView = () => import('../views/EngineeringLabProfileView.vue')
const LearningPathView = () => import('../views/LearningPathView.vue')

/*
 * Lists load asynchronously, so on Back the saved position may be taller than
 * the page is at that instant (the browser would clamp it to the top). Wait
 * briefly for the content to exist before restoring.
 */
function whenTallEnough(position: { left?: number; top?: number }): Promise<{ left?: number; top?: number }> {
    return new Promise(resolve => {
        const started = Date.now()

        const attempt = () => {
            const needed = (position.top ?? 0) + window.innerHeight

            if (document.documentElement.scrollHeight >= needed || Date.now() - started > 2000) resolve(position)
            else requestAnimationFrame(attempt)
        }

        attempt()
    })
}

const router = createRouter({
    history: createWebHistory(),

    /*
     * Back/forward restores the old position; a new page starts at the top;
     * a query-only change on the same page (lesson ?w=, scenario step) keeps
     * the reader where they are.
     */
    scrollBehavior(to, from, savedPosition) {
        if (savedPosition) return whenTallEnough(savedPosition)
        if (to.path === from.path) return false

        return { top: 0 }
    },

    routes: [
        {
            path: '/',
            name: 'dashboard',
            component: DashboardView,
        },
        {
            path: '/courses/:courseId',
            name: 'course',
            component: CourseView
        },
        {
            path: '/courses/:courseId/lessons/:lessonId',
            name: 'lesson',
            component: LessonView,
            meta: { focusLayout: true }
        },
        {
            path: '/lessons',
            name: 'lessons',
            component: LessonsView,
        },
        {
            path: '/learn',
            redirect: '/lessons',
        },
        {
            path: '/practice',
            name: 'practice',
            component: PracticeView,
            meta: { focusLayout: true },
        },
        {
            path: '/meaning-recall',
            name: 'meaning-recall',
            component: MeaningRecallView,
            meta: { focusLayout: true },
        },
        {
            path: '/quiz',
            name: 'quiz',
            component: QuizView
        },
        {
            path: '/cloze',
            name: 'cloze',
            component: ClozeView
        },
        {
            path: '/listen-guess',
            name: 'listen-guess',
            component: ListenGuessView
        },
        {
            path: '/matching',
            name: 'matching',
            component: MatchingView
        },
        {
            path: '/listen-repeat',
            name: 'listen-repeat',
            component: ListenRepeat
        },
        {
            path: '/hard-words',
            name: 'hard-words',
            component: HardWordsView,
        },
        {
            path: '/speaking-practice',
            name: 'speaking-practice',
            component: SpeakingPracticeView,
        },
        {
            path: '/review',
            name: 'review',
            component: ReviewView,
        },
        {
            path: '/session',
            name: 'session',
            component: SessionView,
        },
        {
            path: '/profile',
            name: 'profile',
            component: ProfileView,
        },
        {
            path: '/skills',
            name: 'skills',
            component: SkillsView,
        },
        {
            path: '/grammar',
            name: 'grammar',
            component: GrammarView,
        },
        {
            path: '/reading',
            name: 'reading',
            component: ReadingView,
        },
        {
            path: '/writing',
            name: 'writing',
            component: WritingView,
        },
        {
            path: '/listening',
            name: 'listening',
            component: ListeningView,
        },
        {
            path: '/guided-speaking',
            name: 'guided-speaking',
            component: GuidedSpeakingView,
        },
        {
            path: '/ai-settings',
            name: 'ai-settings',
            component: AISettingsView,
        },
        {
            path: '/conversation',
            name: 'conversation',
            component: ConversationView,
        },
        {
            path: '/coach',
            name: 'coach',
            component: CoachView,
        },
        {
            path: '/immersive',
            name: 'immersive',
            component: ImmersiveView,
        },
        {
            path: '/real-life',
            name: 'real-life',
            component: RealLifeView,
        },
        {
            path: '/career-english',
            name: 'career-english',
            component: CareerView,
        },
        {
            path: '/engineering-lab',
            name: 'engineering-lab',
            component: EngineeringLabView,
        },
        {
            path: '/prompt-workshop',
            name: 'prompt-workshop',
            component: PromptWorkshopView,
        },
        {
            path: '/prompt-workshop/:challengeId',
            name: 'prompt-workshop-challenge',
            component: PromptWorkshopView,
            meta: { focusLayout: true },
        },
        {
            path: '/engineering-lab/profile',
            name: 'engineering-lab-profile',
            component: EngineeringLabProfileView,
        },
        {
            path: '/engineering-lab/daily',
            name: 'engineering-lab-daily',
            component: EngineeringLabDailyView,
        },
        {
            path: '/engineering-lab/scenario/:scenarioId',
            name: 'engineering-lab-scenario',
            component: EngineeringLabScenarioView,
            meta: { focusLayout: true },
        },
        {
            path: '/engineering-lab/:moduleId',
            name: 'engineering-lab-module',
            component: EngineeringLabModuleView,
        },
        {
            path: '/daily-journey',
            name: 'daily-journey',
            component: JourneyView,
        },
        {
            path: '/onboarding',
            name: 'onboarding',
            component: OnboardingView,
            meta: { focusLayout: true },
        },
        {
            path: '/placement',
            name: 'placement',
            component: PlacementView,
            meta: { focusLayout: true },
        },
        {
            path: '/learning-path',
            name: 'learning-path',
            component: LearningPathView,
        },
        {
            path: '/progress',
            name: 'progress',
            component: ProgressView,
        },
        {
            path: '/progress/history',
            name: 'learning-history',
            component: LearningHistoryView,
        },
        {
            path: '/:pathMatch(.*)*',
            name: 'not-found',
            component: NotFoundView,
        },
    ]
})
/*
 * Offer onboarding only to a genuinely new learner: nobody who already has
 * word-progress or journey history gets redirected, so an existing learner
 * (this app currently has at least one in real use) never loses their place
 * or gets interrupted. Checked on every navigation, but it's a handful of
 * cheap store reads and naturally stops mattering once onboardingCompletedAt
 * is set.
 */
const PLACEMENT_GATED = new Set(['dashboard', 'learning-path', 'daily-journey', 'practice', 'meaning-recall', 'lesson', 'courses', 'lessons', 'grammar', 'reading', 'listening', 'writing', 'speaking-practice', 'guided-speaking', 'review', 'session', 'hard-words', 'listen-repeat', 'progress', 'skills', 'learning-history'])

async function hasValidPlacement(): Promise<boolean> {
    const { useSkillProfileStore } = await import('../stores/skillProfile')
    const profile = useSkillProfileStore().profile
    return Boolean(
        profile.assessedOverall &&
        profile.assessedOverall.level &&
        profile.assessedOverall.status !== 'not_assessed'
    )
}

router.beforeEach(async to => {
    if (to.name === 'onboarding' || to.name === 'not-found' || to.name === 'placement') return true

    const [{ useLearnerProfileStore }, { useWordProgressStore }, { useJourneyStore }] = await Promise.all([
        import('../stores/learnerProfile'),
        import('../stores/wordProgress'),
        import('../stores/journey'),
    ])

    const profile = useLearnerProfileStore()

    if (profile.profile.onboardingCompletedAt === null) {
        const hasExistingHistory = useWordProgressStore().progress.length > 0 || useJourneyStore().sessions.length > 0

        if (hasExistingHistory) {
            /* Treat an existing learner as implicitly onboarded rather than ever interrupting them. */
            profile.update({ onboardingCompletedAt: Date.now() })
        } else {
            return { name: 'onboarding' }
        }
    }

    /* Mandatory placement: a learner without a valid placement result may not
     * enter the normal learning path. Placement itself is always allowed. This
     * runs on every navigation, not just while onboarding is pending, so it
     * can't be bypassed by completing or skipping onboarding first. */
    if (PLACEMENT_GATED.has(to.name as string) && !(await hasValidPlacement())) {
        return { name: 'placement' }
    }

    return true
})

router.afterEach(to => {
    document.title = titleForRoute(to.name)
})

export default router
