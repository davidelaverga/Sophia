// What the host draws above a frame (VP-08): a numbered marker for each pin made on exactly this render, and, while a
// comment is being placed, the elements it can be pinned to. All of it from the element map (elements.ts), which is
// simulated; nothing here reaches into the frame. A pin Sophia proposes is drawn dashed until it is answered: it is
// not a pin.
import { boxStyle, markerStyle, type ElementBox } from './elements.ts'
import type { Numbered } from './pins.ts'

interface Props {
  boxes: readonly ElementBox[]
  pins: readonly Numbered[]
  /** While a comment is being placed: the element chosen so far, and the way to choose one. */
  picking: { chosen: string | null; onPick: (elementId: string) => void } | null
  /** A pin Sophia proposes and the person has not answered: where it would go and the number it would have. */
  pending?: { elementId: string; index: number } | null
}

export function PinLayer({ boxes, pins, picking, pending }: Props) {
  const at = (id: string) => boxes.find((b) => b.id === id)
  const asked = pending ? at(pending.elementId) : undefined
  return (
    <div className="vt-over" data-picking={picking !== null}>
      {picking &&
        boxes.map((box) => (
          <button
            key={box.id}
            type="button"
            className="vt-target"
            style={boxStyle(box)}
            aria-label={`Pin to ${box.label}`}
            aria-pressed={picking.chosen === box.id}
            onClick={() => picking.onPick(box.id)}
          />
        ))}
      {pins.map(({ pin, index }) => {
        const box = at(pin.elementId)
        return box ? (
          <span key={pin.id} className="vt-mark" style={markerStyle(box)} data-pin={index} aria-hidden="true">
            {index}
          </span>
        ) : null
      })}
      {pending && asked && (
        <>
          <span className="vl-pend-box" style={boxStyle(asked)} aria-hidden="true" />
          <span className="vl-pend" style={markerStyle(asked)} data-pin-pending={pending.index} aria-hidden="true">
            {pending.index}
          </span>
        </>
      )}
    </div>
  )
}
