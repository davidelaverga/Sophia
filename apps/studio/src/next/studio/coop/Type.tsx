// The text mode of a live session (VP-08 candidate; SIMULATED): a box where her light was, and her light small beside
// it as the way back to voice. What is typed becomes the person's turn on this page and goes nowhere: no request is
// made, and the note under the box says so.
import type { KeyboardEvent, ReactNode } from 'react'
import { SendSign } from './icons.tsx'
import { TYPED_MOST, typedWords } from './mode.ts'
import { MESSAGE, SEND, TO_VOICE, TYPED_NOTE, VOICE_TIP } from './words.ts'

interface TipProps {
  /** What the tip says, shown on hover and on keyboard focus. */
  words: string
  id: string
  /** Where it opens from: the control's middle, or its start where that is near the page's edge. */
  from?: 'start'
  /** The tip only repeats the control's own name: it is for the eye, and is not read out a second time. */
  named?: boolean
  children: ReactNode
}

/** A control with its tip: the tip is in the page, so it is there for the keyboard as it is for the pointer. */
export function Tipped({ words, id, from, named, children }: TipProps) {
  return (
    <span className="vl-tipped" data-from={from}>
      {children}
      <span className="vl-tip" role="tooltip" id={id} aria-hidden={named}>
        {words}
      </span>
    </span>
  )
}

interface Props {
  draft: string
  onDraft: (next: string) => void
  /** Takes what was typed: true where it became a turn. */
  onSend: (words: string) => boolean
  onVoice: () => void
  /** Her light, small. */
  orb: ReactNode
}

export function TypeBox({ draft, onDraft, onSend, onVoice, orb }: Props) {
  const ready = typedWords(draft) !== null
  const send = () => {
    if (ready && onSend(draft)) onDraft('')
  }
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    send()
  }
  return (
    <div className="vl-type">
      <Tipped words={VOICE_TIP} id="vl-tip-voice" from="start">
        <button
          type="button"
          className="vl-orb-btn"
          aria-label={TO_VOICE}
          aria-describedby="vl-tip-voice"
          data-to="voice"
          onClick={onVoice}
        >
          {orb}
        </button>
      </Tipped>
      <textarea
        className="vl-box"
        rows={1}
        dir="auto"
        aria-label={MESSAGE}
        aria-describedby="vl-type-note"
        placeholder={MESSAGE}
        maxLength={TYPED_MOST}
        value={draft}
        onChange={(event) => onDraft(event.target.value)}
        onKeyDown={onKey}
      />
      <button type="button" className="vl-icon vl-send" aria-label={SEND} aria-disabled={!ready} onClick={send}>
        <SendSign />
      </button>
      <p className="vl-type-note" id="vl-type-note">
        {TYPED_NOTE}
      </p>
    </div>
  )
}
