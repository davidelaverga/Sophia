// A figure that is alive by itself (docs/plans/table-figures.md): while its person makes it, and on their Home (own.ts).
import { useEffect, useRef } from 'react'
import type { Look } from './look.ts'
import { Own } from './own.ts'
import { sized } from './sitting.ts'
import { figureStudio } from './studio.ts'

const PACE = 32
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** By any of these its person is there. */
const HANDS = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const

interface Props {
  look: Look
  className: string
  name: string
  /** On its person's Home, where it is with what happens. */
  home?: boolean
}

/** Someone's figure, large. */
export function Living({ look, className, name, home = false }: Props) {
  const place = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const [canvas, studio] = [place.current, figureStudio()]
    if (!canvas || !studio) return undefined
    sized(canvas)
    const own = new Own(canvas, studio, look, home)
    if (calm() || studio.slow()) return undefined
    let [last, frame] = [performance.now(), 0]
    const step = (now: number) => {
      frame = requestAnimationFrame(step)
      if (now - last < PACE) return
      own.step(now, Math.min(200, now - last))
      last = now
    }
    const meets = (e: Event) => own.meets(e)
    for (const hand of HANDS) window.addEventListener(hand, meets, { passive: true })
    frame = requestAnimationFrame(step)
    return () => {
      for (const hand of HANDS) window.removeEventListener(hand, meets)
      cancelAnimationFrame(frame)
    }
  }, [look, home])
  return <canvas ref={place} className={className} role="img" aria-label={name} />
}
