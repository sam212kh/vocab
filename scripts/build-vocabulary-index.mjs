// Usage: node scripts/build-vocabulary-index.mjs [--check]
// Generates public/data/vocabulary-index.json: word/lemma/expression -> which of the
// 372 lesson files actually contain it. Lets a single-word lookup fetch just that
// lesson instead of scanning the whole library (see src/services/hardWordsLookup.ts).
// --check fails (exit 1) when the committed file is out of date instead of writing it.
import { readFileSync, writeFileSync } from 'node:fs'

import { normalizeLookupForm } from '../src/services/vocabularyResolver.ts'
import { loadRepoContent } from './content-load.mjs'

const OUT = 'public/data/vocabulary-index.json'
const { json } = loadRepoContent()
const manifest = json['manifest.json']

const index = {}

function addKey(key, location) {
    if (!key) return
    const list = (index[key] ??= [])
    if (!list.some(l => l.courseId === location.courseId && l.lessonId === location.lessonId)) list.push(location)
}

for (const course of manifest.courses) {
    for (const lesson of course.lessons) {
        const file = lesson.file.replace(/^\.\//, '')
        const words = json[file]
        if (!Array.isArray(words)) continue

        const location = { courseId: course.id, lessonId: lesson.id }

        for (const word of words) {
            if (!word || typeof word.word !== 'string') continue
            addKey(normalizeLookupForm(word.word), location)
            if (word.lemma) addKey(normalizeLookupForm(word.lemma), location)
            for (const expression of [...(word.collocations ?? []), ...(word.relatedExpressions ?? [])]) {
                if (typeof expression === 'string') addKey(expression.trim().toLowerCase(), location)
            }
        }
    }
}

const body = JSON.stringify({ version: 1, index }, null, 1) + '\n'

if (process.argv.includes('--check')) {
    let current = ''

    try {
        current = readFileSync(OUT, 'utf8')
    } catch { /* missing counts as out of date */ }

    if (current !== body) {
        console.error(`${OUT} is out of date. Run: npm run build:vocabulary-index`)
        process.exit(1)
    }

    console.log(`${OUT} is up to date`)
} else {
    writeFileSync(OUT, body)
    console.log(`wrote ${OUT} (${Object.keys(index).length} keys)`)
}
