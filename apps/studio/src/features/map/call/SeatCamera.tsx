// Someone's camera, in their own seat at the table (docs/plans/call-thread.md): it is where their figure was, and as large, so nothing else in the
// room moves. Until there is a picture their figure stays, and says that one is coming; and if the picture stops it says that, and which
// is the last there was.
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { VideoFeed } from '../../voice/livekit-room.ts'
import { VideoView } from '../../voice/VideoStage.tsx'
import './seat-camera.css'

/** A camera has a new picture many times in a second: with none for so long it has stopped. */
const STOPS = 4000
const LOOKS = 1000

export type Camera = 'comes' | 'live' | 'stopped'

/** Whether there is a picture yet, and whether they go on coming. */
export function useCamera(box: RefObject<HTMLElement | null>, feed: VideoFeed | undefined): Camera | null {
  const [is, setIs] = useState<Camera>('comes')
  useEffect(() => {
    setIs('comes')
    const video = box.current?.querySelector('video')
    if (!feed || !video) return undefined
    let [last, live, handle] = [0, true, 0]
    const seen = () => {
      if (!live) return
      last = performance.now()
      setIs('live')
      handle = video.requestVideoFrameCallback(seen)
    }
    handle = video.requestVideoFrameCallback(seen)
    // A page out of sight draws nothing: that nothing comes there says nothing of them.
    const looks = setInterval(() => {
      if (document.hidden) last = performance.now()
      else if (last > 0 && performance.now() - last > STOPS) setIs('stopped')
    }, LOOKS)
    return () => {
      live = false
      video.cancelVideoFrameCallback(handle)
      clearInterval(looks)
    }
  }, [box, feed])
  return feed ? is : null
}

interface Props {
  feed: VideoFeed
  /** Told as it is another. */
  onIs: (is: Camera | null) => void
}

export function SeatCamera({ feed, onIs }: Props) {
  const box = useRef<HTMLSpanElement>(null)
  const is = useCamera(box, feed)
  useEffect(() => onIs(is), [is, onIs])
  useEffect(() => () => onIs(null), [onIs])
  return (
    <span ref={box} className="seat-camera" data-is={is}>
      <VideoView feed={feed} fit="cover" />
      {is === 'stopped' && <span className="seat-camera-says">Picture stopped</span>}
    </span>
  )
}
