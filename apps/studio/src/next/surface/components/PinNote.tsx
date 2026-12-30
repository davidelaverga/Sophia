// A numbered comment pinned to an element of a version. The marker is a button, pressed while its note is selected, and
// the note says in words whether it is resolved.
import { Button, Card } from '@sophia/ui'
import { useId, useState } from 'react'
import { markerName, markerTip, stateWord } from './pin-view.ts'

export interface PinNoteProps {
  index: number
  text: string
  author: string
  versionLabel: string
  resolved: boolean
  /** The `select` event, when the spec bound an action to it. */
  onSelect?: (() => void) | undefined
}

export function PinNote({ index, text, author, versionLabel, resolved, onSelect }: PinNoteProps) {
  const textId = useId()
  const [selected, setSelected] = useState(false)
  return (
    <div className="vs-pin" data-selected={selected} data-resolved={resolved}>
      <Button
        kind="icon"
        className="vs-marker"
        aria-label={markerName({ index, author, versionLabel, resolved })}
        aria-describedby={textId}
        aria-pressed={selected}
        tip={{ label: markerTip(selected), side: 'bottom', align: 'center' }}
        onClick={() => {
          setSelected(!selected)
          onSelect?.()
        }}
      >
        {index}
      </Button>
      <Card as="div" kind="tile" className="vs-bubble">
        <p className="vs-bubble-head">
          <strong>{author}</strong>
          <span>{versionLabel}</span>
          <span className="vs-pin-state">{stateWord(resolved)}</span>
        </p>
        <p id={textId} className="vs-bubble-text">
          {text}
        </p>
      </Card>
    </div>
  )
}
