// Sophia was passed to this person, who pressed nothing: she hears them from then on (docs/plans/what-stays.md). It is said under her
// name, with their microphone at hand, until they answer or she no longer hears them.
import { useState } from 'react'
import { shortName, type FloorView } from './room-view.ts'
import { PASSED, passedFrom, type Holds } from './stays.ts'
import './stays.css'

function usePassed(floor: FloorView, open: boolean) {
  const { holder, mine } = floor
  const now: Holds = { who: holder?.identity ?? null, name: holder ? shortName(holder.name) : '', mine, open }
  const [was, setWas] = useState(now)
  const [from, setFrom] = useState<string | null>(null)
  if (was.who !== now.who || was.mine !== mine || was.open !== open) {
    setWas(now)
    setFrom(passedFrom(was, now))
  }
  return { from, done: () => setFrom(null) }
}

interface Props {
  floor: FloorView
  /** She is in the conversation, and this person in the call. */
  open: boolean
  /** She hears them: their microphone is on. */
  heard: boolean
  onMute: () => void
}

export function PassedToMe({ floor, open, heard, onMute }: Props) {
  const { from, done } = usePassed(floor, open)
  if (from === null) return null
  return (
    <div className="stays-card" role="alert">
      <h2>{PASSED.says(from, heard)}</h2>
      <p>{PASSED.why}</p>
      <div className="stays-answers">
        <button type="button" onClick={done}>
          {PASSED.keep}
        </button>
        {heard && (
          <button
            type="button"
            onClick={() => {
              onMute()
              done()
            }}
          >
            {PASSED.mute}
          </button>
        )}
      </div>
    </div>
  )
}
