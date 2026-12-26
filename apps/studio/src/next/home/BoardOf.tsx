// Home's board (features/home/HomeBoard.tsx) given what waits on the person: each candidate in words, and what there is to press
// for it. A decision is chosen where it stands and a guest is let in from here; whatever is answered elsewhere is opened
// there. What was settled stays as a receipt for as long as one is here.
import { Button } from '@sophia/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ProjectSummary } from '@sophia/contracts'
import type { Given, Receipt } from '../../features/home/HomeBoard.tsx'
import type { ActionHandlers } from '../surface/perform.ts'
import { useCardActions } from '../surface/use-card-actions.ts'
import type { Asked } from './Asked.tsx'
import { among } from './asked.ts'
import { takeSettled } from '../../app/came.ts'
import { SAYS_FOR } from './begin.ts'
import { ANSWERED, ITS_TASK, receiptOf, waitsOf } from './board-view.ts'
import type { Candidate } from './candidates.ts'
import { DecisionChoices } from './DecisionChoices.tsx'
import { PermissionDetail } from './PermissionDetail.tsx'
import type { DecisionDeps } from './use-need-board.ts'

/** Where it is said what a project is for (SaysFor.tsx), and what to do once it was. */
export type Writes = (project: ProjectSummary, onSaid: (words: string) => void) => ReactNode

interface ActsProps {
  candidate: Candidate
  candidates: readonly Candidate[]
  handlers: ActionHandlers<Candidate>
  onSettled: (words: string) => void
}

const nothing = () => null
const NONE: readonly Receipt[] = []

/** What a candidate's own presses are, and how the last one went. What would open its larger view opens its record. */
function Acts({ candidate, candidates, handlers, onSettled }: ActsProps) {
  const { state, begin, run } = useCardActions(candidate.id, candidates, handlers, nothing)
  const settled = state.phase === 'done' && state.leaves ? state.words : null
  useEffect(() => {
    if (settled !== null) onSettled(settled)
  }, [settled, onSettled])
  return (
    <>
      {candidate.actions
        .toSorted((a, b) => Number(b.primary) - Number(a.primary))
        .map(({ name, label, primary }) => (
          <Button
            key={name}
            kind="pill"
            className="hb-act"
            data-primary={primary || undefined}
            aria-busy={state.phase === 'sending' || undefined}
            onClick={() => {
              begin(name)
              void run(name === 'openFocus' || name === 'openApproval' ? 'openRecord' : name)
            }}
          >
            {label}
          </Button>
        ))}
      <p className="hb-said-of" role="status">
        {state.phase === 'refused' ? state.words : ''}
      </p>
    </>
  )
}

/** A question is about a task: whoever doesn't know which has it from here, with the question on it. */
const ItsTask = ({ candidate, handlers }: Pick<ActsProps, 'candidate' | 'handlers'>) => (
  <button
    type="button"
    className="hb-later"
    onClick={() => void handlers.openRecord?.({ action: 'openRecord', candidateId: candidate.id }, candidate)}
  >
    {ITS_TASK}
  </button>
)

/** What was done is read where it was pressed for so long, before the next comes there; whoever leaves has it settled as they go. */
const READS = 2200
function useOnce() {
  const all = useRef(new Map<() => void, ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const waits = all.current
    return () => {
      for (const [then, timer] of waits) {
        clearTimeout(timer)
        then()
      }
      waits.clear()
    }
  }, [])
  return useCallback((then: () => void) => {
    const timer = setTimeout(() => {
      all.current.delete(then)
      then()
    }, READS)
    all.current.set(then, timer)
  }, [])
}

/** What was settled, the last first; and what they settled where this took them, said as they come back (app/came.ts). */
function useKept() {
  const [kept, setKept] = useState<readonly Receipt[]>(NONE)
  useEffect(() => setKept((was) => [...takeSettled(), ...was]), [])
  const keeps = useCallback((is: Receipt) => setKept((was) => [is, ...was.filter((r) => r.id !== is.id)]), [])
  return { kept, keeps }
}

interface Props extends Pick<
  Given,
  'notice' | 'coming' | 'stale' | 'since' | 'start' | 'after' | 'undo' | 'begun' | 'onAsk'
> {
  writes: Writes
  /** What waits on them and is none of the service's needs (Asked.tsx). */
  asked: readonly Asked[]
  /** In the order they are to be seen in. */
  candidates: readonly Candidate[]
  fresh: ReadonlySet<string>
  handlers: ActionHandlers<Candidate>
  decisions: DecisionDeps | undefined
  now: number
  leave: (id: string) => void
  board: (given: Given) => ReactNode
}

export function BoardOf(props: Props) {
  const { candidates, asked, fresh, handlers, decisions, now, leave, board } = props
  const { notice, coming, stale, since, start, after, undo, begun, onAsk, writes } = props
  const { kept, keeps } = useKept()
  const once = useOnce()
  const settle = useCallback(
    (candidate: Candidate, done: string) =>
      once(() => {
        keeps(receiptOf(candidate, done))
        leave(candidate.id)
      }),
    [keeps, leave, once],
  )
  // What was settled here is gone from then on, whatever the next read has.
  const open = useMemo(() => asked.filter(({ waits: w }) => !kept.some((r) => r.id === w.id)), [asked, kept])
  // Who is meeting has its own piece there: it waits on nobody.
  const waits = useMemo(
    () =>
      among(
        candidates.filter((c) => c.kind !== 'room-live').map((c) => waitsOf(c, fresh.has(c.id))),
        open.map(({ waits: w }) => w),
      ),
    [candidates, fresh, open],
  )
  const receipts = kept.filter((r) => !candidates.some((c) => c.id === r.id))
  const acts = (id: string) => {
    const other = open.find(({ waits: w }) => w.id === id)
    if (other)
      return other.acts((done, then) =>
        once(() => {
          keeps({ id, words: other.waits.words, done })
          then()
        }),
      )
    const candidate = candidates.find((c) => c.id === id)
    if (!candidate) return null
    const own = (
      <Acts key={id} {...{ candidate, candidates, handlers }} onSettled={(words) => settle(candidate, words)} />
    )
    if (candidate.kind === 'decision' && decisions)
      return (
        <DecisionChoices
          key={id}
          {...{ candidate, now }}
          deps={decisions}
          means={ANSWERED}
          about={<ItsTask {...{ candidate, handlers }} />}
          onRecorded={(_, choice) => settle(candidate, choice)}
          otherwise={own}
        />
      )
    return (
      <>
        {candidate.kind === 'permission' && decisions && <PermissionDetail candidate={candidate} deps={decisions} />}
        {own}
      </>
    )
  }
  const says: Given['writes'] = (project) =>
    writes(project, (words) => keeps({ id: `brief:${project.projectId}`, words, done: SAYS_FOR.done }))
  return board({ notice, coming, stale, since, start, after, undo, begun, onAsk, writes: says, waits, receipts, acts })
}
