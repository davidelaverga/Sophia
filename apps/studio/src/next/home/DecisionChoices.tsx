// A decision's own choices, in its card's larger view (decision-view.ts). It renders; the rules of an answer are the
// Studio's (features/work/planning/answers.ts): the same store the Work view reads, so an answer sent here stands
// there too. Nothing shows until the board is read, and nothing at all when the viewer is not its decider or it can no
// longer be answered: the card's own press still opens the record.
import { Button } from '@sophia/ui'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { WorkDecisionAnswer } from '@sophia/contracts'
import { answerKey, operationFor, sendAnswer, useAnswer } from '../../features/work/planning/answers.ts'
import type { BoardDecision } from '../../features/work/planning/board-view.ts'
import { useSlow } from '../../app/useSlow.ts'
import { Tick } from '../surface/components/Tick.tsx'
import type { Candidate } from './candidates.ts'
import {
  answersHere,
  CHOICE_LABEL,
  CHOICES_COMING,
  DECISION_SAID,
  decisionIdOf,
  decisionOn,
  phaseOf,
  questionBeside,
  standsChosen,
} from './decision-view.ts'
import { Lines } from './Lines.tsx'
import { AS_PRESS, parts, waysOf } from './thing-view.ts'
import { useNeedBoard } from './use-need-board.ts'
import type { DecisionDeps } from './use-need-board.ts'

interface Props {
  candidate: Candidate
  deps: DecisionDeps
  now: number
  /** Told once the service has recorded the choice, so the card can say so and go. */
  onRecorded: (candidateId: string, choice: string) => void
  /** What comes of an answer, said before one is given; and the way to what it is about. */
  means?: string
  about?: ReactNode
  /** What there is in its place while it isn't read, and where it can't be answered here. */
  otherwise?: ReactNode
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

/**
 * A refusal because the decision had changed: the board is read again at once, so the choices in view are the current
 * ones, and the refusal stays said under them (an answer is kept per revision, and the newer one has none yet) until
 * an answer to that one says something else. Nothing here changes without its word.
 */
function useChanged(decisionId: string | null, conflicted: boolean, reread: () => unknown): boolean {
  const [at, setAt] = useState<string | null>(null)
  if (conflicted && decisionId !== null && at !== decisionId) setAt(decisionId)
  useEffect(() => {
    if (conflicted) void reread()
  }, [conflicted, reread])
  return at !== null && at === decisionId
}

/** The decision a card is about, as its project's board has it now, and the way to read that board again. */
function useBoardDecision(candidate: Candidate, deps: DecisionDeps) {
  const projectId = candidate.ref.projectId
  const board = useNeedBoard(projectId, deps)
  const found = board.data ? decisionOn(board.data, decisionIdOf(candidate)) : null
  const key = answerKey(found?.decision_id ?? '', found?.revision ?? 0, deps.viewerId)
  const coming = projectId !== null && board.isPending && board.failureCount === 0
  return { found, id: found?.decision_id ?? null, key, projectId: projectId ?? '', reread: board.refetch, coming }
}

/** That decision with its answer; no decision when it is not shown here. */
function useDecision(candidate: Candidate, deps: DecisionDeps, now: number) {
  const { found, id, key, projectId, reread, coming } = useBoardDecision(candidate, deps)
  const answer = useAnswer(key) ?? null
  const changed = useChanged(id, answer?.state === 'conflict', reread)
  const answerable = found !== null && answersHere(found, deps.viewerId, now)
  // Once an answer is out or in, or one was refused because the decision changed, what was shown stays to be read even
  // if the board no longer offers its choices here: they are then closed.
  const shown = answer !== null || changed || answerable
  return { decision: shown ? found : null, projectId, answer, changed, answerable, coming }
}

interface ShownProps {
  decision: BoardDecision
  answer: Answered
  means: string | undefined
  /** The decision's whole question, when the card's sentence does not carry it (questionBeside). */
  question: string | null
  /** An answer to an earlier revision of it was refused because it had changed. */
  changed: boolean
  /** The board offers its choices to this person now. */
  answerable: boolean
  onChoose: (choice: string) => void
}

/** Its choices, each at the end of its way where every one is said whole on a line (thing-view.ts). */
function Choices({ decision, answer, answerable, pressed, onChoose }: ShownProps & { pressed: string | null }) {
  const offered = answer !== null || answerable
  const labels = decision.choices.map((c) => c.label)
  const forks = parts(labels)
  const { ways, h } = waysOf(labels, AS_PRESS, labels.length)
  return (
    <div className="vd-choices" role="group" aria-label={CHOICE_LABEL} data-forks={forks || undefined}>
      {forks && <Lines {...{ ways, h }} chosen={decision.choices.findIndex((c) => c.key === pressed)} />}
      {decision.choices.map((c) => (
        <Choice
          key={c.key}
          label={c.label}
          chosen={pressed === c.key}
          going={answer?.state === 'sending' && pressed === c.key}
          open={offered && operationFor(answer, c.key, () => 'try') !== null}
          onChoose={() => onChoose(c.key)}
        />
      ))}
    </div>
  )
}

const Before = ({ question, means }: Pick<ShownProps, 'question' | 'means'>) => (
  <>
    {question && <p className="vd-question">{question}</p>}
    {means && <p className="hb-teach">{means}</p>}
  </>
)

/** The question when the card does not say it whole, the choices and, under them, what the answer came to. */
function Shown(props: ShownProps) {
  const { decision, answer, question, changed, means } = props
  const state = answer?.state ?? (changed ? 'conflict' : null)
  const pressed = answer !== null && state !== null && standsChosen(state) ? answer.chosen : null
  return (
    <div className="vd" data-decision={decision.decision_id} data-revision={decision.revision}>
      <Before question={question} means={state === null ? means : undefined} />
      <Choices {...props} pressed={pressed} />
      <p className="vs-result vd-said" role="status" aria-live="polite" data-phase={state ? phaseOf(state) : 'idle'}>
        {state === 'recorded' && <Tick />}
        {state ? DECISION_SAID[state] : ''}
      </p>
    </div>
  )
}

/** For as long as this its choices are waited for, before what there is without them is offered. */
const WAITS = 2400
/** Where its choices will be: nothing else is offered there first, to be taken away as they come. */
const Coming = () => (
  <div className="hb-coming" role="status" aria-label={CHOICES_COMING}>
    <i />
    <i />
  </div>
)

export function DecisionChoices({ candidate, deps, now, onRecorded, means, about, otherwise = null }: Props) {
  const { decision, projectId, answer, changed, answerable, coming } = useDecision(candidate, deps, now)
  const late = useSlow(coming, WAITS)
  const chose = decision?.choices.find((c) => c.key === answer?.chosen)?.label ?? ''
  useRecorded(answer?.state === 'recorded', () => onRecorded(candidate.id, chose))
  if (!decision) return coming && !late && otherwise !== null ? <Coming /> : otherwise
  return (
    <>
      <Shown
        decision={decision}
        answer={answer}
        {...{ means }}
        question={questionBeside(decision, candidate)}
        changed={changed}
        answerable={answerable}
        onChoose={(choice) => send(decision, projectId, answer, choice, deps)}
      />
      {answer === null && about}
    </>
  )
}
