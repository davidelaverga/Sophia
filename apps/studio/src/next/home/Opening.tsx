// The first piece of Home's board before what waits is known: opening-view.ts says what it says. It is the same piece the way in
// ended with, and what waits comes in its place.
import { triesAgain } from '../../features/light/her/now.ts'
import { useState } from 'react'
import { useOnline } from '../../features/personal/online.ts'
import { useSlow } from '../../app/useSlow.ts'
import { openingSays, OPENS, SAID_ONCE } from './opening-view.ts'
import { useReadable } from './readable.ts'
import type { ReadState } from './needs-read.ts'

interface Props {
  state: Exclude<ReadState, { kind: 'ready' }>
  found: number | null
  onRetry: () => void
  onSignIn: () => void
}

/** That nobody answers, or that there is no connection, is said here for as long as it is read: not at the foot of the page too. */
const saysLink = (act: { does: string } | null) => act?.does === 'again' || undefined

export function Opening({ state, found, onRetry, onSignIn }: Props) {
  const online = useOnline()
  // What opens in a moment is said once, as on the way in; only what goes on is said by its parts.
  const goesOn = useSlow(state.kind === 'loading', SAID_ONCE)
  const now = state.kind === 'loading' && online && !goesOn ? OPENS : openingSays(state, found, online)
  const { where, words, more, act } = useReadable(now, now.words)
  const again = () => {
    triesAgain()
    onRetry()
  }
  // The way in was saying it as Home took it (next/way-in/Holds.tsx).
  const [said] = useState(() => document.documentElement.hasAttribute('data-said'))
  return (
    <div
      className="hb-opening"
      data-notice={state.kind}
      data-says-link={saysLink(act)}
      data-said={said ? (words === OPENS.words ? 'once' : '') : undefined}
      role={state.kind === 'refused' ? 'alert' : 'status'}
      aria-busy={state.kind === 'loading' || state.kind === 'slow' || undefined}
    >
      <p className="hb-where">{where}</p>
      <h2 key={words}>{words}</h2>
      {more !== null && <p className="hb-teach">{more}</p>}
      {act && (
        <div className="hb-acts">
          <button type="button" className="hb-act" data-primary onClick={act.does === 'again' ? again : onSignIn}>
            {act.words}
          </button>
        </div>
      )}
    </div>
  )
}
