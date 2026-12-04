import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createVersionedRepository } from '../persistence/versionedStorage'

/**
 * Safe user preferences only — provider choice, model name, languages,
 * detail level. API keys and provider credentials live exclusively in the
 * AI gateway's server environment and are never stored here.
 */

/**
 * Only 'cloud' is selectable in the UI — it routes through the server's AI
 * gateway. 'ollama' remains in the type because the server still accepts it
 * for a local development deployment, but this app never requests it.
 */
export type AIProviderId = 'ollama' | 'cloud'

export type AIExplanationLanguage = 'persian' | 'english' | 'follow-profile'

export type AIFeedbackDetail = 'concise' | 'standard' | 'detailed'

export interface AISettings {
    enabled: boolean
    provider: AIProviderId
    /** Empty string = use the server's default model for the provider. */
    model: string
    explanationLanguage: AIExplanationLanguage
    feedbackDetail: AIFeedbackDetail
    /**
     * Allow the gateway's configured fallback provider when the chosen one
     * fails. Off by default: the learner's text is never sent to a provider
     * they did not pick unless they opted in.
     */
    allowFallback: boolean
}

const STORAGE_KEY = 'english-upgrade-ai-settings'

/**
 * v2 dropped Ollama. The deployed gateway (ais.tetraflow.cloud) only has the
 * cloud provider configured, so a stored `provider: 'ollama'` produced
 * `not-configured` on every request. The migration rewrites it to 'cloud'.
 */
const STORAGE_VERSION = 2

function defaults(): AISettings {
    return {
        enabled: true,
        provider: 'cloud',
        model: '',
        explanationLanguage: 'follow-profile',
        feedbackDetail: 'standard',
        allowFallback: false,
    }
}

const repository = createVersionedRepository<AISettings>({
    key: STORAGE_KEY,
    version: STORAGE_VERSION,
    defaultValue: defaults,
    migrate: migrateStored,
})

export const useAISettingsStore = defineStore('aiSettings', () => {
    const { value: initial } = repository.load()

    const settings = ref<AISettings>(initial)

    function update(patch: Partial<AISettings>) {
        settings.value = { ...settings.value, ...patch }
        repository.save(settings.value)
    }

    return {
        settings,
        update,
    }
})

function migrateStored(raw: unknown, _storedVersion: number | null): AISettings {
    const fallback = defaults()

    if (!raw || typeof raw !== 'object') {
        return fallback
    }

    const value = raw as Partial<AISettings>

    return {
        enabled: typeof value.enabled === 'boolean' ? value.enabled : fallback.enabled,
        /* Ollama is no longer offered; any stored value becomes 'cloud'. */
        provider: 'cloud',
        model: typeof value.model === 'string' ? value.model : '',
        explanationLanguage:
            value.explanationLanguage === 'persian' || value.explanationLanguage === 'english'
                ? value.explanationLanguage
                : 'follow-profile',
        feedbackDetail:
            value.feedbackDetail === 'concise' || value.feedbackDetail === 'detailed'
                ? value.feedbackDetail
                : 'standard',
        allowFallback: value.allowFallback === true,
    }
}
