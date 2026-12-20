import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'

/**
 * The browser must never receive a Gateway, APInex, admin or provider credential.
 * `ai-service/config.mjs` refuses to START with a secret in a VITE_ variable; this suite
 * guards the other direction — that no client-side source reads one or talks to the
 * Gateway directly, which is how such a key would come to be needed in the first place.
 */

function sourceFiles(dir: string, acc: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        const path = `${dir}/${name}`

        if (statSync(path).isDirectory()) sourceFiles(path, acc)
        else if (/\.(ts|vue|js)$/.test(name)) acc.push(path)
    }

    return acc
}

const files = sourceFiles('src')
const read = (path: string) => readFileSync(path, 'utf8')

describe('client bundle cannot carry a gateway credential', () => {
    it('reads no secret-shaped VITE_ variable anywhere in src/', () => {
        const offenders = files.filter(path => /import\.meta\.env\.VITE_[A-Z_]*(API_KEY|SECRET|TOKEN|PASSWORD)/.test(read(path)))

        expect(offenders).toEqual([])
    })

    it('never names a server-side gateway variable in client code', () => {
        const offenders = files.filter(path => /AI_GATEWAY_API_KEY|CLOUD_API_KEY|APINEX/i.test(read(path)))

        expect(offenders).toEqual([])
    })

    it('never calls the Gateway host directly from the browser', () => {
        /* All AI traffic goes through this app's own /api/ai/* proxy, which holds the key. */
        const offenders = files.filter(path => /ai\.tetraflow\.cloud/.test(read(path)))

        expect(offenders).toEqual([])
    })

    it('hardcodes no provider-specific model id in a component', () => {
        /* e.g. "free/gemini-4-hydrogen" — model choice is backend configuration. */
        const components = files.filter(path => path.endsWith('.vue'))
        const offenders = components.filter(path => /\bfree\/[a-z0-9-]+\b|gemini-\d/i.test(read(path)))

        expect(offenders).toEqual([])
    })
})
