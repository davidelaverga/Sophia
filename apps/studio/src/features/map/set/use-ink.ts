// Writes the board of the room for as long as it is shown (ink.ts, inking.ts), and takes it from what it said to what it says
// next: a line that stays goes to its new place, and what is pressed or pointed at is so at once.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useQuiet } from '../../../app/panel/takes.ts'
import { useNight } from '../../../app/night.ts'
import { roomNow, useWorld } from '../world/world.ts'
import { between, moves, pageOf, type Page, type Size, type Written } from './ink.ts'
import { drawn, measureBy, type Inks, type Looks } from './inking.ts'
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
    mark: of('--vn-color-board-hers', '#5b46c8'),
    wash: of('--vn-color-board-wash', 'rgb(29 27 36 / 0.07)'),
    about: of('--vn-color-board-about', 'rgb(109 91 208 / 0.13)'),
    choice: of('--vn-color-board-choice', 'rgb(29 27 36 / 0.09)'),
    hers: of('--vn-color-board-hers', '#5b46c8'),
    good: of('--vn-color-board-good', '#23734d'),
    paper: of('--vn-color-board-paper', '#ffffff'),
    edge: of('--vn-color-board-edge', 'rgb(29 27 36 / 0.16)'),
    track: of('--vn-color-board-track', 'rgb(29 27 36 / 0.12)'),
    family: is.fontFamily,
  }
}

/** So much finer than the page: it is read from nearer too, and never quite straight on. On its way it is seen, and not read. */
const FINE = { by: 2.4, most: 2600, moving: 0.8 }
const TAKES = 460
const settling = (t: number) => 1 - (1 - t) ** 3.2
/** A page is taken up, and laid down. */
const TURNS = 760
const turning = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2)
const turns = (was: Page, to: Page) => was.book !== undefined && to.book !== undefined && was.book.at !== to.book.at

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

/** How large the board is for someone at their seat; nothing where it isn't written on: a phone's only is where it `has` something of its own. */
export function useBoardSize(on: boolean, has: boolean): Size {
  const place = useSetPlace()
  const board = on && place && (place.which === 'wide' || has) ? place : null
  const { w, h } = board ? boardOn(board) : { w: 0, h: 0 }
  return useMemo(() => ({ w: Math.round(w), h: Math.round(h) }), [w, h])
}

/** On its way from one page to the next. */
interface Goes {
  was: Page
  to: Page
  began: number
  takes: number
}
/** Null where nothing of it goes anywhere. What is said anew while it goes, as how long something has taken, doesn't begin it again. */
function wayTo(on: Goes | null, was: Page | null, next: Page): Goes | null {
  if (on && !moves(on.to, next)) return { ...on, to: next }
  if (!was || calm() || !moves(was, next)) return null
  return { was, to: next, began: performance.now(), takes: turns(was, next) ? TURNS : (next.takes ?? TAKES) }
}

/** Has it written all the way, until told to stop. */
function along({ was, to, began, takes }: Goes, write: (is: Page, there: boolean) => void): () => void {
  let frame = 0
  const eased = turns(was, to) ? turning : settling
  const step = () => {
    const t = Math.min(1, (performance.now() - began) / takes)
    write(t === 1 ? to : between(was, to, eased(t)), t === 1)
    if (t < 1) frame = requestAnimationFrame(step)
  }
  step()
  return () => cancelAnimationFrame(frame)
}

/** With a panel over the page the board says nothing: one thing is read at a time (app/panel/takes.ts). */
const BLANK: Page = { words: [], marks: [], rows: [] }
const NONE: Looks = new Map()
/** The pictures that are named in what it tells, as each is read; one that can't be is left out. */
function useLooks(tells: string): Looks {
  const [looks, setLooks] = useState<Looks>(NONE)
  const all = [...tells.matchAll(/"picture":"([^"]+)"/gu)].map(([, of = '']) => of).join('\n')
  useEffect(() => {
    let live = true
    for (const of of all.split('\n').filter(Boolean)) {
      const image = new Image()
      image.src = of
      image
        .decode()
        .then(() => live && setLooks((was) => (was.has(of) ? was : new Map([...was, [of, image]]))))
        .catch(() => undefined)
    }
    return () => {
      live = false
    }
  }, [all])
  return looks
}

/** The page of the board, and it written there for as long as this is shown; `inked`: the same on a phone too, where nothing is pressed on it. */
export function useInk(
  stage: Stage,
  written: Written,
  { on, has, tells = '' }: { on: boolean; has: boolean; tells?: string },
): { page: Page | null; inked: Page | null; size: Size } {
  const world = useWorld()
  const place = useSetPlace()
  const size = useBoardSize(on, has)
  const fonts = useFonts()
  const [page, setPage] = useState<Page | null>(null)
  // What something she makes says of itself is in `tells`: the page of it is worked out when it is written.
  const said = `${JSON.stringify(written)}${tells}`
  const looks = useLooks(written.made ? tells : '')
  const quiet = useQuiet()
  // In the inks the page has now: they are others once it is dark.
  const night = useNight()
  const latest = useRef(written)
  const last = useRef<{ page: Page; size: Size } | null>(null)
  const goes = useRef<Goes | null>(null)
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
    const whole = pageOf(latest.current, size, measureBy(measuring, inks))
    const next = quiet ? BLANK : whole
    const fine = Math.min(FINE.by * Math.max(1, devicePixelRatio), FINE.most / size.w)
    const write = (is: Page, by: number) => {
      last.current = { page: is, size }
      roomNow()?.scene.writes(drawn(is, size, by, inks, looks), bar)
    }
    setPage(whole)
    const way = wayTo(goes.current, last.current?.size === size ? last.current.page : null, next)
    goes.current = way
    if (!way) {
      write(next, fine)
      return undefined
    }
    return along(way, (is, there) => {
      if (there) goes.current = null
      write(is, there ? fine : fine * FINE.moving)
    })
  }, [stage, said, size, shows, looks, quiet, night])
  useLayoutEffect(() => {
    const el = stage.current
    el?.toggleAttribute('data-inked', shows && reads)
    return () => {
      last.current = null
      el?.removeAttribute('data-inked')
      roomNow()?.scene.writes(null)
    }
  }, [stage, shows, reads])
  const inked = shows ? page : null
  return { page: reads ? inked : null, inked, size }
}
