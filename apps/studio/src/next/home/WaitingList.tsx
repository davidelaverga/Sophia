// "Everything waiting": the candidates that are not in front, as a collapsed list that opens, and the plain List view
// (the same rows, open). Each row is the surface's own plain row, so its actions are the cards' actions. An expired item
// says so and can be let go.
import { useId, useState } from 'react'
import { PlainRow } from '../surface/PlainList.tsx'
import type { ActionHandlers } from '../surface/perform.ts'
import type { Candidate } from './candidates.ts'
import { phaseOf } from './expired.ts'
import { ASIDE_NOTE, BRING_BACK, EXPIRED_NOTE, LET_GO, NEW_MARK, waitingHeading } from './home-view.ts'

interface Props {
  label: string
  candidates: readonly Candidate[]
  handlers: ActionHandlers<Candidate>
  letGo: ReadonlySet<string>
  now: number
  onLetGo: (id: string) => void
  /** Open from the start, with no heading to press (the List view). */
  open?: boolean
  fresh?: ReadonlySet<string>
  /** Set aside by the person ("not this"): each says so and can be brought back. */
  aside?: ReadonlySet<string>
  onBringBack?: (id: string) => void
}

export function WaitingList(props: Props) {
  const { label, candidates, handlers, letGo, now, onLetGo, open = false, fresh, aside, onBringBack } = props
  const [opened, setOpened] = useState(open)
  const listId = useId()
  if (candidates.length === 0) return null
  return (
    <section className="vh-waiting" aria-label={label} data-waiting>
      {!open && (
        <button
          type="button"
          className="vh-waiting-head"
          aria-expanded={opened}
          aria-controls={listId}
          onClick={() => setOpened((on) => !on)}
        >
          {waitingHeading(candidates.length)}
        </button>
      )}
      <div id={listId} hidden={!opened}>
        <ol className="vh-rows" aria-label={label}>
          {candidates.map((candidate) => (
            <li key={candidate.id} className="vh-entry" data-entry={candidate.id}>
              <ol className="vs-plain">
                <PlainRow candidate={candidate} candidates={candidates} handlers={handlers} />
              </ol>
              {fresh?.has(candidate.id) && <span className="vh-new">{NEW_MARK}</span>}
              {aside?.has(candidate.id) && onBringBack && (
                <p className="vh-expired" data-aside>
                  <span>{ASIDE_NOTE}</span>
                  <button type="button" className="vh-let-go" onClick={() => onBringBack(candidate.id)}>
                    {BRING_BACK}
                  </button>
                </p>
              )}
              {phaseOf(candidate, now, letGo) === 'expired' && (
                <p className="vh-expired" data-expired>
                  <span>{EXPIRED_NOTE}</span>
                  <button type="button" className="vh-let-go" onClick={() => onLetGo(candidate.id)}>
                    {LET_GO}
                  </button>
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
