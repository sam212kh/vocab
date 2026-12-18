import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { createVersionedRepository } from '../persistence/versionedStorage'

/**
 * Coach conversations: every question-and-answer exchange is saved, and any
 * past conversation can be reopened and continued. Voice evidence follows the
 * shared honesty rule: a typed message is never recorded as spoken.
 */

export interface CoachMessage {
    id: string
    role: 'learner' | 'coach'
    text: string
    /** Learner messages only. A typed message is never speaking evidence. */
    inputMethod: 'text' | 'voice' | null
    /** Recognizer confidence for voice input (0-1), null otherwise. */
    voiceConfidence: number | null
    at: number
}

export interface CoachConversation {
    id: string
    startedAt: number
    endedAt: number | null
    messages: CoachMessage[]
}

const STORAGE_KEY = 'english-upgrade-coach-history'

const STORAGE_VERSION = 1

/** localStorage budget: keep the most recent conversations only. */
const MAX_CONVERSATIONS = 40

/** Per-conversation message cap — very long chats get trimmed from the front. */
const MAX_MESSAGES_PER_CONVERSATION = 120

const repository = createVersionedRepository<CoachConversation[]>({
    key: STORAGE_KEY,
    version: STORAGE_VERSION,
    defaultValue: () => [],
    migrate: migrateStored,
})

export const useCoachHistoryStore = defineStore('coachHistory', () => {
    const { value: initial } = repository.load()

    const conversations = ref<CoachConversation[]>(initial)

    const activeConversation = computed(() =>
        conversations.value.find(conversation => conversation.endedAt === null) ?? null
    )

    const pastConversations = computed(() =>
        conversations.value
            .filter(conversation => conversation.endedAt !== null && conversation.messages.some(message => message.role === 'learner'))
            .sort((a, b) => b.startedAt - a.startedAt)
    )

    /* Date.now() alone collides when two conversations start in the same
     * millisecond — ids must be unique or append targets the wrong one. */
    let conversationSequence = 0
    let messageSequence = 0

    function startConversation(): CoachConversation {
        /* One active conversation at a time — ending any dangling one first. */
        for (const conversation of conversations.value) {
            if (conversation.endedAt === null) conversation.endedAt = Date.now()
        }

        const conversation: CoachConversation = {
            id: `coach-${Date.now()}-${conversationSequence++}`,
            startedAt: Date.now(),
            endedAt: null,
            messages: [],
        }

        conversations.value.push(conversation)

        if (conversations.value.length > MAX_CONVERSATIONS) {
            /* Oldest ended conversations go first; never drop the active one. */
            const removable = conversations.value
                .filter(item => item.endedAt !== null)
                .sort((a, b) => a.startedAt - b.startedAt)

            while (conversations.value.length > MAX_CONVERSATIONS && removable.length) {
                const victim = removable.shift()!
                conversations.value = conversations.value.filter(item => item.id !== victim.id)
            }
        }

        save()

        return conversation
    }

    function appendMessage(
        conversationId: string,
        message: Pick<CoachMessage, 'role' | 'text' | 'inputMethod' | 'voiceConfidence'>
    ): CoachMessage | null {
        const conversation = conversations.value.find(item => item.id === conversationId)

        if (!conversation || conversation.endedAt !== null) return null

        const full: CoachMessage = {
            ...message,
            id: `${conversationId}-m${conversation.messages.length}-${messageSequence++}`,
            at: Date.now(),
        }

        conversation.messages.push(full)

        if (conversation.messages.length > MAX_MESSAGES_PER_CONVERSATION) {
            conversation.messages = conversation.messages.slice(-MAX_MESSAGES_PER_CONVERSATION)
        }

        save()

        return full
    }

    /** Reopens a saved conversation so it can be continued. */
    function resumeConversation(conversationId: string) {
        const conversation = conversations.value.find(item => item.id === conversationId)

        if (!conversation) return

        for (const other of conversations.value) {
            if (other.id !== conversationId && other.endedAt === null) other.endedAt = Date.now()
        }

        conversation.endedAt = null
        save()
    }

    function endConversation(conversationId: string) {
        const conversation = conversations.value.find(item => item.id === conversationId)

        if (!conversation) return

        conversation.endedAt = Date.now()
        save()
    }

    /** Deletes the conversation AND everything stored about it here. */
    function deleteConversation(conversationId: string) {
        conversations.value = conversations.value.filter(item => item.id !== conversationId)
        save()
    }

    function clear() {
        conversations.value = []
        save()
    }

    function save() {
        repository.save(conversations.value)
    }

    return {
        conversations,
        activeConversation,
        pastConversations,
        startConversation,
        appendMessage,
        resumeConversation,
        endConversation,
        deleteConversation,
        clear,
    }
})

function migrateStored(raw: unknown, _storedVersion: number | null): CoachConversation[] {
    if (!Array.isArray(raw)) {
        return []
    }

    return raw.filter(
        (item): item is CoachConversation =>
            !!item &&
            typeof item === 'object' &&
            typeof (item as CoachConversation).id === 'string' &&
            Array.isArray((item as CoachConversation).messages)
    )
}
