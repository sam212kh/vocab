import { describe, expect, it } from 'vitest'

import { setLocale, translationKeys, useLocale } from './locale'

describe('Engineering Lab localization', () => {
    it('has a Persian value for every UI key, without leftover English words', () => {
        const { t } = useLocale()
        const keys = [...translationKeys('lab.'), 'nav.engineeringLab']

        expect(keys.length).toBeGreaterThan(40)

        setLocale('fa')

        for (const key of keys) {
            expect(t(key), key).not.toBe(key)
            expect(t(key).replace(/\{[^}]+\}/g, '')).not.toMatch(/[A-Za-z]{4,}/)
        }

        setLocale('en')
    })
})
