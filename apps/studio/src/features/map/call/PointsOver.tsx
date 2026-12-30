// Who points at what is shared, over a picture of it that is somewhere else than on the wall: in the small window of whoever shares it
// (voice/CallPip.tsx), who is looking at another of their own.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PointsNow } from '../../voice/people-kept.ts'
import type { Point } from '../../voice/point-signal.ts'
import type { RoomParticipant } from '../../voice/room-view.ts'
import { Hand } from './Hand.tsx'
import { Press } from './Press.tsx'
import { pointsOn, shapeOf } from './shown.ts'
import './shared.css'

interface Props {
  /** Whose screen it is. */
  on: string
  people: readonly RoomParticipant[]
  points: PointsNow
  /** This person points there: where the picture is large enough to be pressed at a place of it. */
  onPoint?: ((at: Point) => void) | undefined
}

export function PointsOver({ on, people, points: all, onPoint }: Props) {
  const points = useSyncExternalStore(all.listen, all.now)
  const place = useRef<HTMLSpanElement>(null)
  const [shape, setShape] = useState(16 / 9)
  // The picture stands whole in its window, with bands beside it where that has another shape.
  useEffect(() => {
    const video = place.current?.parentElement?.querySelector('video')
    if (!video) return undefined
    const look = () => setShape(shapeOf(video.videoWidth, video.videoHeight))
    look()
    video.addEventListener('resize', look)
    return () => video.removeEventListener('resize', look)
  }, [on])
  return (
    <span ref={place} className="wall-over" style={{ aspectRatio: String(shape) }}>
      {onPoint && <Press label="Point at this screen" opened onPress={(at) => onPoint({ on, ...at })} />}
      {pointsOn(points, people, on).map((p) => (
        <Hand key={p.who + String(p.mine)} {...p} />
      ))}
    </span>
  )
}
