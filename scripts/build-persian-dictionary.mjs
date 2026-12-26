// Usage: node scripts/build-persian-dictionary.mjs [--check]
// Generates public/data/dictionary/en-fa.json: a local, offline English->Persian
// word/phrase dictionary, so ordinary vocabulary lookups work without the AI
// gateway. Source: the "english-persian-dictionary" npm package (Apache-2.0,
// see docs/PERSIAN_DICTIONARY_ATTRIBUTION.md). --check fails (exit 1) when the
// committed file is out of date instead of writing it.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

import source from '../node_modules/english-persian-dictionary/index.json' with { type: 'json' }
import sourcePackage from '../node_modules/english-persian-dictionary/package.json' with { type: 'json' }

const OUT = 'public/data/dictionary/en-fa.json'
const MAX_SENSES = 6

const entries = new Map()

for (const [rawWord, rawMeanings] of Object.entries(source)) {
    const key = rawWord.normalize('NFC').trim().toLowerCase()
    if (!key) continue

    const meanings = entries.get(key) ?? []
    for (const meaning of rawMeanings) {
        const trimmed = meaning.trim()
        if (trimmed && !meanings.includes(trimmed)) meanings.push(trimmed)
    }
    entries.set(key, meanings)
}

const dictionary = Object.fromEntries(
    [...entries.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, meanings]) => [key, meanings.slice(0, MAX_SENSES)])
)

const body = JSON.stringify({
    version: 1,
    source: 'english-persian-dictionary',
    sourceVersion: sourcePackage.version,
    license: sourcePackage.license,
    entries: dictionary,
}) + '\n'

if (process.argv.includes('--check')) {
    let current = ''

    try {
        current = readFileSync(OUT, 'utf8')
    } catch { /* missing counts as out of date */ }

    if (current !== body) {
        console.error(`${OUT} is out of date. Run: npm run build:persian-dictionary`)
        process.exit(1)
    }

    console.log(`${OUT} is up to date (${Object.keys(dictionary).length} headwords)`)
} else {
    mkdirSync('public/data/dictionary', { recursive: true })
    writeFileSync(OUT, body)
    console.log(`wrote ${OUT} (${Object.keys(dictionary).length} headwords)`)
}
