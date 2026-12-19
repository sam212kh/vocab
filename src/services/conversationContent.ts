import type { RoleplayScenario, ScenarioManifest } from '../types/conversation'

/** In-memory, per-session cache — same fix as vocabulary.ts's loadManifest: static content, so every view mount re-fetching it over the network is pure waste. */
let scenariosPromise: Promise<RoleplayScenario[]> | null = null

export function clearConversationContentCache(): void {
    scenariosPromise = null
}

async function fetchScenarios(): Promise<RoleplayScenario[]> {
    const response = await fetch('/data/conversation/scenarios.json')

    if (!response.ok) {
        throw new Error(`Could not load conversation scenarios (${response.status})`)
    }

    /*
     * A missing file behind an SPA/nginx history fallback returns the HTML
     * index page with HTTP 200 — JSON.parse then fails with a cryptic
     * "unexpected character" error. Detect that case and say what is
     * actually wrong (see DEPLOY.md: public/data must be deployed).
     */
    const raw = await response.text()

    let manifest: ScenarioManifest

    try {
        manifest = JSON.parse(raw) as ScenarioManifest
    } catch {
        throw new Error(
            'Roleplay scenarios are missing on this server (/data/conversation/scenarios.json returned a non-JSON page). ' +
            'Deploy the latest public/data content — other conversation modes still work.'
        )
    }

    if (!manifest || !Array.isArray(manifest.scenarios)) {
        throw new Error('Invalid scenario manifest format')
    }

    return manifest.scenarios
}

export function loadScenarios(): Promise<RoleplayScenario[]> {
    if (!scenariosPromise) {
        scenariosPromise = fetchScenarios().catch(error => {
            scenariosPromise = null
            throw error
        })
    }

    return scenariosPromise
}
