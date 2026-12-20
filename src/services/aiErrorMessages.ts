import { AIClientError } from './aiClient'
import { useLocale } from './locale'

const CODES = [
    'gateway-unreachable',
    'unreachable',
    'timeout',
    'model-unavailable',
    'auth',
    'rate-limited',
    'invalid-model-output',
    'bad-request',
    'provider-error',
    'empty-response',
] as const

/**
 * Maps an AI failure to a fixed, learner-safe message keyed by error code,
 * localized to the learner's current locale (English/Persian).
 * Never echoes `err.message` (which can carry server/provider text).
 */
export function describeAIError(err: unknown): string {
    const { t } = useLocale()
    const code = err instanceof AIClientError && (CODES as readonly string[]).includes(err.code) ? err.code : 'generic'

    return t(`ai.error.${code}`)
}
