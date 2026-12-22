// "Everything waiting": the candidates that are not in front, as a collapsed list that opens, and the plain List view
// (the same rows, open). Each row is the surface's own plain row, so its actions are the cards' actions. An expired item
// says so and can be let go: the press is held for a few seconds, with Undo where it was (use-held.ts).
import { useEffect, useId, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Tick } from '../surface/components/Tick.tsx'
import { PlainRow } from '../surface/PlainList.tsx'
import type { ActionHandlers } from '../surface/perform.ts'
import type { Candidate } from './candidates.ts'
import { phaseOf } from './expired.ts'
import { expiredRow, NEW_MARK, waitingHeading } from './home-view.ts'

interface Props {
  label: string
  candidates: readonly Candidate[]
  handlers: ActionHandlers<Candidate>
  letGo: ReadonlySet<string>
  now: number
  onLetGo: (id: string) => void
  /** The rows whose "Let it go" is held, and the press that takes one back. */
  held: readonly string[]
  onUndo: (id: string) => void
  /** The rows folding away: their hold is over and they are about to be kept. */
  going?: readonly string[]
  /** Whether the list starts open (as it was left), and told as it is opened or shut. */
  startOpen?: boolean
  onToggle?: (open: boolean) => void
  /** Open from the start, with no heading to press (the List view). */
  open?: boolean
  fresh?: ReadonlySet<string>
}

/** An expired row's note and its press: "Let it go", or, while that is held, that it was let go and Undo. */
function Expired({ held, onPress }: { held: boolean; onPress: () => void }) {
  const row = expiredRow(held)
  return (
    <p className="vh-expired" data-expired data-held={held || undefined}>
      <span role="status">
        {held && <Tick />}
        {row.note}
      </span>
      <button type="button" className="vh-let-go" onClick={onPress}>
        {row.press}
      </button>
    </p>
  )
}

/** The open list lies over the cards: it closes at a press anywhere else, and at Escape with the focus on its press. */
function useAway(section: RefObject<HTMLElement | null>, opened: boolean, close: () => void) {
  const now = useRef(close)
  useEffect(() => {
    now.current = close
  })
  useEffect(() => {
    if (!opened) return undefined
    const away = (e: PointerEvent) => {
      if (e.target instanceof Node && !section.current?.contains(e.target)) now.current()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !section.current?.contains(document.activeElement)) return
      now.current()
      section.current.querySelector<HTMLElement>('[aria-expanded]')?.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', escape)
    }
  }, [section, opened])
}

export function WaitingList(props: Props) {
  const { label, candidates, handlers, letGo, now, onLetGo, held, onUndo, open = false, fresh } = props
  const { going = [], startOpen = false, onToggle } = props
  const [opened, setOpened] = useState(open || startOpen)
  const toggle = () => {
    onToggle?.(!opened)
    setOpened(!opened)
  }
  const listId = useId()
  const section = useRef<HTMLElement>(null)
  useAway(section, opened && !open, toggle)
  if (candidates.length === 0) return null
  return (
    <section ref={section} className="vh-waiting" aria-label={label} data-waiting>
      {!open && (
        <button
          type="button"
          className="vh-waiting-head"
          aria-expanded={opened}
          aria-controls={listId}
          onClick={toggle}
        >
          {waitingHeading(candidates.length)}
        </button>
      )}
      <div id={listId} hidden={!opened}>
        <ol className="vh-rows" aria-label={label}>
          {candidates.map((candidate) => (
            <li
              key={candidate.id}
              className="vh-entry"
              data-entry={candidate.id}
              data-going={going.includes(candidate.id) || undefined}
            >
              <div className="vh-entry-in">
                <ol className="vs-plain">
                  <PlainRow candidate={candidate} candidates={candidates} handlers={handlers} />
                </ol>
                {fresh?.has(candidate.id) && <span className="vh-new">{NEW_MARK}</span>}
                {phaseOf(candidate, now, letGo) === 'expired' && (
                  <Expired
                    held={held.includes(candidate.id)}
                    onPress={() => (held.includes(candidate.id) ? onUndo(candidate.id) : onLetGo(candidate.id))}
                  />
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
