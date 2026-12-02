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
const EXPECTATIONS = ['clarify', 'hypothesis', 'investigate', 'solution', 'respond-objection', 'explain', 'compare']

export function validateLabContent(content: RepoContent): Issue[] {
    const issues: Issue[] = []
    const error = (code: string, path: string, message: string) => issues.push({ severity: 'error', code, path, message })

    const manifestPath = 'engineering-lab/manifest.json'
    const manifest = content.json[manifestPath]

    /* Scenarios are validated independently: a repo may ship either, both, or neither. */
    if (manifest === undefined) {
        validateScenarios(content, error)
        return issues
    }

    if (!isObj(manifest) || !Array.isArray(manifest.modules)) {
        error('lab-manifest-invalid', manifestPath, 'Manifest must be an object with a "modules" array.')
        validateScenarios(content, error)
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

        if (raw.status !== 'live') continue
        if (!nonEmpty(raw.file)) { error('lab-scenario-file', where, 'Live scenario needs a file.'); continue }

        const path = `engineering-lab/scenarios/${String(raw.file).replace(/^\.\//, '')}`

        validateScenario(content.json[path], path, raw.id, error)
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
