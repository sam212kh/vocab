import { describe, expect, it } from 'vitest'

import {
    appendAiTurn,
    appendLearnerTurn,
    currentStep,
    evidenceForScenarioStep,
    recordModelAnswer,
    revealHint,
    scenarioProgress,
    startScenario,
    stepAssistance,
    stepTranscript,
    turnsInCurrentStep,
    turnsLeftInStep,
} from './labSimulation'

import type { LabScenario, LabTurn } from '../types/engineeringLab'
import type { ModelAnswerHelp } from './aiClient'

const scenario: LabScenario = {
    id: 'api-incident',
    title: 'API Performance Incident',
    titlePersian: 'حادثهٔ کارایی API',
    role: 'teammate',
    learnerRole: 'Senior Backend Engineer',
    situation: 'An endpoint became slow.',
    situationPersian: 'یک نقطهٔ پایانی کند شده است.',
    concepts: [{ id: 'db-index', term: 'database index', facts: ['An index avoids a full table scan.'] }],
    steps: [
        { id: 's1', objective: 'Ask clarifying questions.', objectivePersian: '', aiOpening: 'The orders endpoint is slow.', expects: ['clarify'], maxTurns: 3, hint: 'Ask when it started.', hintPersian: '' },
        { id: 's2', objective: 'Explain a likely cause.', objectivePersian: '', aiOpening: 'What do you think it is?', expects: ['hypothesis'], maxTurns: 2, conceptIds: ['db-index'] },
    ],
    completionCriteria: 'A cause and a next step are agreed.',
}

const say = (state: ReturnType<typeof startScenario>, text: string, inputMethod: 'text' | 'voice' = 'text') =>
    appendLearnerTurn(scenario, state, { text, inputMethod, at: 1000 })

describe('scenario progression', () => {
    it('opens on the first step with the AI speaking first', () => {
        const state = startScenario(scenario, 500)

        expect(state).toMatchObject({ scenarioId: 'api-incident', stepIndex: 0, status: 'active' })
        expect(state.turns).toEqual([{ role: 'ai', text: 'The orders endpoint is slow.', stepId: 's1', at: 500 }])
        expect(currentStep(scenario, state)?.id).toBe('s1')
    })

    it('stays on the step while the objective is not met', () => {
        let state = say(startScenario(scenario, 0), 'When did it start?')
        const outcome = appendAiTurn(scenario, state, { reply: 'About an hour ago.', stepStatus: 'continue', at: 2000 })

        expect(outcome).toMatchObject({ stepEnded: false, finished: false })
        expect(outcome.state.stepIndex).toBe(0)
        expect(turnsInCurrentStep(scenario, outcome.state)).toBe(1)
        expect(turnsLeftInStep(scenario, outcome.state)).toBe(2)
    })

    it('advances and opens the next step when the objective is met', () => {
        const state = say(startScenario(scenario, 0), 'When did it start, and which endpoint?')
        const outcome = appendAiTurn(scenario, state, { reply: 'An hour ago, the orders list.', stepStatus: 'objective-met', at: 2000 })

        expect(outcome).toMatchObject({ stepEnded: true, stepIncomplete: false, finished: false })
        expect(outcome.state.metSteps).toEqual(['s1'])
        expect(currentStep(scenario, outcome.state)?.id).toBe('s2')
        expect(outcome.state.turns.at(-1)).toMatchObject({ role: 'ai', text: 'What do you think it is?', stepId: 's2' })
    })

    it('moves on when a step runs out of turns, marked incomplete rather than met', () => {
        let state = startScenario(scenario, 0)

        for (let i = 0; i < 3; i++) {
            state = say(state, `try ${i}`)
            state = appendAiTurn(scenario, state, { reply: 'Hmm.', stepStatus: 'continue', at: 2000 }).state
        }

        expect(state.incompleteSteps).toEqual(['s1'])
        expect(state.metSteps).toEqual([])
        expect(currentStep(scenario, state)?.id).toBe('s2')
    })

    it("a nudge does not end the step", () => {
        const state = say(startScenario(scenario, 0), 'I do not know.')
        const outcome = appendAiTurn(scenario, state, { reply: 'What would you check first?', stepStatus: 'needs-prompt', at: 2000 })

        expect(outcome.stepEnded).toBe(false)
        expect(outcome.state.stepIndex).toBe(0)
    })

    it('completes after the last step and then ignores further turns', () => {
        let state = say(startScenario(scenario, 0), 'q')
        state = appendAiTurn(scenario, state, { reply: 'ok', stepStatus: 'objective-met', at: 1 }).state
        state = say(state, 'A missing index.')

        const outcome = appendAiTurn(scenario, state, { reply: 'Agreed.', stepStatus: 'objective-met', at: 2 })

        expect(outcome.finished).toBe(true)
        expect(outcome.state.status).toBe('completed')
        expect(scenarioProgress(scenario, outcome.state)).toEqual({ done: 2, total: 2, met: 2 })

        expect(say(outcome.state, 'more').turns).toHaveLength(outcome.state.turns.length)
        expect(appendAiTurn(scenario, outcome.state, { reply: 'x', stepStatus: 'continue' }).state.turns).toHaveLength(outcome.state.turns.length)
    })

    it('ignores an empty learner turn', () => {
        const state = startScenario(scenario, 0)

        expect(say(state, '   ').turns).toHaveLength(1)
    })

    it('marks every turn after a revealed hint as assisted, and the step as not met', () => {
        let state = revealHint(startScenario(scenario, 0), 's1')
        state = say(state, 'When did it start?')

        expect(state.turns.at(-1)?.assisted).toBe(true)

        const outcome = appendAiTurn(scenario, state, { reply: 'ok', stepStatus: 'objective-met', at: 1 })

        expect(outcome.state.metSteps).toEqual([])
        expect(outcome.stepIncomplete).toBe(false)
    })

    it('persists a recorded model answer onto the step, as the strongest assistance tier', () => {
        const help: ModelAnswerHelp = {
            schemaVersion: 'model-answer-v1',
            modelAnswer: 'When did the slowdown start, and is it only the orders endpoint?',
            modelAnswerPersian: '',
            hint: '', hintPersian: '', opening: '', openingPersian: '',
            vocabulary: [], patterns: [], grammarNote: '', grammarNotePersian: '',
        }

        const state = recordModelAnswer(startScenario(scenario, 0), 's1', help)

        expect(state.stepModelAnswers?.s1).toEqual(help)
        expect(state.modelAnsweredSteps).toEqual(['s1'])
        expect(stepAssistance(state, 's1')).toBe('model')
    })

    it('gives the gateway only the current step transcript', () => {
        let state = say(startScenario(scenario, 0), 'first step question')
        state = appendAiTurn(scenario, state, { reply: 'ok', stepStatus: 'objective-met', at: 1 }).state
        state = say(state, 'second step answer')

        expect(stepTranscript(scenario, state).map(turn => turn.text)).toEqual(['What do you think it is?', 'second step answer'])
    })
})

describe('evidenceForScenarioStep', () => {
    const learnerTurns: LabTurn[] = [{ role: 'learner', text: 'A missing index.', stepId: 's2', at: 1, inputMethod: 'text', voiceConfidence: null }]
    const step = scenario.steps[1]

    it('records unscripted use at application level', () => {
        const { evidence } = evidenceForScenarioStep({ scenario, step, met: true, assisted: false, learnerTurns, technical: 'correct' })

        expect(evidence.map(entry => entry.key)).toEqual([
            'objective:engineering-lab/scenario/api-incident#s2',
            'concept:db-index',
        ])
        expect(evidence.every(entry => entry.mode === 'application' && entry.independent && entry.verified)).toBe(true)
    })

    it('keeps a missed objective and a correct technical point separate', () => {
        const { evidence } = evidenceForScenarioStep({ scenario, step, met: false, assisted: false, learnerTurns, technical: 'correct' })

        expect(evidence.find(entry => entry.kind === 'objective')?.ok).toBe(false)
        expect(evidence.find(entry => entry.kind === 'concept')?.ok).toBe(true)
    })

    it('writes no concept evidence without a verdict or without a concept', () => {
        expect(evidenceForScenarioStep({ scenario, step, met: true, assisted: false, learnerTurns, technical: 'cannot-judge' }).evidence).toHaveLength(1)
        expect(evidenceForScenarioStep({ scenario, step, met: true, assisted: false, learnerTurns }).evidence).toHaveLength(1)
        expect(evidenceForScenarioStep({ scenario, step: scenario.steps[0], met: true, assisted: false, learnerTurns, technical: 'correct' }).evidence).toHaveLength(1)
    })

    it('a hinted step is recorded but never independent', () => {
        const { evidence } = evidenceForScenarioStep({ scenario, step, met: true, assisted: true, learnerTurns })

        expect(evidence[0].independent).toBe(false)
    })

    it('only a spoken turn produces speaking evidence', () => {
        const typed = evidenceForScenarioStep({ scenario, step, met: true, assisted: false, learnerTurns })
        const spoken = evidenceForScenarioStep({
            scenario, step, met: true, assisted: false,
            learnerTurns: [{ ...learnerTurns[0], inputMethod: 'voice', voiceConfidence: 0.8 }],
        })

        expect(typed.performance[0].skill).toBe('writing')
        expect(spoken.performance[0]).toMatchObject({ skill: 'speaking', confidence: 0.8, context: 'professional' })
    })

    it('records nothing when the learner never spoke in the step', () => {
        expect(evidenceForScenarioStep({ scenario, step, met: true, assisted: false, learnerTurns: [] })).toEqual({ evidence: [], performance: [] })
    })
})
