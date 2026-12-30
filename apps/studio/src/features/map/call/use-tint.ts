// The screen that has the board lights the room, a little and slowly, in its own colour (tint.ts, docs/plans/room-alive.md).
import { useEffect, type RefObject } from 'react'
import { roomNow } from '../world/world.ts'
import { isOther, NO_TINT, tintOf, type Tint } from './tint.ts'

/** Looked at this often, in milliseconds, and as small as this: only its colour is asked. */
const LOOKS = 700
const SMALL = { w: 16, h: 9 }

function colourOf(video: HTMLVideoElement, on: CanvasRenderingContext2D): Tint {
  on.drawImage(video, 0, 0, SMALL.w, SMALL.h)
  return tintOf(on.getImageData(0, 0, SMALL.w, SMALL.h).data)
}

export function useTint(box: RefObject<HTMLElement | null>, has: boolean): void {
  useEffect(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: SMALL.w, height: SMALL.h })
    const on = has ? canvas.getContext('2d', { willReadFrequently: true }) : null
    if (!on) return undefined
    let was = NO_TINT
    const look = () => {
      const video = box.current?.querySelector('video')
      if (document.hidden || !video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
      const is = colourOf(video, on)
      if (!isOther(was, is)) return
      was = is
      roomNow()?.scene.tints(is)
    }
    const timer = setInterval(look, LOOKS)
    return () => {
      clearInterval(timer)
      roomNow()?.scene.tints(NO_TINT)
    }
  }, [box, has])
}
