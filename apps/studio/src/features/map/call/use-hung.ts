// What OnTheWall.tsx has of the page: the shape of the picture and the last of it, and it hung on the wall (hang.ts) for as long as it is there.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { VideoFeed } from '../../voice/livekit-room.ts'
import type { Rect } from '../make/laid.ts'
import { hangs, type Hangs } from './hang.ts'
import type { WallProps } from './OnTheWall.tsx'
import { shapeOf } from './shown.ts'

/** Its own width, in its own pixels: what is written on it is laid out by that. */
export const WIDE = 1280
type Box = RefObject<HTMLElement | null>

/** Whoever shows it, where the page has them now: the middle of them. */
function seatOf(stage: HTMLElement | null, id: string, shape: number): Rect | null {
  if (!stage || id === '') return null
  const seat = `.gathered-seat[data-actor="${CSS.escape(id)}"] .gathered-body`
  const [box, on] = [stage.querySelector(seat)?.getBoundingClientRect(), stage.getBoundingClientRect()]
  if (!box || box.width === 0) return null
  const w = box.width * 0.62
  return { x: box.left - on.left + (box.width - w) / 2, y: box.top - on.top + box.height * 0.4, w, h: w / shape }
}

/** A page that is shown is as tall as leaves its lines the width they are read by. */
const PAGE = 1.62
/** The shape it has, as its first picture says it; and whether there is one. */
export function usePicture(box: Box, feed: VideoFeed | null) {
  const [shape, setShape] = useState(feed ? 16 / 9 : PAGE)
  const [began, setBegan] = useState(feed === null)
  useEffect(() => {
    const video = box.current?.querySelector('video')
    if (!video) return undefined
    const look = () => {
      if (video.videoWidth === 0) return
      setBegan(true)
      setShape(shapeOf(video.videoWidth, video.videoHeight))
    }
    look()
    const whens = ['loadeddata', 'resize', 'playing'] as const
    for (const when of whens) video.addEventListener(when, look)
    return () => {
      for (const when of whens) video.removeEventListener(when, look)
    }
  }, [box, feed])
  return { shape, began }
}

/** The last picture there was, kept for when there are no more: a track that ended leaves nothing. */
const EACH = 1000
export function useLast(box: Box, last: RefObject<HTMLCanvasElement | null>, on: boolean) {
  useEffect(() => {
    const [video, canvas] = [box.current?.querySelector('video'), last.current]
    if (!on || !video || !canvas) return undefined
    const keep = () => {
      if (video.videoWidth === 0 || !video.srcObject) return
      Object.assign(canvas, { width: 640, height: Math.round((640 * video.videoHeight) / video.videoWidth) })
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
    }
    keep()
    const keeps = setInterval(keep, EACH)
    return () => clearInterval(keeps)
  }, [box, last, on])
}

const PHONE = 600
const moved = ({ x, y }: { x: number; y: number }) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`

/** It hangs there, and goes wherever it is to hang next; from whoever shows it, and back to them. */
export function useHung(box: Box, { stage, feed, at, over, onGone, main, opened }: WallProps, shape: number) {
  const { x, y, w, h } = at(shape)
  const hung = useRef<Hangs>(null)
  const latest = useRef({ onGone, shape })
  useLayoutEffect(() => {
    latest.current = { onGone, shape }
  })
  // What is said of it is on the page: its name under it, and what is pressed at its upper corner.
  const [name, acts] = [useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)]
  const [first] = useState(() => ({ at: { x, y, w, h }, own: { w: WIDE, h: WIDE / shape } }))
  const identity = feed?.identity ?? ''
  useLayoutEffect(() => {
    if (!box.current) return undefined
    const is = hangs(box.current, first.at, {
      own: first.own,
      seat: () => seatOf(stage.current, identity, latest.current.shape),
      gone: () => latest.current.onGone(),
      tells: ([, right, foot, left], turned) => {
        const under = { x: (foot.x + left.x) / 2, y: Math.max(foot.y, left.y) }
        if (name.current) name.current.style.transform = moved(under)
        if (acts.current) acts.current.style.transform = `${moved(right)}${turned ? ' rotate(90deg)' : ''}`
      },
    })
    hung.current = is
    return () => is.stop()
  }, [box, stage, identity, first, name, acts])
  useLayoutEffect(() => {
    // Once it is over it goes back from where it hung.
    const is = over ? null : hung.current
    is?.goes({ x, y, w, h }, { w: WIDE, h: WIDE / shape })
  }, [x, y, w, h, shape, over])
  useLayoutEffect(() => {
    const is = hung.current
    is?.leaves(over)
  }, [over])
  const turns = opened && window.innerWidth <= PHONE
  useLayoutEffect(() => {
    const is = hung.current
    is?.turns(turns)
  }, [turns])
  // What is said of it anew has its place before it is seen.
  useLayoutEffect(() => {
    const is = hung.current
    is?.again()
  }, [main, opened])
  return { name, acts }
}
