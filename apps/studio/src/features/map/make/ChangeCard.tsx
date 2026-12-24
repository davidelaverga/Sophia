// What should be otherwise at one part of something Sophia made (docs/plans/made-on-the-board.md): it is written over the room's foot, and goes
// to her with the part it is about. It comes out of the foot as all that is asked there does (voice/Ledge.tsx).
import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import './made.css'

interface Props {
  part: string
  sending: boolean
  onSend: (text: string) => void
  onClose: () => void
}

export function ChangeCard({ part, sending, onSend, onClose }: Props) {
  const [text, setText] = useState('')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.focus({ preventScroll: true }), [part])
  const send = (e: SyntheticEvent) => {
    e.preventDefault()
    if (text.trim() !== '' && !sending) onSend(text.trim())
  }
  return (
    <form
      className="made-ask"
      onSubmit={send}
      onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}
    >
      <label>
        <span>
          What should change in <b>{part}</b>?
        </span>
        <input
          ref={field}
          type="text"
          value={text}
          maxLength={500}
          autoComplete="off"
          placeholder="Say it in your own words"
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <button type="submit" className="pill primary" disabled={text.trim() === '' || sending}>
        {sending ? 'Sending…' : 'Ask Sophia'}
      </button>
      <button type="button" className="pill" onClick={onClose}>
        Not now
      </button>
    </form>
  )
}
