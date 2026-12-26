// Something is written of what Sophia makes (docs/plans/made-on-the-board.md): what should be otherwise at one part of it, or a line of what
// is asked before it is made. It comes out of the room's foot as all that is asked there does (voice/Ledge.tsx).
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import './made.css'

interface Props {
  /** What is asked of whoever writes; what is there already, and what is said for an empty field. */
  asks: ReactNode
  was?: string
  /** What the field begins with, which can be sent as it is. */
  starts?: string
  hint: string
  /** The name of the press that sends it. */
  goes: string
  sending: boolean
  onSend: (text: string) => void
  /** Something else that can be done with the same words. */
  also?: { goes: string; onSend: (text: string) => void } | undefined
  onClose: () => void
  /** Takes it away altogether; only what is there already can be. */
  onDrop?: (() => void) | undefined
}

export function ChangeCard({
  asks,
  was = '',
  starts = was,
  hint,
  goes,
  sending,
  onSend,
  also,
  onClose,
  onDrop,
}: Props) {
  const [text, setText] = useState(starts)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.focus({ preventScroll: true }), [])
  const said = text.trim()
  const same = said === was
  const send = (e: SyntheticEvent) => {
    e.preventDefault()
    if (said !== '' && !same && !sending) onSend(said)
  }
  return (
    <form
      className="made-ask"
      onSubmit={send}
      onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}
    >
      <label>
        <span>{asks}</span>
        <input
          ref={field}
          type="text"
          value={text}
          maxLength={500}
          autoComplete="off"
          placeholder={hint}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <button type="submit" className="pill primary" disabled={said === '' || same || sending}>
        {sending ? 'Sending…' : goes}
      </button>
      {also && (
        <button type="button" className="pill" disabled={said === '' || sending} onClick={() => also.onSend(said)}>
          {also.goes}
        </button>
      )}
      {onDrop && (
        <button type="button" className="pill" disabled={sending} onClick={onDrop}>
          Take it out
        </button>
      )}
      <button type="button" className="pill" onClick={onClose}>
        Not now
      </button>
    </form>
  )
}
