import type { GrammarTopic, GrammarTransferMode, GrammarTransferTask } from '../types/grammar'
import type { EvidenceInput } from '../types/evidence'
import { patternKey } from './evidenceBridge'

export interface GrammarTransferPrompt {
    task: GrammarTransferTask
    title: string
    instructions: string
    instructionsPersian?: string
    targetPattern: string
}

export function transferTasksFor(topic: GrammarTopic, mode?: GrammarTransferMode): GrammarTransferPrompt[] {
    if (!topic.pattern) return []
    return (topic.transfers ?? [])
        .filter(task => !mode || task.mode === mode)
        .map(task => ({
            task,
            title: topic.title,
            instructions: task.prompt,
            instructionsPersian: task.promptPersian,
            targetPattern: topic.pattern!.structure,
        }))
}

/** Use this when the existing speaking/writing evaluator has verified the attempt. */
export function grammarTransferEvidence(
    topic: GrammarTopic,
    task: GrammarTransferTask,
    passed: boolean,
    independent: boolean,
    verified: boolean,
    at = Date.now(),
): EvidenceInput {
    return {
        key: patternKey(task.targetPatternId),
        kind: 'pattern',
        mode: 'application',
        ok: passed,
        independent,
        verified,
        ctx: `${topic.id}/${task.id}`,
        skill: task.mode === 'writing' ? 'writing' : 'speaking',
        at,
    }
}
