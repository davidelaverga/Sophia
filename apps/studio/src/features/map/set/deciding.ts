// A decision answered on the board of the room (docs/plans/room-knows.md): the rules of an answer are the Work view's own
// (features/work/planning/answers.ts), and its store too, so what is chosen here is chosen there.
import { useEffect, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { WorkDecisionAnswer } from '@sophia/contracts'
import { answerDecision } from '../../../api/work.ts'
import { tokenSubject } from '../../../app/auth-callback.ts'
import { ANSWER_SAID } from '../../work/planning/answer-said.ts'
import { answerKey, operationFor, sendAnswer, useAnswer, type Answer } from '../../work/planning/answers.ts'
import type { BoardDecision, GoalView } from '../../work/planning/board-view.ts'
import { latestDecisions } from '../../work/planning/plan.ts'
import { boardKey } from '../../work/planning/project-board.ts'
import { decideWith } from '../../work/planning/served.ts'
import type { Asking } from './ink.ts'
import type { Known } from './knows.ts'
import type { Project } from './use-knows.ts'

const bodyOf = (d: BoardDecision, choice: string, operation: string): WorkDecisionAnswer => ({
  operation_id: operation,
  decision_id: d.decision_id,
  revision: d.revision,
  choice,
  work_id: d.work_id,
  plan_id: d.plan_id,
  plan_revision: d.plan_revision,
  candidate_version_ref: d.candidate_version_ref,
})

/** Whether what was pressed still stands: while it is on its way, once it is recorded, and while nobody knows. */
const stands = ({ state }: Answer) => state === 'sending' || state === 'recorded' || state === 'unknown'

/** What was decided, for the board to have it with all the room knows. */
const knownOf = (d: BoardDecision, choice: string): Known => ({
  key: `decided:${d.decision_id}`,
  text: d.question,
  says: d.choices.find((c) => c.key === choice)?.label ?? 'Decided',
  why: 'done',
  about: false,
  taskId: d.work_id,
  artifactId: null,
  decisionId: null,
})

const askingOf = ({ question, choices }: BoardDecision, answer: Answer | null): Asking => ({
  question,
  choices,
  chosen: answer && stands(answer) ? answer.chosen : null,
  says: answer ? ANSWER_SAID[answer.state]('whoever it is for') : '',
})

/** Once it is recorded that is read for so long, and the board goes back to all the room knows. */
const READS = 1700

interface Deciding {
  asking: Asking | null
  choose: (choice: string) => void
}

/** `open`: the decision that has the board; null with none. */
export function useDeciding(
  { projectId, identity: { token, name } }: Pick<Project, 'projectId' | 'identity'>,
  board: { goals: readonly GoalView[] } | undefined,
  open: string | null,
  onDone: (known: Known) => void,
): Deciding {
  const client = useQueryClient()
  const viewer = tokenSubject(token)
  const decision = useMemo(
    () => latestDecisions(board?.goals.flatMap((g) => g.decisions) ?? []).find((d) => d.decision_id === open),
    [board, open],
  )
  const key = answerKey(decision?.decision_id ?? '', decision?.revision ?? 0, viewer)
  const answer = useAnswer(key) ?? null
  const state = decision ? (answer?.state ?? null) : null
  useEffect(() => {
    if (state !== 'recorded' && state !== 'conflict') return undefined
    void client.invalidateQueries({ queryKey: boardKey(projectId, name) })
    if (state !== 'recorded' || !decision || !answer) return undefined
    const timer = setTimeout(() => onDone(knownOf(decision, answer.chosen)), READS)
    return () => clearTimeout(timer)
  }, [state, client, projectId, name, onDone, decision, answer])
  const choose = (choice: string) => {
    const operation = decision && operationFor(answer, choice, () => crypto.randomUUID())
    if (!decision || !operation) return
    const post = decideWith((body) => answerDecision(token, projectId, body))
    sendAnswer(key, { chosen: choice, operation_id: operation }, () => post(bodyOf(decision, choice, operation)))
  }
  return { asking: decision ? askingOf(decision, answer) : null, choose }
}
