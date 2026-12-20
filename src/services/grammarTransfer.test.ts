import { describe, expect, it } from 'vitest'

import { grammarTransferEvidence, transferTasksFor } from './grammarTransfer'
import type { GrammarTopic } from '../types/grammar'

const topic: GrammarTopic = {
    id: 'present-simple', title: 'Present Simple', explanation: 'e', examples: [],
    pattern: { id: 'ps', structure: 'Subject + verb', situation: 'routines', meaning: 'habits' },
    transfers: [{ id: 'speak', mode: 'speaking', situation: 'work', prompt: 'Describe your routine', targetPatternId: 'ps' }],
    exercises: [],
}

describe('grammar transfer', () => {
    it('filters tasks for an existing communication mode', () => {
        expect(transferTasksFor(topic, 'speaking')).toHaveLength(1)
        expect(transferTasksFor(topic, 'writing')).toHaveLength(0)
    })

    it('records verified independent application in the shared evidence shape', () => {
        expect(grammarTransferEvidence(topic, topic.transfers![0], true, true, true, 10)).toMatchObject({
            key: 'pattern:ps', mode: 'application', kind: 'pattern', independent: true, verified: true, ctx: 'present-simple/speak', skill: 'speaking', at: 10,
        })
    })
})
