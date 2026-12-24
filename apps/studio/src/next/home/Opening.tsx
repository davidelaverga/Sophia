// The first piece of Home's board before what waits is known: opening-view.ts says what it says. It is the same piece the way in
// ended with, and what waits comes in its place.
import { useOnline } from '../../features/personal/online.ts'
import { openingSays } from './opening-view.ts'
import type { ReadState } from './needs-read.ts'

interface Props {
  state: Exclude<ReadState, { kind: 'ready' }>
  found: number | null
  onRetry: () => void
  onSignIn: () => void
}

export function Opening({ state, found, onRetry, onSignIn }: Props) {
  const { where, words, more, act } = openingSays(state, found, useOnline())
  return (
    <div
      className="hb-opening"
      data-notice={state.kind}
      role={state.kind === 'refused' ? 'alert' : 'status'}
      aria-busy={state.kind === 'loading' || state.kind === 'slow' || undefined}
    >
      <p className="hb-where">{where}</p>
      <h2 key={words}>{words}</h2>
      {more !== null && <p className="hb-teach">{more}</p>}
      {act && (
        <div className="hb-acts">
          <button type="button" className="hb-act" data-primary onClick={act.does === 'again' ? onRetry : onSignIn}>
            {act.words}
          </button>
        </div>
      )}
    </div>
  )
}
