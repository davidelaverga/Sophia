// What Home says while it cannot show what needs the person: waiting, waiting too long, a closed door, a failed read.
// Never an empty Home. The words are in home-view.ts.
import { SLOW_NOTE } from '../../app/useSlow.ts'
import { LOADING, READ_FAILED, refusedNotice, STOP_WAITING, STOPPED, TRY_AGAIN } from './home-view.ts'
import type { ReadState } from './needs-read.ts'

interface Props {
  state: Exclude<ReadState, { kind: 'ready' }>
  onRetry: () => void
  onStop: () => void
  onSignIn: () => void
}

const Button = ({ words, onClick }: { words: string; onClick: () => void }) => (
  <button type="button" className="vn-pill vh-button" onClick={onClick}>
    {words}
  </button>
)

export function HomeNotice({ state, onRetry, onStop, onSignIn }: Props) {
  if (state.kind === 'refused') {
    const notice = refusedNotice(state.status)
    return (
      <section className="vh-notice" data-notice="closed-door" role="alert">
        <h1 className="vh-notice-title">{notice.title}</h1>
        <p>{notice.body}</p>
        <Button words={notice.actionLabel ?? TRY_AGAIN} onClick={onSignIn} />
      </section>
    )
  }
  if (state.kind === 'failed' || state.kind === 'stopped') {
    return (
      <section className="vh-notice" data-notice={state.kind} role="status">
        <p>{state.kind === 'failed' ? READ_FAILED : STOPPED}</p>
        <Button words={TRY_AGAIN} onClick={onRetry} />
      </section>
    )
  }
  return (
    <section className="vh-notice" data-notice={state.kind} role="status" aria-busy="true">
      <p>{LOADING}</p>
      {state.kind === 'slow' && (
        <>
          <p data-slow>{SLOW_NOTE}</p>
          <Button words={STOP_WAITING} onClick={onStop} />
        </>
      )}
    </section>
  )
}
