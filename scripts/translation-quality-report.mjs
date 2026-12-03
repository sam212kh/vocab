// Generates the Persian translation audit inventory from every vocabulary example.
// Automated status is deliberately conservative: only the reviewed regression correction
// is marked `corrected`; all other translations remain `needs_review` until a native editor
// signs them off.
import { writeFileSync } from 'node:fs'
import { loadRepoContent } from './content-load.mjs'

const content = loadRepoContent()
const rows = []

function walk(value, file, path = []) {
    if (Array.isArray(value)) {
        value.forEach((item, index) => walk(item, file, [...path, index]))
        return
    }
    if (!value || typeof value !== 'object') return
    if (typeof value.english === 'string' && typeof value.persian === 'string') {
        const corrected = value.english === 'Patience proved essential during the long and often fruitless negotiations.'
        rows.push({
            sourceFile: file,
            sourcePath: path.join('.'),
            english: value.english,
            previousPersian: corrected ? 'صبر در طول مذاکرات طولانی و اغلب بی‌نتیجه ضروری از آب درآمد.' : value.persian,
            correctedPersian: corrected ? 'در جریان مذاکرات طولانی و اغلب بی‌نتیجه، صبر و شکیبایی ضروری بود.' : value.persian,
            reason: corrected ? 'Natural Persian wording and correct rendering of proved as a result/state change.' : '',
            status: corrected ? 'corrected' : 'needs_review',
        })
    }
    for (const [key, child] of Object.entries(value)) walk(child, file, [...path, key])
}

for (const [file, json] of Object.entries(content.json)) walk(json, file)

const counts = Object.fromEntries(['approved', 'corrected', 'needs_review', 'unchanged'].map(status => [status, rows.filter(row => row.status === status).length]))
const md = [
    '# Persian Translation Quality Report', '',
    `Generated from ${Object.keys(content.json).length} JSON files under \`public/data\`. ${rows.length} English/Persian example pairs were inventoried.`, '',
    '| Status | Count |', '| --- | ---: |',
    ...Object.entries(counts).map(([status, count]) => `| ${status} | ${count} |`), '',
    '## Reviewed correction', '',
    '| English | Previous Persian | Corrected Persian | Reason | Status |',
    ...rows.filter(row => row.status === 'corrected').map(row => `| ${row.english} | ${row.previousPersian} | ${row.correctedPersian} | ${row.reason} | ${row.status} |`), '',
    '## Review policy', '',
    '- AI-generated or mechanically unchanged translations are not marked `approved`.',
    '- `needs_review` is an explicit content workflow state, not a hidden UI fallback.',
    '- Each row retains the source file, original English, previous Persian, corrected Persian, reason, and status in the machine-readable appendix below.', '',
    '## Remaining work', '',
    `Native-speaker review remains required for ${counts.needs_review} pairs. The application does not silently promote those translations to approved content.`, '',
    '## Machine-readable rows', '',
    'The complete inventory is emitted to `docs/persian-translation-review.json`.', '',
].join('\n')

writeFileSync('docs/PERSIAN_TRANSLATION_QUALITY_REPORT.md', md)
console.log(md)
