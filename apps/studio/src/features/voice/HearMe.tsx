// A press that lets Sophia hear this person. The first time in a project it asks, there and before she does, whether she may take
// notes from it (docs/plans/what-stays.md); either answer lets her hear them, and Escape or a press elsewhere nothing.
import { useState, type ReactNode } from 'react'
import { usePopover } from '@sophia/ui'
import { STAYS } from './stays.ts'
import { useStaysHere, type StaysHere } from './use-stays.ts'
import './stays.css'

interface Props {
  /** It is this person she would hear, and not whoever has the floor. */
  me: boolean
  busy: boolean
  className?: string
  onGo: () => void
  children: ReactNode
}

interface AnswersProps {
  stays: StaysHere
  onAnswer: (consent: 'accepted' | 'declined') => void
}

function Answers({ stays: { busy, failed }, onAnswer }: AnswersProps) {
  const answer = (consent: 'accepted' | 'declined', words: string) => (
    <button type="button" aria-disabled={busy || undefined} onClick={() => onAnswer(consent)}>
      {words}
    </button>
  )
  return (
    <>
      <h2>{STAYS.asks}</h2>
      <p>{STAYS.asksWhat}</p>
      <div className="stays-answers">
        {answer('accepted', STAYS.yes)}
        {answer('declined', STAYS.no)}
      </div>
      {failed && <small role="alert">{STAYS.unsure}</small>}
      <section>
        <strong>{STAYS.sound}</strong>
        <small>{STAYS.google}</small>
      </section>
    </>
  )
}

function Asking({ stays, me, busy, className, onGo, children }: Required<Props> & { stays: StaysHere }) {
  const [open, setOpen] = useState(false)
  const popover = usePopover(open, () => setOpen(false))
  const asks = me && stays.notes === 'unasked'
  const answer = async (consent: 'accepted' | 'declined') => {
    if (!(await stays.choose(consent))) return
    popover.opener.current?.focus()
    setOpen(false)
    onGo()
  }
  return (
    <div ref={popover.wrap} className="hear-me">
      <button
        ref={popover.opener}
        type="button"
        className={className}
        aria-haspopup={asks ? 'dialog' : undefined}
        aria-expanded={asks ? open : undefined}
        disabled={busy}
        onClick={() => (asks ? setOpen(!open) : onGo())}
      >
        {children}
      </button>
      {open && (
        <div
          ref={popover.panel}
          className="stays-card"
          role="dialog"
          aria-label={STAYS.asks}
          onKeyDown={popover.onKeyDown}
        >
          <Answers stays={stays} onAnswer={(consent) => void answer(consent)} />
        </div>
      )}
    </div>
  )
}

export function HearMe({ className = 'pill warm', ...props }: Props) {
  const stays = useStaysHere()
  if (stays) return <Asking {...props} className={className} stays={stays} />
  const { busy, onGo, children } = props
  return (
    <button type="button" className={className} disabled={busy} onClick={onGo}>
      {children}
    </button>
  )
}
