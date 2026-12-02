import type { Issue, RepoContent } from './contentValidation.ts'

/**
 * Structural validation of public/data/engineering-lab/. Pure. Absent Lab content is fine (no issues).
 * Enforces the rules that protect learners:
 * - authored Persian meanings must be reviewed and non-empty (never fabricated glosses);
 * - library expressions must name the vocabulary word they resolve from;
 * - teaching comes before testing (lesson shape);
 * - a `live` module must have a file; a `planned` module must not be reachable.
 */

type Obj = Record<string, unknown>

const isObj = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value)
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const PERSIAN = /[؀-ۿ]/
const TRACKS = ['communication', 'technical', 'interview', 'prompting', 'ai-dev']
const STATUSES = ['live', 'planned']
const ROLES = ['teammate', 'manager', 'interviewer', 'product-manager', 'client', 'reviewer']
const KINDS = ['simulation', 'interview']
const DAILY_KINDS = ['explain-concept', 'answer-question', 'slack-message', 'review-snippet', 'improve-prompt', 'explain-bug', 'compare-choices']
const EXPECTATIONS = ['clarify', 'hypothesis', 'investigate', 'solution', 'respond-objection', 'explain', 'compare']
const PROMPT_DIMENSIONS = ['goal', 'context', 'specificity', 'constraints', 'acceptance', 'scope', 'format', 'examples', 'edge-cases', 'verification']
const PROMPT_LEVELS = ['foundation', 'practitioner', 'advanced']
const LADDER_TIERS = ['vague', 'structured', 'context-rich', 'specified', 'agent-workflow']

export function validateLabContent(content: RepoContent): Issue[] {
    const issues: Issue[] = []
    const error = (code: string, path: string, message: string) => issues.push({ severity: 'error', code, path, message })

    const manifestPath = 'engineering-lab/manifest.json'
    const manifest = content.json[manifestPath]

    /* Scenarios are validated independently: a repo may ship either, both, or neither. */
    if (manifest === undefined) {
        validateScenarios(content, error)
        validatePromptChallenges(content, error)
        validateDaily(content, error)
        return issues
    }

    if (!isObj(manifest) || !Array.isArray(manifest.modules)) {
        error('lab-manifest-invalid', manifestPath, 'Manifest must be an object with a "modules" array.')
        validateScenarios(content, error)
        validatePromptChallenges(content, error)
        validateDaily(content, error)
        return issues
    }

    const ids = new Set<string>()

    for (const [index, raw] of manifest.modules.entries()) {
        const where = `${manifestPath}#modules[${index}]`

        if (!isObj(raw) || !nonEmpty(raw.id)) { error('lab-module-id', where, 'Module needs an id.'); continue }
        if (ids.has(raw.id)) error('lab-module-duplicate', where, `Duplicate module id "${raw.id}".`)
        ids.add(raw.id)

        if (!TRACKS.includes(raw.track as string)) error('lab-module-track', where, `Unknown track "${String(raw.track)}".`)
        if (!STATUSES.includes(raw.status as string)) error('lab-module-status', where, `Status must be live or planned.`)
        if (!nonEmpty(raw.title) || !nonEmpty(raw.titlePersian) || !PERSIAN.test(String(raw.titlePersian))) error('lab-module-title', where, 'Needs title and a Persian titlePersian.')

        if (raw.status === 'live') {
            if (!nonEmpty(raw.file)) { error('lab-module-file', where, 'Live module needs a file.'); continue }

            const path = `engineering-lab/${String(raw.file).replace(/^\.\//, '')}`
            validateLesson(content.json[path], path, raw.id, error)
        }
    }

    validateScenarios(content, error)
    validatePromptChallenges(content, error)
    validateDaily(content, error)

    return issues
}

function validateScenarios(content: RepoContent, error: (code: string, path: string, message: string) => void) {
    const manifestPath = 'engineering-lab/scenarios/manifest.json'
    const manifest = content.json[manifestPath]

    if (manifest === undefined) return

    if (!isObj(manifest) || !Array.isArray(manifest.scenarios)) {
        error('lab-scenario-manifest-invalid', manifestPath, 'Scenario manifest must be an object with a "scenarios" array.')
        return
    }

    const ids = new Set<string>()

    for (const [index, raw] of manifest.scenarios.entries()) {
        const where = `${manifestPath}#scenarios[${index}]`

        if (!isObj(raw) || !nonEmpty(raw.id)) { error('lab-scenario-id', where, 'Scenario needs an id.'); continue }
        if (ids.has(raw.id)) error('lab-scenario-duplicate', where, `Duplicate scenario id "${raw.id}".`)
        ids.add(raw.id)

        if (!STATUSES.includes(raw.status as string)) error('lab-scenario-status', where, 'Status must be live or planned.')
        if (!nonEmpty(raw.title) || !nonEmpty(raw.titlePersian) || !PERSIAN.test(String(raw.titlePersian))) error('lab-scenario-title', where, 'Needs title and a Persian titlePersian.')

        const kind = raw.kind === undefined ? 'simulation' : raw.kind

        if (!KINDS.includes(kind as string)) error('lab-scenario-kind', where, 'Kind must be simulation or interview.')

        if (raw.status !== 'live') continue
        if (!nonEmpty(raw.file)) { error('lab-scenario-file', where, 'Live scenario needs a file.'); continue }

        const path = `engineering-lab/scenarios/${String(raw.file).replace(/^\.\//, '')}`

        validateScenario(content.json[path], path, raw.id, error)

        if (kind === 'interview') validateInterview(content.json[path], path, raw.id, error)
    }
}

function validateScenario(scenario: unknown, path: string, id: string, error: (code: string, path: string, message: string) => void) {
    if (!isObj(scenario)) { error('lab-scenario-missing', path, `Scenario file for "${id}" is missing or not valid JSON.`); return }

    if (scenario.id !== id) error('lab-scenario-file-id', path, `Scenario id "${String(scenario.id)}" does not match manifest id "${id}".`)
    if (!ROLES.includes(scenario.role as string)) error('lab-scenario-role', path, `Unknown role "${String(scenario.role)}".`)
    if (!nonEmpty(scenario.situation) || !nonEmpty(scenario.situationPersian)) error('lab-scenario-situation', path, 'Needs situation and situationPersian.')
    if (!nonEmpty(scenario.learnerRole)) error('lab-scenario-learner-role', path, 'Needs learnerRole, so the learner knows who they are playing.')

    const conceptIds = new Set<string>()

    for (const concept of Array.isArray(scenario.concepts) ? scenario.concepts : []) {
        if (!isObj(concept) || !nonEmpty(concept.id)) { error('lab-concept-id', path, 'Concept needs an id.'); continue }
        if (!Array.isArray(concept.facts) || !concept.facts.length || !concept.facts.every(nonEmpty)) error('lab-concept-facts', `${path}#${concept.id}`, 'Concept needs non-empty author-verified facts (they are the technical rubric).')
        conceptIds.add(concept.id)
    }

    const steps = Array.isArray(scenario.steps) ? scenario.steps : []

    if (!steps.length) { error('lab-scenario-steps', path, 'A scenario needs at least one step.'); return }

    const stepIds = new Set<string>()

    for (const [index, step] of steps.entries()) {
        const where = `${path}#steps[${index}]`

        if (!isObj(step) || !nonEmpty(step.id)) { error('lab-step-id', where, 'Step needs an id.'); continue }
        if (stepIds.has(step.id)) error('lab-step-duplicate', where, `Duplicate step id "${step.id}".`)
        stepIds.add(step.id)

        if (!nonEmpty(step.objective) || !nonEmpty(step.objectivePersian)) error('lab-step-objective', where, 'Step needs objective and objectivePersian.')
        if (!nonEmpty(step.aiOpening)) error('lab-step-opening', where, 'Step needs an aiOpening so the character speaks first.')

        /* Without a turn limit a learner who cannot meet the objective is stuck forever. */
        if (typeof step.maxTurns !== 'number' || step.maxTurns < 1) error('lab-step-max-turns', where, 'Step needs maxTurns of at least 1.')

        const expects = Array.isArray(step.expects) ? step.expects : []

        if (!expects.length || !expects.every(item => EXPECTATIONS.includes(item as string))) error('lab-step-expects', where, `expects must be a non-empty list of: ${EXPECTATIONS.join(', ')}.`)

        for (const conceptId of Array.isArray(step.conceptIds) ? step.conceptIds : []) {
            if (!conceptIds.has(conceptId as string)) error('lab-step-concept-unknown', where, `Step names concept "${String(conceptId)}", which this scenario does not define, so nothing technical could ever be judged.`)
        }

        if (nonEmpty(step.hint) && !nonEmpty(step.hintPersian)) error('lab-step-hint-persian', where, 'A hint needs a Persian version too.')
    }
}

function validateLesson(lesson: unknown, path: string, moduleId: string, error: (code: string, path: string, message: string) => void) {
    if (!isObj(lesson)) { error('lab-lesson-missing', path, `Lesson file for "${moduleId}" is missing or not valid JSON.`); return }

    if (lesson.id !== moduleId) error('lab-lesson-id', path, `Lesson id "${String(lesson.id)}" does not match manifest id "${moduleId}".`)

    const teach = Array.isArray(lesson.teach) ? lesson.teach : []

    /* Execution rule 6: never test before teaching. */
    if (!teach.length) error('lab-teach-empty', path, 'A lesson must teach at least one expression before any exercise.')
    if (Array.isArray(lesson.check) && lesson.check.length && !teach.length) error('lab-exercise-before-teach', path, 'Exercises exist but nothing is taught first.')
    if (!Array.isArray(lesson.produce) || !lesson.produce.length) error('lab-produce-empty', path, 'A lesson needs at least one production task.')

    const conceptIds = new Set<string>()

    for (const concept of Array.isArray(lesson.concepts) ? lesson.concepts : []) {
        if (!isObj(concept) || !nonEmpty(concept.id)) { error('lab-concept-id', path, 'Concept needs an id.'); continue }
        if (!Array.isArray(concept.facts) || !concept.facts.length || !concept.facts.every(nonEmpty)) error('lab-concept-facts', `${path}#${concept.id}`, 'Concept needs non-empty author-verified facts (they are the technical rubric).')
        conceptIds.add(concept.id)
    }

    const expressionIds = new Set<string>()

    for (const [index, expression] of teach.entries()) {
        const where = `${path}#teach[${index}]`

        if (!isObj(expression) || !nonEmpty(expression.id) || !nonEmpty(expression.english)) { error('lab-expression-shape', where, 'Expression needs id and english.'); continue }
        if (expressionIds.has(expression.id)) error('lab-expression-duplicate', where, `Duplicate expression id "${expression.id}".`)
        expressionIds.add(expression.id)

        if (expression.meaningSource === 'library') {
            if (!nonEmpty(expression.libraryWord)) error('lab-library-word', where, 'Library expression must name libraryWord.')
            if (expression.meanings !== undefined) error('lab-library-copy', where, 'Library expressions must not copy meanings; they are resolved at runtime.')
        } else if (expression.meaningSource === 'authored') {
            const meanings = Array.isArray(expression.meanings) ? expression.meanings : []

            if (!meanings.length || !meanings.every(meaning => nonEmpty(meaning) && PERSIAN.test(meaning))) error('lab-meaning-missing', where, `"${expression.english}": authored meanings must be non-empty Persian text.`)
            if (expression.reviewed !== true) error('lab-meaning-unreviewed', where, `"${expression.english}": authored meanings are not marked reviewed.`)
        } else error('lab-meaning-source', where, 'meaningSource must be "library" or "authored".')

        if (!Array.isArray(expression.examples) || !expression.examples.length) error('lab-examples-missing', where, `"${expression.english}" needs at least one example.`)

        for (const id of Array.isArray(expression.conceptIds) ? expression.conceptIds : []) {
            if (!conceptIds.has(id as string)) error('lab-concept-unknown', where, `Unknown concept "${String(id)}".`)
        }
    }

    for (const group of ['produce', 'apply'] as const) {
        for (const [index, task] of (Array.isArray(lesson[group]) ? lesson[group] as unknown[] : []).entries()) {
            const where = `${path}#${group}[${index}]`

            if (!isObj(task) || !nonEmpty(task.id) || !nonEmpty(task.prompt) || !nonEmpty(task.promptPersian)) { error('lab-task-shape', where, 'Task needs id, prompt and promptPersian.'); continue }

            for (const target of Array.isArray(task.targetExpressions) ? task.targetExpressions : []) {
                if (!teach.some(expression => isObj(expression) && expression.english === target)) error('lab-task-target', where, `Task targets "${String(target)}", which this lesson never teaches.`)
            }
        }
    }
}

/**
 * Extra rules for a Track C interview, on top of the scenario rules it already passes.
 * An interview that never disagrees with the candidate and never asks for a trade-off is
 * not an interview — it is a quiz, and it would not evidence the two things Track C claims
 * to measure.
 */
function validateInterview(scenario: unknown, path: string, id: string, error: (code: string, path: string, message: string) => void) {
    if (!isObj(scenario)) return

    if (scenario.role !== 'interviewer') error('interview-role', path, `Interview "${id}" must use the interviewer role.`)

    const steps = Array.isArray(scenario.steps) ? scenario.steps.filter(isObj) : []
    const expectations = new Set(steps.flatMap(step => (Array.isArray(step.expects) ? step.expects : []) as string[]))

    if (steps.length < 4) error('interview-ladder', path, `Interview "${id}" needs the full ladder: question, follow-up, clarification, challenge, trade-off.`)
    if (!expectations.has('clarify')) error('interview-no-clarify', path, `Interview "${id}" never asks the candidate to clarify what they said.`)
    if (!expectations.has('respond-objection')) error('interview-no-challenge', path, `Interview "${id}" never disagrees with the candidate.`)
    if (!expectations.has('compare')) error('interview-no-tradeoff', path, `Interview "${id}" never asks for a trade-off, so trade-off ability is never evidenced.`)

    /* Trade-off ability is judged against verified facts or not at all. */
    const concepts = new Set((Array.isArray(scenario.concepts) ? scenario.concepts.filter(isObj) : []).map(concept => String(concept.id)))
    const tradeoff = steps.find(step => (Array.isArray(step.expects) ? step.expects : []).includes('compare'))

    if (tradeoff && !(Array.isArray(tradeoff.conceptIds) ? tradeoff.conceptIds : []).some(cid => concepts.has(String(cid)))) {
        error('interview-tradeoff-facts', path, `The trade-off step of "${id}" names no concept with facts, so nothing can be judged technically.`)
    }
}

/**
 * Prompt Workshop content. The rules that matter pedagogically:
 * - a live challenge must carry a reference prompt, because the learner is promised one after submitting;
 * - every reference note must be a reason, so revealing teaches rather than just displays;
 * - a challenge may only name dimensions the evaluator actually judges, or the learner is
 *   scored on something the gateway will silently drop.
 */
function validatePromptChallenges(content: RepoContent, error: (code: string, path: string, message: string) => void) {
    const manifestPath = 'engineering-lab/prompts/manifest.json'
    const manifest = content.json[manifestPath]

    if (manifest === undefined) return

    if (!isObj(manifest) || !Array.isArray(manifest.challenges)) {
        error('prompt-manifest-invalid', manifestPath, 'Prompt manifest must be an object with a "challenges" array.')
        return
    }

    const ids = new Set<string>()

    for (const [index, raw] of manifest.challenges.entries()) {
        const where = `${manifestPath}#challenges[${index}]`

        if (!isObj(raw) || !nonEmpty(raw.id)) { error('prompt-challenge-id', where, 'Challenge needs an id.'); continue }
        if (ids.has(raw.id)) error('prompt-challenge-duplicate', where, `Duplicate challenge id "${raw.id}".`)
        ids.add(raw.id)

        if (!STATUSES.includes(raw.status as string)) error('prompt-challenge-status', where, 'Status must be live or planned.')
        if (!PROMPT_LEVELS.includes(raw.level as string)) error('prompt-challenge-level', where, 'Level must be foundation, practitioner or advanced.')
        if (!nonEmpty(raw.title) || !nonEmpty(raw.titlePersian) || !PERSIAN.test(String(raw.titlePersian))) error('prompt-challenge-title', where, 'Needs title and a Persian titlePersian.')

        if (raw.status !== 'live') continue
        if (!nonEmpty(raw.file)) { error('prompt-challenge-file', where, 'Live challenge needs a file.'); continue }

        const path = `engineering-lab/prompts/${String(raw.file).replace(/^\.\//, '')}`

        validatePromptChallenge(content.json[path], path, raw.id, error)
    }
}

function validatePromptChallenge(challenge: unknown, path: string, id: string, error: (code: string, path: string, message: string) => void) {
    if (!isObj(challenge)) { error('prompt-challenge-missing', path, `Challenge file for "${id}" is missing or not valid JSON.`); return }

    if (!nonEmpty(challenge.brief) || !nonEmpty(challenge.briefPersian) || !PERSIAN.test(String(challenge.briefPersian))) {
        error('prompt-brief', path, 'Challenge needs a brief and a Persian briefPersian.')
    }

    const context = Array.isArray(challenge.context) ? challenge.context : []
    const contextPersian = Array.isArray(challenge.contextPersian) ? challenge.contextPersian : []

    if (!context.length || !context.every(nonEmpty)) error('prompt-context', path, 'Challenge needs non-empty context facts the learner may use.')
    if (contextPersian.length !== context.length) error('prompt-context-persian', path, 'Every context fact needs a Persian line.')

    const dimensions = Array.isArray(challenge.dimensions) ? challenge.dimensions : []

    if (!dimensions.length) error('prompt-dimensions-empty', path, 'Challenge must name at least one dimension to judge.')

    for (const dimension of dimensions) {
        if (!PROMPT_DIMENSIONS.includes(dimension as string)) {
            error('prompt-dimension-unknown', path, `Unknown dimension "${String(dimension)}": the evaluator would drop it.`)
        }
    }

    const reference = isObj(challenge.reference) ? challenge.reference : null

    if (!reference || !nonEmpty(reference.prompt)) {
        error('prompt-reference-missing', path, 'A live challenge must carry the reference prompt shown after the learner submits.')
        return
    }

    const notes = Array.isArray(reference.notes) ? reference.notes : []
    const notesPersian = Array.isArray(reference.notesPersian) ? reference.notesPersian : []

    if (!notes.length || !notes.every(nonEmpty)) error('prompt-reference-notes', path, 'The reference prompt needs notes explaining WHY each part is there.')
    if (notesPersian.length !== notes.length) error('prompt-reference-notes-persian', path, 'Every reference note needs a Persian line.')

    if (challenge.ladder !== undefined) {
        const ladder = Array.isArray(challenge.ladder) ? challenge.ladder : []

        if (!ladder.length) { error('prompt-ladder-empty', path, 'A ladder, when present, needs rungs.'); return }

        const seen = new Set<string>()

        for (const [index, rung] of ladder.entries()) {
            const where = `${path}#ladder[${index}]`

            if (!isObj(rung) || !LADDER_TIERS.includes(rung.tier as string)) { error('prompt-ladder-tier', where, `Tier must be one of: ${LADDER_TIERS.join(', ')}.`); continue }
            if (seen.has(rung.tier as string)) error('prompt-ladder-duplicate', where, `Duplicate ladder tier "${String(rung.tier)}".`)
            seen.add(rung.tier as string)

            if (!nonEmpty(rung.prompt)) error('prompt-ladder-prompt', where, 'Each rung needs the prompt it illustrates.')
            if (!nonEmpty(rung.gap)) error('prompt-ladder-gap', where, 'Each rung must say what it adds that the rung below lacked.')
            if (!nonEmpty(rung.gapPersian) || !PERSIAN.test(String(rung.gapPersian))) error('prompt-ladder-gap-persian', where, 'Each rung needs a Persian gap line.')
        }
    }
}

/**
 * Daily challenge pool. The rule that matters: a daily item is judged by an evaluator that
 * already exists, so it must carry what that evaluator needs — author-verified facts, or
 * a workshop challenge to borrow dimensions from. An item carrying neither would be
 * presented to the learner and then silently returned as `cannot-judge`.
 */
function validateDaily(content: RepoContent, error: (code: string, path: string, message: string) => void) {
    const manifestPath = 'engineering-lab/daily/manifest.json'
    const manifest = content.json[manifestPath]

    if (manifest === undefined) return

    if (!isObj(manifest) || !Array.isArray(manifest.items)) {
        error('daily-manifest-invalid', manifestPath, 'Daily manifest must be an object with an "items" array.')
        return
    }

    const ids = new Set<string>()
    const kinds = new Set<string>()

    for (const [index, raw] of manifest.items.entries()) {
        const where = `${manifestPath}#items[${index}]`

        if (!isObj(raw) || !nonEmpty(raw.id)) { error('daily-id', where, 'Daily item needs an id.'); continue }
        if (ids.has(raw.id)) error('daily-duplicate', where, `Duplicate daily item id "${raw.id}".`)
        ids.add(raw.id)

        if (!DAILY_KINDS.includes(raw.kind as string)) error('daily-kind', where, `Kind must be one of: ${DAILY_KINDS.join(', ')}.`)
        if (!STATUSES.includes(raw.status as string)) error('daily-status', where, 'Status must be live or planned.')
        if (!nonEmpty(raw.title) || !nonEmpty(raw.titlePersian) || !PERSIAN.test(String(raw.titlePersian))) error('daily-title', where, 'Needs title and a Persian titlePersian.')

        const minutes = typeof raw.estimatedMinutes === 'number' ? raw.estimatedMinutes : 0

        /* The brief promises 5-15 minutes. An item outside that is not a daily challenge. */
        if (minutes < 3 || minutes > 15) error('daily-duration', where, 'estimatedMinutes must be between 3 and 15.')

        if (raw.status !== 'live') continue

        kinds.add(String(raw.kind))

        if (!nonEmpty(raw.file)) { error('daily-file', where, 'Live daily item needs a file.'); continue }

        const path = `engineering-lab/daily/${String(raw.file).replace(/^\.\//, '')}`

        validateDailyItem(content.json[path], path, raw.id, error)
    }

    /* A rotation that cannot offer variety is not a rotation. */
    if (kinds.size > 0 && kinds.size < 3) {
        error('daily-variety', manifestPath, `Only ${kinds.size} kind(s) are live; the daily pool needs at least 3 so the rotation varies.`)
    }
}

function validateDailyItem(item: unknown, path: string, id: string, error: (code: string, path: string, message: string) => void) {
    if (!isObj(item)) { error('daily-missing', path, `Daily item file for "${id}" is missing or not valid JSON.`); return }

    if (!nonEmpty(item.prompt) || !nonEmpty(item.promptPersian) || !PERSIAN.test(String(item.promptPersian))) {
        error('daily-prompt', path, 'Daily item needs a prompt and a Persian promptPersian.')
    }

    if (item.kind === 'improve-prompt') {
        if (!nonEmpty(item.challengeId)) {
            error('daily-prompt-challenge', path, `"${id}" is judged by the prompt evaluator, so it must name the challenge whose dimensions apply.`)
        }

        return
    }

    if (item.kind === 'slack-message' || item.kind === 'explain-bug') {
        /* These are judged on register, so the audience is the rubric. */
        if (!nonEmpty(item.audience)) error('daily-audience', path, `"${id}" is judged on how it is pitched, so it must name its audience.`)

        if (item.concept === undefined) return
    }

    const concept = isObj(item.concept) ? item.concept : null

    if (!concept) {
        error('daily-concept', path, `"${id}" would be returned as cannot-judge: it carries no author-verified facts.`)
        return
    }

    const facts = Array.isArray(concept.facts) ? concept.facts : []

    if (!nonEmpty(concept.id) || !nonEmpty(concept.term)) error('daily-concept-id', path, 'A daily concept needs an id and a term.')
    if (!facts.length || !facts.every(nonEmpty)) error('daily-concept-facts', path, `The concept on "${id}" needs non-empty verified facts to judge against.`)
}
