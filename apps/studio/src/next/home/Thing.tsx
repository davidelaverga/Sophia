// The thing itself, drawn on its card on Home: a decision is a line that parts into its ways, a tool's request is its screen
// with the very words it would run, a guest stands at a door with light behind it, whoever wrote is their own mark, and what
// Sophia says is her light. Seen only (the card hides it from a screen reader): the card's sentence says all of it in
// words, and none of it is a press of its own; the card is.
import type { ReactNode } from 'react'
import type { Candidate } from './candidates.ts'
import { decisionIdOf, decisionOn } from './decision-view.ts'
import { permissionOn } from './permission-view.ts'
import { Lines } from './Lines.tsx'
import { askedOf, initialsOf, waysOf } from './thing-view.ts'
import { useNeedBoard } from './use-need-board.ts'
import type { DecisionDeps } from './use-need-board.ts'
import './things.css'

interface Drawn {
  candidate: Candidate
  deps: DecisionDeps
}

/** The line that parts, and what stands at the end of each way. While the board is read, only the line. */
function Fork({ candidate, deps }: Drawn) {
  const board = useNeedBoard(candidate.ref.projectId, deps)
  const decision = board.data ? decisionOn(board.data, decisionIdOf(candidate)) : null
  const { ways, h } = waysOf(decision?.choices.map((c) => c.label) ?? ['', ''])
  if (board.data && !decision) return null
  return (
    <div className="vo-fork" data-reading={!decision || undefined}>
      <Lines ways={ways} h={h} />
      <span className="vo-ways">
        {ways.map((way) => (
          <span key={way.d} className="vo-way">
            {way.label}
          </span>
        ))}
      </span>
    </div>
  )
}

/** The words the tool would run, as they would stand at its prompt. */
function Screen({ candidate, deps }: Drawn) {
  const board = useNeedBoard(candidate.ref.projectId, deps)
  const detail = board.data ? permissionOn(board.data, candidate, deps.viewerId) : null
  if (board.data && !detail) return null
  const asked = askedOf(detail?.asked ?? '')
  return (
    <div className="vo-screen">
      {asked.does !== null && <span className="vo-does">{asked.does}</span>}
      <code>
        {asked.runs}
        <i className="vo-caret" />
      </code>
    </div>
  )
}

/** A door with someone behind it: it is ajar while they wait, and opens once they are let in. */
const Door = ({ who }: { who: string | null }) => (
  <div className="vo-door">
    <span className="vo-door-who">{who}</span>
    <span className="vo-door-leaf" />
  </div>
)

const Sheets = () => (
  <span className="vo-sheets">
    <i />
    <i />
    <i />
  </span>
)

/** How each kind is drawn; a kind that is not here is its words. */
const DRAWN: Partial<Record<Candidate['kind'], (candidate: Candidate, deps: DecisionDeps | undefined) => ReactNode>> = {
  decision: (candidate, deps) => deps && <Fork candidate={candidate} deps={deps} />,
  permission: (candidate, deps) => deps && <Screen candidate={candidate} deps={deps} />,
  guest: (candidate) => <Door who={initialsOf(candidate)} />,
  mention: (candidate) => <span className="vo-face">{initialsOf(candidate)?.charAt(0) ?? '@'}</span>,
  reply: () => <span className="vs-mark vo-light" data-family="sophia" />,
  'version-ready': () => <Sheets />,
  'approval-wanted': () => <Sheets />,
}

/** What is drawn for a candidate; null for a kind that is its words. */
export const thingOf = (candidate: Candidate, deps: DecisionDeps | undefined): ReactNode =>
  DRAWN[candidate.kind]?.(candidate, deps) ?? null
