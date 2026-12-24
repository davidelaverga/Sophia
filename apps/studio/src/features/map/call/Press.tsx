// A press on a picture that is shared, wherever that is: on the wall of the room, or among the faces.
import { useRef, type PointerEvent } from 'react'
import { FAR, partly } from './Hand.tsx'

/** Where on it, as parts of its width and its height, whichever way it hangs. */
function placeOf({ nativeEvent, currentTarget: { offsetWidth, offsetHeight } }: PointerEvent<HTMLElement>) {
  const { offsetX, offsetY } = nativeEvent
  return {
    x: Math.min(1, Math.max(0, offsetX / offsetWidth)),
    y: Math.min(1, Math.max(0, offsetY / offsetHeight)),
  }
}

/** A press on it: opened, it points there; and the hand says so while it is over it. */
export function Press({
  label,
  opened,
  onPress,
}: {
  label: string
  opened: boolean
  onPress: (at: { x: number; y: number }) => void
}) {
  const hand = useRef<HTMLSpanElement>(null)
  const over = (e: PointerEvent<HTMLElement>) => {
    const { x, y } = placeOf(e)
    Object.assign(hand.current?.style ?? {}, { left: partly(x), top: partly(y) })
    hand.current?.toggleAttribute('data-left', x > FAR)
    hand.current?.setAttribute('data-at', '')
  }
  return (
    <>
      <button
        type="button"
        className="wall-press"
        aria-label={label}
        onPointerMove={opened ? over : undefined}
        onPointerUp={(e) => e.button === 0 && onPress(placeOf(e))}
        // By the keyboard there is no place on it: opened, it points at the middle.
        onKeyDown={(e) => e.key === 'Enter' && onPress({ x: 0.5, y: 0.5 })}
      />
      {opened && (
        <span ref={hand} className="wall-point wall-hand" aria-hidden>
          <b>Press to point here</b>
        </span>
      )}
    </>
  )
}
