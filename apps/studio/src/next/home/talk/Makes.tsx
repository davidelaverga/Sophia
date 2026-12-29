// What Sophia makes as one talks with her on Home: the thing itself, being made there, as a piece of the board (features/home/HomeBoard.tsx).
import { lapse } from '../../../app/spring.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import { thingOf } from '../../self/acts.ts'
import type { Self } from '../../self/store.ts'

/** What she makes as one talks, being made: the thing itself, as wide as there is room for. */
export function Made({ id }: { id: string }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const [el, thing] = [box.current, thingOf(id)]
    if (!el || !thing) return undefined
    for (const name of ['data-mini', 'style']) thing.el.removeAttribute(name)
    thing.el.toggleAttribute('data-open', true)
    thing.el.style.width = `${String(thing.wide)}px`
    el.append(thing.el)
    const fits = () => {
      const s = el.clientWidth / thing.wide
      thing.el.style.scale = String(s)
      el.style.height = `${String(thing.el.offsetHeight * s)}px`
    }
    const sizes = new ResizeObserver(fits)
    sizes.observe(el)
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
      if (thing.el.parentElement === el) thing.el.remove()
      thing.el.removeAttribute('style')
    }
  }, [id])
  return <div ref={box} className="ht-made" inert />
}
/** The one she is at, from when she began it here. */
export function useMade({ her, open }: Pick<Self, 'her' | 'open'>, on: boolean): string | null {
  const [made, setMade] = useState<string | null>(null)
  if (!on && made !== null) setMade(null)
  if (on && her?.is === 'write' && open !== null && open !== made) setMade(open)
  return made
}
