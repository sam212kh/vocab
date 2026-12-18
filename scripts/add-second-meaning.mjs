// Appends a second, synonymous Persian rendering to every word/phrase whose
// `meaning` currently holds only one sense, matching the existing convention
// already used by ~377 entries (senses joined with "؛"). Driven by a mapping
// file of { "<word lowercased>": "<second Persian phrase>" } so the actual
// translations are reviewed as data, not buried in script logic.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const mappingPath = process.argv[2]
if (!mappingPath) {
    console.error('usage: node scripts/add-second-meaning.mjs <mapping.json> [--dry-run]')
    process.exit(1)
}
const dryRun = process.argv.includes('--dry-run')
const mapping = JSON.parse(readFileSync(mappingPath, 'utf8'))

function walk(dir, out) {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p, out)
        else if (name.endsWith('.json')) out.push(p)
    }
}

const files = []
walk('public/data', files)

let filesChanged = 0
let entriesChanged = 0
const touchedWords = new Set()

for (const file of files) {
    const raw = readFileSync(file, 'utf8')
    let json
    try {
        json = JSON.parse(raw)
    } catch {
        continue
    }
    const words = Array.isArray(json.words) ? json.words : Array.isArray(json) ? json : null
    if (!words) continue

    let changed = false
    for (const w of words) {
        if (!w || typeof w !== 'object' || typeof w.word !== 'string' || typeof w.meaning !== 'string') continue
        const key = w.word.trim().toLowerCase()
        const second = mapping[key]
        if (!second) continue
        const senses = w.meaning.split(/[؛;]/).map(s => s.trim()).filter(Boolean)
        if (senses.length >= 2) continue
        w.meaning = `${w.meaning.trim()}؛ ${second.trim()}`
        changed = true
        entriesChanged++
        touchedWords.add(key)
    }

    if (changed) {
        filesChanged++
        if (!dryRun) writeFileSync(file, JSON.stringify(json, null, 2) + '\n')
    }
}

console.log(`${dryRun ? '[dry-run] ' : ''}files changed: ${filesChanged}`)
console.log(`entries changed: ${entriesChanged}`)
console.log(`unique words touched: ${touchedWords.size}`)
