// What Sophia makes as one talks with her on Home: the thing itself, being made there, as a piece of the board (features/home/HomeBoard.tsx). Once it is there it
// is used there: it is ticked, turned and written on as in the person's own space, and it is the same one that is found there.
import { lapse } from '../../../app/spring.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { doesIt, looksTo, middleOf } from '../../../features/figure/attending.ts'
import { calm } from '../../../features/home/moves.ts'
import { thingOf } from '../../self/acts.ts'
import { copyOf } from '../../self/dissolves.ts'
import type { Self } from '../../self/store.ts'

/** So much of the window is over it, and under it is what is said (talk.css); and smaller than this it isn't read. */
const [OVER, UNDER, LEAST] = [150, 326, 0.62]
/** A page more than a list takes more of the board; and what isn't there yet no more than a list. */
const [WIDE, SHEET] = [520, 440]

/** What she makes as one talks: the thing itself, as large as there is room for. `busy`: she is at it, and it is only looked at. */
export function Made({ id, busy }: { id: string; busy: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  /** What was in it last, as it looked. */
  const was = useRef<{ id: string; el: HTMLElement | null } | null>(null)
  useLayoutEffect(() => {
    const [el, thing] = [box.current, thingOf(id)]
    if (!el || !thing) return undefined
    for (const name of ['data-mini', 'style']) thing.el.removeAttribute(name)
    thing.el.toggleAttribute('data-open', true)
    const wide = thing.own ? Math.min(SHEET, thing.wide) : thing.wide
    thing.el.style.width = `${String(wide)}px`
    el.toggleAttribute('data-wide', wide > WIDE)
    el.append(thing.el)
    const fits = () => {
      const [w, h] = [el.parentElement?.clientWidth ?? el.clientWidth, thing.el.offsetHeight]
      if (w === 0 || h === 0) return
      const s = Math.min(1.1, w / wide, Math.max(LEAST, (window.innerHeight - OVER - UNDER) / h))
      thing.el.style.scale = String(s)
      Object.assign(el.style, { width: `${String(wide * s)}px`, height: `${String(h * s)}px` })
    }
    // At once: until it has its size, what is under it would come up for a moment, and go down again.
    fits()
    if (was.current?.el && was.current.id !== id) givesWay(was.current.el, el)
    const sizes = new ResizeObserver(fits)
    sizes.observe(el.parentElement ?? el)
    sizes.observe(thing.el)
    let [frame, last] = [0, performance.now()]
    const step = (at: number) => {
      thing.draw?.(lapse(at, last) / 1000)
      last = at
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      was.current = { id, el: copyOf(thing.el, thing.el.offsetWidth, thing.el.offsetHeight) }
      if (thing.el.parentElement === el) thing.el.remove()
      thing.el.removeAttribute('style')
    }
  }, [id])
  // By hand from when she has put it down.
  useLayoutEffect(() => {
    thingOf(id)?.open(!busy)
  }, [id, busy])
  return <div ref={box} className="ht-made" inert={busy} />
}
const GIVES_WAY = 320
/** What was there before stays over it for a moment, and is it no more. */
function givesWay(was: HTMLElement, box: HTMLElement): void {
  if (calm()) return
  was.classList.add('ht-was')
  box.append(was)
  void was
    .animate([{ opacity: 1 }, { opacity: 0 }], { duration: GIVES_WAY, easing: 'ease-out', fill: 'forwards' })
    .finished.then(() => was.remove())
}
const there = () => middleOf(document.querySelector<HTMLElement>('.ht-made'))
/** While she is at it, and for a moment once it is there. */
const [WATCHES, SEES] = [60_000, 4200]
/** Between one part of it and the next she is at nothing for a moment: only after this it is there. */
const THERE = 700
/**
 * One's own figure is there for it as they are (features/figure/attending.ts): it watches it being made, claps once it is there, nods at what was
 * changed in it, and looks at what is ticked on it by hand.
 */
export function useWatches(made: string | null, busy: boolean): void {
  const was = useRef(false)
  useEffect(() => {
    if (made === null) return undefined
    looksTo(there, busy ? WATCHES : SEES)
    was.current ||= busy
    const done = setTimeout(() => {
      if (busy || !was.current) return
      was.current = false
      doesIt((thingOf(made)?.versions.length ?? 1) > 1 ? 'nod' : 'clap')
    }, THERE)
    return () => {
      clearTimeout(done)
      looksTo(() => null, 0)
    }
  }, [made, busy])
  useEffect(() => {
    if (made === null) return undefined
    const press = ({ target }: Event) => {
      const by = target instanceof Element ? target.closest<HTMLElement>('.ht-made :is(button, input, li)') : null
      if (!by) return
      // Where it is now: a line that is ticked is laid anew.
      const at = middleOf(by)
      looksTo(() => at, 1600)
      if (by.getAttribute('aria-checked') === 'false') doesIt('nod', 160)
    }
    document.addEventListener('click', press, true)
    return () => document.removeEventListener('click', press, true)
  }, [made])
}
/** The one she is at, from when she began it here; and whatever that becomes, for the sheet it is begun on gives way to the thing itself. */
export function useMade({ her, open, things }: Pick<Self, 'her' | 'open' | 'things'>, on: boolean): string | null {
  const [made, setMade] = useState<string | null>(null)
  // What was open before the talk came here is none of it, unless she is at it.
  const [before, setBefore] = useState(open)
  if (!on && before !== open) setBefore(open)
  const isHere = made !== null || open !== before || her?.is === 'write'
  // Nothing came of it, and it is gone: then there is nothing to see.
  const isGone = open === null && !things.some(({ id }) => id === made)
  const is = !on || isGone ? null : isHere && open !== null ? open : made
  if (is !== made) setMade(is)
  return made
}
