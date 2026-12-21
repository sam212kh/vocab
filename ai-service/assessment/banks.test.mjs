import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { sanitizeItem, scoreAnswer } from './scoring.mjs'
import { CEFR_LADDER } from './engine.mjs'

/**
 * Content-integrity suite for the pilot assessment banks. Structural
 * checks + every canonical answer round-tripped through the REAL
 * server-side scoring + answer-key leak checks.
 */

const here = dirname(fileURLToPath(import.meta.url))
const banksDir = join(here, 'banks')
const projectRoot = join(here, '..', '..')

const PILOT_SKILLS = ['grammar', 'vocabulary']
const PILOT_LEVELS = ['A1', 'A2', 'B1', 'B2']
const MIN_ITEMS_PER_LEVEL = 12
const MIN_TYPES_PER_LEVEL = 3

const TEXT_TYPES = new Set(['fill-blank', 'translation', 'short-answer', 'dictation', 'grammar-correction'])
const CHOICE_TYPES = new Set(['multiple-choice', 'listening-comprehension', 'reading-comprehension'])
const VALID_TYPES = new Set([...TEXT_TYPES, ...CHOICE_TYPES, 'sentence-ordering', 'matching'])

function loadBank(skill) {
  return JSON.parse(readFileSync(join(banksDir, `${skill}.json`), 'utf-8'))
}

const banks = Object.fromEntries(PILOT_SKILLS.map(skill => [skill, loadBank(skill)]))

test('banks live server-side, never under public/ or src/', () => {
  assert.ok(!banksDir.includes(`${join('public')}${'/'}`), 'banks must not be under public/')

  for (const skill of PILOT_SKILLS) {
    assert.ok(!existsSync(join(projectRoot, 'public', 'data', 'assessment', `${skill}.json`)))
    assert.ok(!existsSync(join(projectRoot, 'src', 'data', 'assessment', `${skill}.json`)))
  }
})

test('every item has required, well-formed metadata', () => {
  for (const skill of PILOT_SKILLS) {
    for (const item of banks[skill].items) {
      const label = `${skill}/${item.id}`

      assert.ok(typeof item.id === 'string' && item.id.length > 3, `${label}: id`)
      assert.equal(item.skill, skill, `${label}: skill`)
      assert.ok(CEFR_LADDER.includes(item.cefrLevel), `${label}: single valid cefrLevel`)
      assert.ok(VALID_TYPES.has(item.type), `${label}: valid type`)
      assert.ok(Number.isInteger(item.difficulty) && item.difficulty >= 1 && item.difficulty <= 5, `${label}: difficulty 1-5`)
      assert.ok(typeof item.topic === 'string' && item.topic.length > 2, `${label}: topic`)
      assert.ok(typeof item.explanation === 'string' && item.explanation.length > 5, `${label}: explanation`)
      assert.ok(typeof item.explanationPersian === 'string' && item.explanationPersian.length > 3, `${label}: Persian explanation`)
      assert.ok(/[؀-ۿ]/.test(item.explanationPersian), `${label}: Persian explanation contains Persian script`)

      if (CHOICE_TYPES.has(item.type)) {
        assert.ok(item.options.length >= 3, `${label}: >=3 options`)
        assert.ok(Number.isInteger(item.correctIndex) && item.correctIndex >= 0 && item.correctIndex < item.options.length, `${label}: correctIndex in range`)
        assert.equal(new Set(item.options).size, item.options.length, `${label}: options unique`)
        assert.ok(item.prompt.length > 5, `${label}: prompt`)
      }

      if (TEXT_TYPES.has(item.type)) {
        assert.ok(Array.isArray(item.acceptedAnswers) && item.acceptedAnswers.length > 0, `${label}: acceptedAnswers`)
        assert.ok(item.acceptedAnswers.every(answer => typeof answer === 'string' && answer.trim()), `${label}: non-empty answers`)
      }

      if (item.type === 'sentence-ordering') {
        assert.ok(item.segments.length >= 4, `${label}: >=4 segments`)
      }

      if (item.type === 'matching') {
        assert.ok(item.pairs.length >= 3, `${label}: >=3 pairs`)
      }
    }
  }
})

test('ids are globally unique', () => {
  const ids = PILOT_SKILLS.flatMap(skill => banks[skill].items.map(item => item.id))
  assert.equal(new Set(ids).size, ids.length)
})

test('minimum item counts and exercise-type diversity per skill and level', () => {
  for (const skill of PILOT_SKILLS) {
    for (const level of PILOT_LEVELS) {
      const atLevel = banks[skill].items.filter(item => item.cefrLevel === level)

      assert.ok(atLevel.length >= MIN_ITEMS_PER_LEVEL, `${skill}/${level}: ${atLevel.length} items, need ${MIN_ITEMS_PER_LEVEL}`)

      const types = new Set(atLevel.map(item => item.type))
      assert.ok(types.size >= MIN_TYPES_PER_LEVEL, `${skill}/${level}: ${types.size} types, need ${MIN_TYPES_PER_LEVEL}`)
    }
  }
})

test('no duplicated or trivially similar questions within a bank', () => {
  for (const skill of PILOT_SKILLS) {
    const keys = new Set()

    for (const item of banks[skill].items) {
      const text = (item.prompt ?? item.incorrectSentence ?? `${item.before ?? ''} ${item.after ?? ''}` ?? '') +
        (item.segments?.join(' ') ?? '') + (item.pairs?.map(pair => pair.left).join(' ') ?? '')

      const key = text.toLowerCase().replace(/[^a-z0-9]/g, '')

      assert.ok(key.length > 5, `${skill}/${item.id}: empty question text`)
      assert.ok(!keys.has(key), `${skill}/${item.id}: duplicate question text`)
      keys.add(key)
    }
  }
})

test('every canonical answer passes the real server-side scoring', () => {
  for (const skill of PILOT_SKILLS) {
    for (const item of banks[skill].items) {
      const label = `${skill}/${item.id}`
      const { presentation } = sanitizeItem(item, 'validation-session')

      let answer

      if (CHOICE_TYPES.has(item.type)) {
        answer = { kind: 'choice', index: item.correctIndex }
      } else if (TEXT_TYPES.has(item.type)) {
        for (const accepted of item.acceptedAnswers) {
          assert.equal(
            scoreAnswer(item, { kind: 'text', text: accepted }, presentation).correct,
            true,
            `${label}: accepted answer "${accepted}" rejected`
          )
        }
        continue
      } else if (item.type === 'sentence-ordering') {
        /* canonical order expressed in displayed indexes */
        const map = presentation.segmentOrder
        const displayedForCanonical = item.segments.map((_, canonicalIndex) => map.indexOf(canonicalIndex))
        answer = { kind: 'ordering', order: displayedForCanonical }
      } else if (item.type === 'matching') {
        const map = presentation.rightOrder
        answer = {
          kind: 'matching',
          matches: item.pairs.map((_, leftIndex) => ({ leftIndex, rightIndex: map.indexOf(leftIndex) })),
        }
      }

      assert.equal(scoreAnswer(item, answer, presentation).correct, true, `${label}: canonical answer rejected`)
    }
  }
})

test('wrong answers are rejected (scoring is not trivially lenient)', () => {
  for (const skill of PILOT_SKILLS) {
    for (const item of banks[skill].items) {
      const label = `${skill}/${item.id}`

      if (CHOICE_TYPES.has(item.type)) {
        const wrongIndex = (item.correctIndex + 1) % item.options.length
        assert.equal(scoreAnswer(item, { kind: 'choice', index: wrongIndex }).correct, false, label)
      }

      if (TEXT_TYPES.has(item.type)) {
        assert.equal(
          scoreAnswer(item, { kind: 'text', text: 'completely unrelated answer zzz' }).correct,
          false,
          label
        )
      }
    }
  }
})

test('typo-tolerance guard: known real-word 1-edit neighbours are rejected via exactMatch', () => {
  const commuter = banks.vocabulary.items.find(item => item.id === 'vo-b1-011')
  assert.equal(scoreAnswer(commuter, { kind: 'text', text: 'computer' }).correct, false, 'computer must not score as commuter')

  const blue = banks.vocabulary.items.find(item => item.id === 'vo-a1-011')
  assert.equal(scoreAnswer(blue, { kind: 'text', text: 'glue' }).correct, false, 'glue must not score as blue')
})

test('sanitized items never contain answer keys', () => {
  for (const skill of PILOT_SKILLS) {
    for (const item of banks[skill].items) {
      const { item: sanitized } = sanitizeItem(item, 'leak-check-session')

      assert.ok(!('acceptedAnswers' in sanitized), `${item.id}: acceptedAnswers leaked`)
      assert.ok(!('correctIndex' in sanitized), `${item.id}: correctIndex leaked`)
      assert.ok(!('pairs' in sanitized), `${item.id}: aligned pairs leaked`)
      assert.ok(!('explanation' in sanitized) && !('explanationPersian' in sanitized), `${item.id}: explanations leak before answering`)

      /* text answers of 5+ chars must not appear in the sanitized VALUES
       * (keys like the fill-blank field "after" are not content; short
       * function words like "to"/"on" legitimately appear in prompts) */
      const visibleText = Object.values(sanitized)
        .flat()
        .filter(value => typeof value === 'string')
        .join(' ')
        .toLowerCase()

      if (TEXT_TYPES.has(item.type)) {
        for (const answer of item.acceptedAnswers) {
          if (answer.length >= 5 && item.type !== 'grammar-correction') {
            assert.ok(
              !visibleText.includes(answer.toLowerCase()),
              `${item.id}: answer "${answer}" visible in sanitized item`
            )
          }
        }
      }

      if (item.type === 'matching') {
        const rights = item.pairs.map(pair => pair.right)
        assert.deepEqual([...sanitized.pairsRight].sort(), [...rights].sort(), `${item.id}: same right-side set`)
        assert.notDeepEqual(sanitized.pairsRight, rights, `${item.id}: right side must be shuffled`)
      }
    }
  }
})

test('sentence-ordering is served shuffled (not in canonical order)', () => {
  for (const skill of PILOT_SKILLS) {
    for (const item of banks[skill].items.filter(entry => entry.type === 'sentence-ordering')) {
      const { item: sanitized } = sanitizeItem(item, 'shuffle-check-session')
      assert.notDeepEqual(sanitized.segments, item.segments, `${item.id}: segments served in canonical order`)
    }
  }
})

test('no bank content is referenced from frontend source', () => {
  const srcDir = join(projectRoot, 'src')

  const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]
  )

  /* Only actual import/fetch statements count — doc comments that MENTION
   * the server-side path are fine. */
  const offenders = walk(srcDir).filter(file =>
    /\.(ts|vue|mjs|js)$/.test(file) &&
    /(from\s+['"][^'"]*assessment\/banks|fetch\([^)]*assessment\/banks)/.test(readFileSync(file, 'utf-8'))
  )

  assert.deepEqual(offenders, [], 'frontend source must not import or fetch assessment banks')
})

/* ------------------------------------------------------------------ */
/* Reading + listening banks (Phase 23 Stage 2).                       */
/*                                                                      */
/* These are not held to the 12-item / 3-type PILOT bar, but they MUST  */
/* clear the engine's own sufficiency bar (>= MIN_ITEMS_PER_LEVEL items */
/* and >= MIN_TYPES_PER_LEVEL distinct types per tested level) or they  */
/* can never return a level — the P0-1 finding this stage fixes.        */
/* ------------------------------------------------------------------ */

import { createSelectorState, selectNextItem, recordAnswer, estimateLevel } from './engine.mjs'

const COMPREHENSION_SKILLS = ['reading', 'listening']
const COMPREHENSION_LEVELS = ['A1', 'A2', 'B1', 'B2']
const ENGINE_MIN_ITEMS = 6
const ENGINE_MIN_TYPES = 2

const comprehensionBanks = Object.fromEntries(COMPREHENSION_SKILLS.map(skill => [skill, loadBank(skill)]))

test('reading/listening banks exist and are server-side only', () => {
  for (const skill of COMPREHENSION_SKILLS) {
    assert.ok(Array.isArray(comprehensionBanks[skill].items), `${skill}: items array`)
    assert.ok(!existsSync(join(projectRoot, 'public', 'data', 'assessment', `${skill}.json`)))
  }
})

test('reading/listening meet the engine sufficiency bar at every tested level', () => {
  for (const skill of COMPREHENSION_SKILLS) {
    for (const level of COMPREHENSION_LEVELS) {
      const atLevel = comprehensionBanks[skill].items.filter(item => item.cefrLevel === level)
      const types = new Set(atLevel.map(item => item.type))
      assert.ok(atLevel.length >= ENGINE_MIN_ITEMS, `${skill}/${level}: >= ${ENGINE_MIN_ITEMS} items (got ${atLevel.length})`)
      assert.ok(types.size >= ENGINE_MIN_TYPES, `${skill}/${level}: >= ${ENGINE_MIN_TYPES} types (got ${types.size})`)
    }
  }
})

test('reading/listening items have well-formed, non-leaking metadata', () => {
  for (const skill of COMPREHENSION_SKILLS) {
    const seen = new Set()
    for (const item of comprehensionBanks[skill].items) {
      const label = `${skill}/${item.id}`
      assert.equal(item.skill, skill, `${label}: skill`)
      assert.ok(!seen.has(item.id), `${label}: unique id`)
      seen.add(item.id)
      assert.ok(CEFR_LADDER.includes(item.cefrLevel), `${label}: single valid cefrLevel`)
      assert.ok(Number.isInteger(item.difficulty) && item.difficulty >= 1 && item.difficulty <= 5, `${label}: difficulty 1-5`)
      assert.ok(typeof item.explanation === 'string' && item.explanation.length > 5, `${label}: explanation`)
      assert.ok(/[؀-ۿ]/.test(item.explanationPersian ?? ''), `${label}: Persian explanation`)

      const { item: sanitized } = sanitizeItem(item, 'leak-check')
      assert.equal(sanitized.correctIndex, undefined, `${label}: correctIndex not leaked`)
      assert.equal(sanitized.acceptedAnswers, undefined, `${label}: acceptedAnswers not leaked`)

      if (item.type === 'reading-comprehension' || item.type === 'listening-comprehension') {
        assert.ok(item.options.length >= 3, `${label}: >= 3 options`)
        assert.ok(Number.isInteger(item.correctIndex) && item.correctIndex >= 0 && item.correctIndex < item.options.length, `${label}: correctIndex in range`)
      }
      if (item.type === 'short-answer' || item.type === 'dictation') {
        assert.ok(Array.isArray(item.acceptedAnswers) && item.acceptedAnswers.length > 0, `${label}: acceptedAnswers`)
      }
    }
  }
})

test('every reading/listening canonical answer passes real server-side scoring', () => {
  for (const skill of COMPREHENSION_SKILLS) {
    for (const item of comprehensionBanks[skill].items) {
      const { presentation } = sanitizeItem(item, 'score-check')
      let answer
      if (item.type === 'reading-comprehension' || item.type === 'listening-comprehension') {
        answer = { kind: 'choice', index: item.correctIndex }
      } else {
        answer = { kind: 'text', text: item.acceptedAnswers[0] }
      }
      assert.equal(scoreAnswer(item, answer, presentation).correct, true, `${skill}/${item.id}: canonical answer scores correct`)
    }
  }
})

test('reading/listening placement returns a level on an all-correct run (P0-1 regression)', () => {
  for (const skill of COMPREHENSION_SKILLS) {
    const bank = comprehensionBanks[skill].items
    let state = createSelectorState('B1')
    let item
    let guard = 0
    while ((item = selectNextItem(state, bank)) && guard++ < 40) {
      state = recordAnswer(state, item, true)
    }
    const result = estimateLevel(state.records)
    assert.ok(result.level !== null, `${skill}: all-correct run must resolve a level, got null`)
  }
})

/* ------------------------------------------------------------------ */
/* Placement completion failure (critical fix): a near-perfect run was */
/* the only answer pattern that ever resolved a level. Every other     */
/* realistic learner — a true beginner, anyone near their true level   */
/* (40-70% accuracy), or a guesser — hit "insufficient evidence" on    */
/* every skill, which left assessedOverall.status stuck at             */
/* 'not_assessed' and the router bounced them back to /placement       */
/* forever, even after they finished the whole assessment UI.          */
/* ------------------------------------------------------------------ */

const ALL_PLACEMENT_SKILLS = ['vocabulary', 'grammar', 'reading', 'listening']
const allPlacementBanks = Object.fromEntries(
  ALL_PLACEMENT_SKILLS.map(skill => [skill, (banks[skill] ?? comprehensionBanks[skill]).items])
)

function runPattern(bank, answerFn) {
  let state = createSelectorState(null)
  let item
  let step = 0
  while ((item = selectNextItem(state, bank)) !== null) {
    state = recordAnswer(state, item, answerFn(step))
    step++
  }
  return estimateLevel(state.records)
}

test('placement resolves a real level for realistic, non-perfect answer patterns (critical fix)', () => {
  const patterns = {
    'true beginner (always wrong)': () => false,
    'borderline (alternating right/wrong)': step => step % 2 === 0,
    'random 50/50 guesser': step => (step * 2654435761) % 100 < 50,
  }

  for (const skill of ALL_PLACEMENT_SKILLS) {
    const bank = allPlacementBanks[skill]

    for (const [label, answerFn] of Object.entries(patterns)) {
      const result = runPattern(bank, answerFn)
      assert.ok(result.level !== null, `${skill}/${label}: must resolve a level, got null (notes: ${result.notes.join(' | ')})`)
      assert.ok(result.confidence >= 0.2 && result.confidence <= 0.8, `${skill}/${label}: confidence in range`)
    }
  }
})

test('a true beginner is placed at the floor level, not left unassessed', () => {
  for (const skill of ALL_PLACEMENT_SKILLS) {
    const result = runPattern(allPlacementBanks[skill], () => false)
    assert.equal(result.level, 'A1', `${skill}: an always-wrong learner belongs at the floor level`)
    assert.equal(result.evidenceQuality, 'low', `${skill}: floor placement is explicitly low-quality evidence`)
  }
})
