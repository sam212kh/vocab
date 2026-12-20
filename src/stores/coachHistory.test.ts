import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useCoachHistoryStore } from './coachHistory'

import type { CoachMessage } from './coachHistory'

beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
})

function learnerMessage(text: string): Omit<CoachMessage, 'id' | 'at'> {
    return { role: 'learner', text, inputMethod: 'text', voiceConfidence: null }
}

function coachMessage(text: string): Omit<CoachMessage, 'id' | 'at'> {
    return { role: 'coach', text, inputMethod: null, voiceConfidence: null }
}

describe('coachHistory store', () => {
    it('saves every message and tracks the active conversation', () => {
        const store = useCoachHistoryStore()
        const conversation = store.startConversation()

        expect(store.activeConversation?.id).toBe(conversation.id)

        store.appendMessage(conversation.id, learnerMessage('Why do I keep this mistake?'))
        store.appendMessage(conversation.id, coachMessage('Because the habit differs from the rule.'))

        expect(conversation.messages).toHaveLength(2)
        expect(conversation.messages[0].role).toBe('learner')
        expect(conversation.messages[1].role).toBe('coach')
    })

    it('refuses to append to an ended conversation', () => {
        const store = useCoachHistoryStore()
        const conversation = store.startConversation()

        store.endConversation(conversation.id)

        expect(store.appendMessage(conversation.id, learnerMessage('hello?'))).toBeNull()
        expect(conversation.messages).toHaveLength(0)
    })

    it('reopens a saved conversation so it can be continued', () => {
        const store = useCoachHistoryStore()
        const first = store.startConversation()

        store.appendMessage(first.id, learnerMessage('Hi'))
        store.endConversation(first.id)

        expect(store.pastConversations).toHaveLength(1)

        store.resumeConversation(first.id)

        expect(store.activeConversation?.id).toBe(first.id)
        expect(first.endedAt).toBeNull()

        expect(store.appendMessage(first.id, learnerMessage('Continue please'))).not.toBeNull()
    })

    it('starting a new conversation ends any dangling active one', () => {
        const store = useCoachHistoryStore()
        const first = store.startConversation()
        const second = store.startConversation()

        expect(store.conversations.find(item => item.id === first.id)?.endedAt).not.toBeNull()
        expect(store.activeConversation?.id).toBe(second.id)
    })

    it('persists across reloads and deletes on request', () => {
        const store = useCoachHistoryStore()
        const conversation = store.startConversation()

        store.appendMessage(conversation.id, learnerMessage('Keep me'))

        setActivePinia(createPinia())

        const reloaded = useCoachHistoryStore()

        expect(reloaded.conversations[0].messages[0].text).toBe('Keep me')

        reloaded.deleteConversation(conversation.id)

        expect(reloaded.conversations).toHaveLength(0)
    })

    it('caps messages per conversation without losing the newest', () => {
        const store = useCoachHistoryStore()
        const conversation = store.startConversation()

        for (let i = 0; i < 130; i++) {
            store.appendMessage(conversation.id, learnerMessage(`m${i}`))
        }

        expect(conversation.messages.length).toBeLessThanOrEqual(120)
        expect(conversation.messages.at(-1)?.text).toBe('m129')
    })

    it('drops empty conversations from the past list and sanitizes corrupt storage', () => {
        const store = useCoachHistoryStore()
        const empty = store.startConversation()

        store.endConversation(empty.id)

        expect(store.pastConversations).toHaveLength(0)

        setActivePinia(createPinia())
        localStorage.setItem('english-upgrade-coach-history', JSON.stringify([{ nonsense: true }, 'nope']))

        const migrated = useCoachHistoryStore()

        expect(migrated.conversations).toHaveLength(0)
    })
})
