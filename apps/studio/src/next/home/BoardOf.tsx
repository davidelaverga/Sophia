// Home's board (features/home/HomeBoard.tsx) given what waits on the person: each candidate in words, and what there is to press
// for it. A decision is chosen where it stands and a guest is let in from here; whatever is answered elsewhere is opened
// there. What was settled stays as a receipt for as long as one is here.
import { Button } from '@sophia/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Given, Receipt } from '../../features/home/HomeBoard.tsx'
import type { ActionHandlers } from '../surface/perform.ts'
import { useCardActions } from '../surface/use-card-actions.ts'
import type { Asked } from './Asked.tsx'
import { among } from './asked.ts'
import { receiptOf, waitsOf } from './board-view.ts'
import type { Candidate } from './candidates.ts'
import { DecisionChoices } from './DecisionChoices.tsx'
import { PermissionDetail } from './PermissionDetail.tsx'
import type { DecisionDeps } from './use-need-board.ts'

interface ActsProps {
  candidate: Candidate
  candidates: readonly Candidate[]
  handlers: ActionHandlers<Candidate>
  onSettled: (words: string) => void
}

const nothing = () => null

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

interface Props extends Pick<
  Given,
  'notice' | 'coming' | 'stale' | 'since' | 'start' | 'after' | 'undo' | 'begun' | 'onAsk' | 'onBrief'
> {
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
  const { notice, coming, stale, since, start, after, undo, begun, onAsk, onBrief } = props
  const [kept, setKept] = useState<readonly Receipt[]>([])
  const keeps = useCallback((is: Receipt) => setKept((was) => [is, ...was.filter((r) => r.id !== is.id)]), [])
  const settle = useCallback(
    (candidate: Candidate, done: string) => {
      keeps(receiptOf(candidate, done))
      leave(candidate.id)
    },
    [keeps, leave],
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
    if (other) return other.acts((done) => keeps({ id, words: other.waits.words, done }))
    const candidate = candidates.find((c) => c.id === id)
    if (!candidate) return null
    const own = (
      <Acts key={id} {...{ candidate, candidates, handlers }} onSettled={(words) => settle(candidate, words)} />
    )
    if (candidate.kind === 'decision' && decisions)
      return (
        <DecisionChoices
          key={id}
          candidate={candidate}
          deps={decisions}
          now={now}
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
  return board({ notice, coming, stale, since, start, after, undo, begun, onAsk, onBrief, waits, receipts, acts })
}
