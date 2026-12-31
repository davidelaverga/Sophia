// Home makes way for a panel (docs/plans/panels-grow.md): it steps back beside it, whole, and what is written on it is quiet meanwhile, so there is
// one thing to read. Each piece goes on a spring of its own, the nearest to where one pressed first, and comes back the same way. Outside React.
import { lapse } from '../../app/spring.ts'
import { onTaken, taken, type Taken } from '../../app/panel/takes.ts'
import { Spring } from '../../app/spring.ts'

/** So much air round what is left of the page, and no smaller than this: with less room than that, the panel is over some of it. */
const [AIR, LEAST] = [26, 0.62]
/** With a panel at its foot there is what is over it. */
const LOW = 0.45
/** Under what stands in the middle of the window it only goes back. */
const BACK = 0.93
const QUIET = 'quiet'

interface Piece {
  el: HTMLElement
  /** Its middle, on the page as it is by itself. */
  x: number
  y: number
  dx: Spring
  dy: Spring
  scale: Spring
}
interface Way {
  scale: number
  /** The place that stays where it is. */
  x: number
  y: number
}

/** What is left of the window once the panel has its part: the side with more of it. */
function wayFor({ to, middle }: Taken, page: DOMRect): Way {
  const [w, h] = [window.innerWidth, window.innerHeight]
  if (middle) return { scale: BACK, x: w / 2, y: h * 0.42 }
  if (to.w > w * 0.8) {
    const scale = Math.max(LOW, Math.min(1, (to.y - AIR) / Math.max(1, Math.min(page.bottom, h) - page.top)))
    return { scale: Math.max(0.8, scale), x: w / 2, y: Math.max(0, page.top) }
  }
  const [left, right] = [to.x, w - to.x - to.w]
  const free = Math.max(left, right) - AIR * 1.6
  const scale = Math.max(LEAST, Math.min(1, free / page.width))
  // It keeps to the window's own edge, and a little over its middle: what is far is higher.
  return { scale, x: left >= right ? page.left * 0.6 : w - (w - page.right) * 0.6, y: h * 0.42 }
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const HERS = '.hb-her'
const SELECTOR = `[data-moves], ${HERS}`

/** Follows it for as long as the board is there. */
export function makesWay(board: HTMLElement): () => void {
  let pieces: Piece[] = []
  let frame = 0
  let last = 0
  const put = ({ el, dx, dy, scale }: Piece) => {
    const [by, as] = [`${dx.x.toFixed(2)}px, ${dy.x.toFixed(2)}px`, scale.x.toFixed(4)]
    // Where her light is, is said by its own `translate`.
    if (el.matches(HERS)) el.style.transform = `translate(${by}) scale(${as})`
    else {
      el.style.translate = by.replace(',', '')
      el.style.scale = as
    }
  }
  const done = () => {
    for (const { el } of pieces)
      for (const name of el.matches(HERS) ? ['transform'] : ['translate', 'scale', 'transition'])
        el.style.removeProperty(name)
    pieces = []
  }
  const step = (now: number) => {
    const s = lapse(now, last) / 1000
    last = now
    let still = true
    for (const one of pieces) {
      for (const by of [one.dx, one.dy, one.scale]) {
        by.step(s)
        const near = by === one.scale ? 0.0004 : 0.05
        if (Math.abs(by.t - by.x) > near || Math.abs(by.v) > near * 12) still = false
      }
      put(one)
    }
    frame = still ? 0 : requestAnimationFrame(step)
    if (still && !taken()) done()
  }
  const goes = (to: Taken | null) => {
    if (to && pieces.length === 0) pieces = piecesOn(board, to)
    const way = to && wayFor(to, board.getBoundingClientRect())
    for (const { x, y, dx, dy, scale } of pieces) {
      dx.to(way ? (way.x - x) * (1 - way.scale) : 0)
      dy.to(way ? (way.y - y) * (1 - way.scale) : 0)
      scale.to(way?.scale ?? 1)
      if (calm()) for (const by of [dx, dy, scale]) by.at(by.t)
    }
    board.toggleAttribute(`data-${QUIET}`, to !== null)
    if (frame) return
    last = performance.now()
    frame = requestAnimationFrame(step)
  }
  const stop = onTaken(goes)
  const now = taken()
  if (now) goes(now)
  return () => {
    stop()
    cancelAnimationFrame(frame)
    done()
    board.removeAttribute(`data-${QUIET}`)
  }
}

/** Each on its own spring: what is next to where one pressed goes first, and what is far after it. */
function piecesOn(board: HTMLElement, { from, to }: Taken): Piece[] {
  const [px, py] = from ? [from.x + from.w / 2, from.y + from.h / 2] : [to.x + to.w / 2, to.y]
  const far = Math.hypot(window.innerWidth, window.innerHeight)
  const all = [...board.querySelectorAll<HTMLElement>(SELECTOR)]
  return all
    .filter((el) => el.offsetWidth > 0 && !all.some((other) => other !== el && other.contains(el)))
    .map((el) => {
      const r = el.getBoundingClientRect()
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
      const away = Math.hypot(x - px, y - py) / far
      const k = 190 - 110 * Math.min(1, away)
      const spring = (is: number) => new Spring(is, k, 2 * Math.sqrt(k) * 0.8)
      if (!el.matches(HERS)) el.style.transition = 'none'
      return { el, x, y, dx: spring(0), dy: spring(0), scale: spring(1) }
    })
}
