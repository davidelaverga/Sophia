// Writes the board of the room for as long as it is shown (ink.ts, inking.ts), and takes it from what it said to what it says
// next: a line that stays goes to its new place, and what is pressed or pointed at is so at once.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { roomNow, useWorld } from '../world/world.ts'
import { between, moves, pageOf, type Page, type Size, type Written } from './ink.ts'
import { drawn, measureBy, type Inks } from './inking.ts'
import { useSetPlace } from './now.ts'
import { boardOn } from './place.ts'

export type Stage = RefObject<HTMLElement | null>

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The page's own inks, as they are now. */
function inksOf(stage: HTMLElement): Inks {
  const is = getComputedStyle(stage)
  const of = (name: string, or: string) => is.getPropertyValue(name).trim() || or
  return {
    ink: of('--text', '#1d1b24'),
    soft: of('--text-2', '#56525f'),
    you: of('--vn-color-board-yours', '#a9561c'),
    on: of('--vn-color-board-on', '#ffffff'),
    mark: of('--accent', '#5b46c8'),
    wash: of('--vn-color-board-wash', 'rgb(29 27 36 / 0.07)'),
    about: of('--vn-color-board-about', 'rgb(109 91 208 / 0.13)'),
    choice: of('--vn-color-board-choice', 'rgb(29 27 36 / 0.09)'),
    family: is.fontFamily,
  }
}

/** So much finer than the page: it is read from nearer too, and never quite straight on. On its way it is seen, and not read. */
const FINE = { by: 2.4, most: 2600, moving: 0.8 }
const TAKES = 460
const settling = (t: number) => 1 - (1 - t) ** 3.2

function useFonts(): boolean {
  const [fonts, setFonts] = useState(false)
  useEffect(() => {
    let live = true
    void document.fonts.ready.then(() => live && setFonts(true))
    return () => {
      live = false
    }
  }, [])
  return fonts
}

/** The page of the board, and it written there for as long as this is shown; `talks`: in the call it is on a phone's too. */
export function useInk(stage: Stage, written: Written, on: boolean, talks: boolean): { page: Page | null; size: Size } {
  const world = useWorld()
  const place = useSetPlace()
  const board = on && place && (place.which === 'wide' || talks) ? place : null
  const { w, h } = board ? boardOn(board) : { w: 0, h: 0 }
  const size = useMemo(() => ({ w: Math.round(w), h: Math.round(h) }), [w, h])
  const fonts = useFonts()
  const [page, setPage] = useState<Page | null>(null)
  const said = JSON.stringify(written)
  const latest = useRef(written)
  const last = useRef<{ page: Page; size: Size } | null>(null)
  useLayoutEffect(() => {
    latest.current = written
  })
  const shows = size.w > 0 && fonts && world !== null && world !== 'none'
  // On a phone it only says what matters most: what is pressed is the page's.
  const reads = place?.which === 'wide'
  useLayoutEffect(() => {
    const el = stage.current
    const measuring = document.createElement('canvas').getContext('2d')
    if (!el || !shows || !measuring) return undefined
    const inks = inksOf(el)
    const bar = el.getBoundingClientRect().top
    const next = pageOf(latest.current, size, measureBy(measuring, inks))
    const fine = Math.min(FINE.by * Math.max(1, devicePixelRatio), FINE.most / size.w)
    const write = (is: Page, by: number) => {
      last.current = { page: is, size }
      roomNow()?.scene.writes(drawn(is, size, by, inks), bar)
    }
    setPage(next)
    const was = last.current?.size === size ? last.current.page : null
    if (!was || calm() || !moves(was, next)) {
      write(next, fine)
      return undefined
    }
    const began = performance.now()
    let frame = 0
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / TAKES)
      if (t === 1) {
        write(next, fine)
        return
      }
      write(between(was, next, settling(t)), fine * FINE.moving)
      frame = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(frame)
  }, [stage, said, size, shows])
  useLayoutEffect(() => {
    const el = stage.current
    el?.toggleAttribute('data-inked', shows && reads)
    return () => {
      last.current = null
      el?.removeAttribute('data-inked')
      roomNow()?.scene.writes(null)
    }
  }, [stage, shows, reads])
  return { page: shows && reads ? page : null, size }
}
