import { describe, expect, it } from 'vitest'

import { buildIntegratedUnits } from './integratedCurriculum'

describe('integrated curriculum', () => {
    it('connects authored sources by topic signals and keeps unavailable skills absent', () => {
        const units = buildIntegratedUnits({
            realLife: [{ id: 'preparing-breakfast', title: 'Preparing Breakfast', titlePersian: 'آماده کردن صبحانه', category: 'kitchen', learningObjectives: [{ text: 'Talk about breakfast food and preparation', textPersian: 'درباره صبحانه صحبت کن' }] }],
            grammar: [{ id: 'present-simple', title: 'Present Simple', category: 'Tenses', learningObjectives: [{ text: 'Use present simple for routines' }] }],
            listening: [{ id: 'everyday-sentences', title: 'Everyday Sentences', learningObjectives: [{ text: 'Understand daily routines' }] }],
            reading: [],
            speaking: [{ id: 'daily-work', title: 'Talking About Your Work Day', learningObjectives: [{ text: 'Describe your day' }] }],
            writing: [{ id: 'describe-routine', title: 'My Morning Routine', learningObjectives: [{ text: 'Describe your morning routine' }] }],
        })

        expect(units[0].skills).toEqual(expect.arrayContaining(['grammar', 'listening', 'speaking', 'writing']))
        expect(units[0].sources.some(source => source.id === 'describe-routine')).toBe(true)
        expect(units[0].skills).not.toContain('reading')
    })
})
