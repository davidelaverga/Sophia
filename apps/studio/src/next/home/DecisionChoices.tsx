// A decision's own choices, in its card's larger view (decision-view.ts). It renders; the rules of an answer are the
// Studio's (features/work/planning/answers.ts): the same store the Work view reads, so an answer sent here stands
// there too. Nothing shows until the board is read, and nothing at all when the viewer is not its decider or it can no
// longer be answered: the card's own press still opens the record.
import { Button } from '@sophia/ui'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import type { WorkDecisionAnswer } from '@sophia/contracts'
import { answerKey, operationFor, sendAnswer, useAnswer } from '../../features/work/planning/answers.ts'
import type { Disposition } from '../../features/work/planning/answers.ts'
import type { BoardDecision, BoardView } from '../../features/work/planning/board-view.ts'
import { Tick } from '../surface/components/Tick.tsx'
import type { Candidate } from './candidates.ts'
import {
  answersHere,
  CHOICE_LABEL,
  DECISION_SAID,
  decisionIdOf,
  decisionOn,
  phaseOf,
  standsChosen,
} from './decision-view.ts'

export interface DecisionDeps {
  /** Who is signed in (the token's subject), and the account's name in the query cache. */
  viewerId: string | null
  name: string
  readBoard: (projectId: string, signal: AbortSignal) => Promise<BoardView>
  /** Sends one answer and reads its receipt; a reply that never came is `unknown`. */
  answer: (projectId: string, body: WorkDecisionAnswer) => Promise<Disposition>
}

interface Props {
  candidate: Candidate
  deps: DecisionDeps
  now: number
  /** Told once the service has recorded the choice, so the card can say so and go. */
  onRecorded: (candidateId: string) => void
}

/** Tells `onRecorded` once, when the answer first stands recorded. */
function useRecorded(recorded: boolean, tell: () => void) {
  const told = useRef(false)
  const latest = useRef(tell)
  useEffect(() => {
    latest.current = tell
  })
  useEffect(() => {
    if (!recorded || told.current) return
    told.current = true
    latest.current()
  }, [recorded])
}

type Answered = ReturnType<typeof useAnswer> | null

/** Sends `choice` as the decision's answer, where the Studio's rule lets one go (operationFor). */
function send(decision: BoardDecision, projectId: string, answer: Answered, choice: string, deps: DecisionDeps) {
  const operation = operationFor(answer, choice, () => crypto.randomUUID())
  if (!operation) return
  const body: WorkDecisionAnswer = {
    operation_id: operation,
    decision_id: decision.decision_id,
    revision: decision.revision,
    choice,
    work_id: decision.work_id,
    plan_id: decision.plan_id,
    plan_revision: decision.plan_revision,
    candidate_version_ref: decision.candidate_version_ref,
  }
  const key = answerKey(decision.decision_id, decision.revision, deps.viewerId)
  sendAnswer(key, { chosen: choice, operation_id: operation }, () => deps.answer(projectId, body))
}

/** One choice: a press while it may be sent, in ink once chosen, turning while its answer is out. */
function Choice(props: { label: string; chosen: boolean; going: boolean; open: boolean; onChoose: () => void }) {
  const { label, chosen, going, open, onChoose } = props
  return (
    <Button
      kind="pill"
      className="vs-pill vd-choice"
      data-chosen={chosen || undefined}
      data-busy={going || undefined}
      aria-busy={going || undefined}
      aria-disabled={!open || undefined}
      onClick={() => (open ? onChoose() : undefined)}
    >
      {label}
    </Button>
  )
}

/** The decision a card is about, read from its project's board, with its answer; no decision when it is not shown here. */
function useDecision(candidate: Candidate, deps: DecisionDeps, now: number) {
  const projectId = candidate.ref.projectId
  const board = useQuery({
    queryKey: ['next-decision-board', projectId, deps.name],
    queryFn: ({ signal }) => deps.readBoard(projectId ?? '', signal),
    enabled: projectId !== null,
  })
  const found = board.data ? decisionOn(board.data, decisionIdOf(candidate)) : null
  const answer = useAnswer(answerKey(found?.decision_id ?? '', found?.revision ?? 0, deps.viewerId)) ?? null
  // Once an answer is out or in, the choices stay to be read even if the board no longer offers them.
  const shown = found !== null && (answer !== null || answersHere(found, deps.viewerId, now))
  return { decision: shown ? found : null, projectId: projectId ?? '', answer }
}

/** The choices and, under them, what the answer came to. */
function Shown(props: { decision: BoardDecision; answer: Answered; onChoose: (choice: string) => void }) {
  const { decision, answer, onChoose } = props
  const state = answer?.state ?? null
  return (
    <div className="vd" data-decision={decision.decision_id}>
      <div className="vd-choices" role="group" aria-label={CHOICE_LABEL}>
        {decision.choices.map((c) => (
          <Choice
            key={c.key}
            label={c.label}
            chosen={answer?.chosen === c.key && state !== null && standsChosen(state)}
            going={state === 'sending' && answer?.chosen === c.key}
            open={operationFor(answer, c.key, () => 'try') !== null}
            onChoose={() => onChoose(c.key)}
          />
        ))}
      </div>
      <p className="vs-result vd-said" role="status" aria-live="polite" data-phase={state ? phaseOf(state) : 'idle'}>
        {state === 'recorded' && <Tick />}
        {state ? DECISION_SAID[state] : ''}
      </p>
    </div>
  )
}

export function DecisionChoices({ candidate, deps, now, onRecorded }: Props) {
  const { decision, projectId, answer } = useDecision(candidate, deps, now)
  useRecorded(answer?.state === 'recorded', () => onRecorded(candidate.id))
  if (!decision) return null
  return (
    <Shown decision={decision} answer={answer} onChoose={(choice) => send(decision, projectId, answer, choice, deps)} />
  )
}
