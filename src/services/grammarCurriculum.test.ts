import { describe, expect, it } from 'vitest'

import { buildGrammarCurriculum, exerciseStage } from './grammarCurriculum'
import type { GrammarManifest } from '../types/grammar'

const manifest: GrammarManifest = {
    version: 1,
    topics: [
        { id: 'present-simple', title: 'Present Simple', cefrLevel: 'A1', category: 'Tenses', file: 'present-simple.json', learningObjectives: [{ id: 'habit', text: 'Talk about habits' }] },
        { id: 'be-and-questions', title: 'Be', cefrLevel: 'A1', category: 'Basics', file: 'be.json', learningObjectives: [] },
        { id: 'future-forms', title: 'Future', cefrLevel: 'A2', category: 'Tenses', file: 'future.json', learningObjectives: [] },
    ],
}

describe('grammar curriculum', () => {
    it('orders foundations before later topics and preserves objective ids', () => {
        const curriculum = buildGrammarCurriculum(manifest)

        expect(curriculum.map(item => item.topicId)).toEqual(['be-and-questions', 'present-simple', 'future-forms'])
        expect(curriculum[0].prerequisiteIds).toEqual([])
        expect(curriculum[1].prerequisiteIds).toEqual(['be-and-questions'])
        expect(curriculum[1].objectiveIds).toEqual(['habit'])
    })

    it('classifies existing exercise types without creating a second validator', () => {
        expect(exerciseStage('multiple-choice')).toBe('guided')
        expect(exerciseStage('short-answer')).toBe('independent')
        expect(exerciseStage('writing-response')).toBe('transfer')
    })
})
