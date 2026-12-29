// Her one light on the way in (docs/plans/one-moment.md), by hand and outside React: where she is, where she is going, and
// how she answers. It draws while she moves and is still once she is there. The same light stands on Home: as she gets there it
// is that one that is seen, in the same frame and in step with this one, so there is always one of her.
import { lapse } from '../../app/spring.ts'
import type { At } from '../../app/passage.ts'
import { isThere, PULLS, PUSH, sprung, type Moving, type Says } from './springs.ts'

/** As large as she is on Home: her own light is made in this many pixels (way-in.css). */
export const OWN = 46

/** Where the page has her seed before any of this is here (public/entry.css). */
export const seed = (): At => ({ x: window.innerWidth / 2, y: window.innerHeight * 0.4, size: 14 })

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Both turn and breathe by the page's own clock: one can take the other's place at any moment. */
export function inStep(el: Element): void {
  for (const a of el.getAnimations({ subtree: true }))
    if (a instanceof CSSAnimation && a.animationName.startsWith('gc-') && a.playState === 'running') a.startTime = 0
}

export interface Her {
  at: () => At
  /** To wherever `find` says, for as long as it does; `there` once she is, and still. */
  go: (find: () => At | null, there?: () => void) => void
  says: (what: Says) => void
  /** The page moved under her. */
  look: () => void
  /** Another of her is seen from now on. */
  hide: () => void
  stop: () => void
}

export function alive(el: HTMLElement, from: At): Her {
  const is: { x: Moving; y: Moving; size: Moving } = {
    x: { at: from.x, speed: 0 },
    y: { at: from.y, speed: 0 },
    size: { at: from.size, speed: 0 },
  }
  let to = from
  let find: () => At | null = () => from
  let there: (() => void) | undefined
  let [frame, last] = [0, 0]
  const draw = () => {
    el.style.transform = `translate(${(is.x.at - OWN / 2).toFixed(2)}px, ${(is.y.at - OWN / 2).toFixed(2)}px) scale(${Math.max(0, is.size.at / OWN).toFixed(4)})`
  }
  const step = (now: number) => {
    const dt = lapse(now, last, 1000) / 1000
    last = now
    to = find() ?? to
    is.x = calm() ? { at: to.x, speed: 0 } : sprung(is.x, to.x, dt, PULLS.goes)
    is.y = calm() ? { at: to.y, speed: 0 } : sprung(is.y, to.y, dt, PULLS.goes)
    is.size = calm() ? { at: to.size, speed: 0 } : sprung(is.size, to.size, dt, PULLS.size)
    draw()
    if (isThere(is.x, to.x) && isThere(is.y, to.y) && isThere(is.size, to.size)) {
      frame = 0
      const done = there
      there = undefined
      done?.()
    } else frame = requestAnimationFrame(step)
  }
  const wake = () => {
    if (frame !== 0) return
    last = performance.now()
    frame = requestAnimationFrame(step)
  }
  draw()
  return {
    at: () => ({ x: is.x.at, y: is.y.at, size: is.size.at }),
    go: (where, then) => {
      find = where
      there = then
      wake()
    },
    says: (what) => {
      if (calm()) return
      const by = PUSH[what]
      // By her size: a small one goes less far.
      const much = is.size.at / 120
      is.x = { ...is.x, speed: is.x.speed + by.x * much }
      is.y = { ...is.y, speed: is.y.speed + by.y * much }
      is.size = { ...is.size, speed: is.size.speed + by.size * much }
      wake()
    },
    look: wake,
    hide: () => {
      el.style.visibility = 'hidden'
    },
    stop: () => {
      cancelAnimationFrame(frame)
      frame = -1
    },
  }
}

let one: Her | null = null
/** The one there is, told by whoever drew her. */
export function sheIs(her: Her): () => void {
  one = her
  return () => {
    her.stop()
    if (one === her) one = null
  }
}
export const says = (what: Says): void => one?.says(what)
export const her = (): Her | null => one
