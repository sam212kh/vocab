import { computed, ref } from 'vue'

import { buildSessionPool, shuffle } from '../services/hardWordsSession'
import { pickTechnique } from '../services/memoryTechniques'
import { advance as advanceQueue, createQueue, current as currentInQueue, isFinished, requeueDelayed } from '../services/memoryLabQueue'
import { checkMeaningRecall, meaningRecallTarget } from '../services/meaningRecall'
import { getMeanings } from '../services/vocabularyMeanings'
import { useWordProgressStore } from '../stores/wordProgress'
import { usePerformanceStore } from '../stores/performance'
import { useMemoryLabHistoryStore } from '../stores/memoryLabHistory'

import type { SessionMode, SessionPoolEntry } from '../services/hardWordsSession'
import type { MemoryTechnique, SelfAssessment } from '../services/memoryTechniques'
import type { Word, WordStatus } from '../types/vocabulary'

const MEMORY_LAB_CTX = 'memory-lab'
const DELAYED_REPETITION_GAP = 3

/**
 * Drives one Hard Words Memory Lab session: builds the randomized word
 * pool, walks the queue (with delayed repetition for difficult words),
 * picks a technique per occurrence, and records real exercise evidence —
 * kept separate from the learner's own subjective self-assessment, which
 * goes to `memoryLabHistory` instead (see that store's doc comment).
 *
 * Reuses the existing SRS (`wordProgressStore.recordCorrect/recordWrong`,
 * which already bridges into the learning-evidence ledger via
 * `SrsEvidence` — see `stores/wordProgress.ts`) rather than writing a
 * second evidence path.
 */
export function useMemoryLabSession(hardWords: Word[]) {
    const wordProgressStore = useWordProgressStore()
    const performanceStore = usePerformanceStore()
    const historyStore = useMemoryLabHistoryStore()

    const mode = ref<SessionMode>('standard')
    const queue = ref(createQueue<Word>([]))
    const started = ref(false)

    function entryFor(word: Word): SessionPoolEntry {
        const progress = wordProgressStore.progress.find(item => item.wordId === word.word.trim().toLowerCase())

        return {
            word,
            priority: progress?.practicePriority ?? 0,
            status: (progress?.status ?? 'unknown') as WordStatus | 'unknown',
        }
    }

    function startSession(sessionMode: SessionMode, count: number) {
        mode.value = sessionMode

        const pool = hardWords.length <= 1
            ? shuffle(hardWords)
            : buildSessionPool(hardWords.map(entryFor), count, Math.random)

        queue.value = createQueue(pool)
        started.value = true
    }

    const sessionComplete = computed(() => started.value && isFinished(queue.value))
    const currentWord = computed<Word | null>(() => currentInQueue(queue.value))
    const sessionLength = computed(() => queue.value.items.length)
    const position = computed(() => Math.min(queue.value.position, sessionLength.value))

    const currentTechnique = computed<MemoryTechnique | null>(() => {
        if (!currentWord.value) return null

        return pickTechnique(queue.value.position, historyStore.lastAssessmentFor(currentWord.value.word), mode.value)
    })

    const currentMeanings = computed(() => (currentWord.value ? getMeanings(currentWord.value) : []))
    const currentMeaningTarget = computed(() => (currentWord.value ? meaningRecallTarget(currentWord.value) : { expectedCount: 0, accepted: [] }))

    /** Step 4 — Meaning Recall. Always asks for every verified meaning (brief §4.G); never silently accepts a subset as "done". */
    function submitMeaningRecall(inputs: string[]) {
        const word = currentWord.value
        if (!word) return null

        const result = checkMeaningRecall(inputs, currentMeaningTarget.value.accepted)
        const evidence = { mode: 'recall' as const, independent: true, verified: true, ctx: MEMORY_LAB_CTX, skill: 'vocabulary' as const }

        if (result.allCorrect) wordProgressStore.recordCorrect(word.word, word.courseId, word.lessonId, evidence)
        else wordProgressStore.recordWrong(word.word, word.courseId, word.lessonId, evidence)

        return result
    }

    /** Step 6 — Independent Use. A deterministic check (does the sentence actually contain the target word?) — never AI-graded, never assumed. */
    function submitSentenceProduction(sentence: string) {
        const word = currentWord.value
        if (!word) return false

        const usedWord = sentence.trim().length > 0 && sentence.toLowerCase().includes(word.word.toLowerCase())
        const evidence = { mode: 'production' as const, independent: true, verified: true, ctx: MEMORY_LAB_CTX, skill: 'vocabulary' as const }

        if (usedWord) wordProgressStore.recordCorrect(word.word, word.courseId, word.lessonId, evidence)
        else wordProgressStore.recordWrong(word.word, word.courseId, word.lessonId, evidence)

        return usedWord
    }

    /**
     * Step 3 — Repeat. A real speech attempt was made (the recognizer ran),
     * which is itself the speaking evidence — same rule used everywhere
     * else in the app (`careerEvidence.ts`, `conversationEvidence.ts`):
     * voice input always records as a 'correct' speaking event, with the
     * recognizer's own confidence carrying the real uncertainty. Whether
     * the TRANSCRIPT text matches the word is shown to the learner as
     * information only — never graded as right/wrong pronunciation, per
     * the brief ("do not claim phonetic accuracy if only transcript
     * comparison is available"). Never called when no voice attempt was
     * made (no STT support, or the learner skipped this step).
     */
    function recordRepeatAttempt(recognizerConfidence: number | null) {
        const word = currentWord.value
        if (!word) return

        performanceStore.record({
            skill: 'speaking',
            activityId: 'memory-lab-repeat',
            lessonId: word.word,
            result: 'correct',
            confidence: recognizerConfidence,
            context: 'everyday',
        })
    }

    /**
     * Step 7 — Memory Result. Subjective only — recorded separately from
     * the exercise evidence above. A 'difficult'/'forgot' word in an
     * intensive session is brought back later (never immediately next).
     */
    function recordSelfAssessment(assessment: SelfAssessment) {
        const word = currentWord.value
        if (!word) return

        historyStore.recordAssessment(word.word, assessment)

        if (mode.value === 'intensive' && (assessment === 'difficult' || assessment === 'forgot')) {
            queue.value = requeueDelayed(queue.value, word, item => item.word, DELAYED_REPETITION_GAP)
        }
    }

    function nextWord() {
        queue.value = advanceQueue(queue.value)
    }

    return {
        mode,
        started,
        sessionComplete,
        currentWord,
        currentTechnique,
        currentMeanings,
        currentMeaningTarget,
        sessionLength,
        position,
        startSession,
        submitMeaningRecall,
        submitSentenceProduction,
        recordRepeatAttempt,
        recordSelfAssessment,
        nextWord,
    }
}
