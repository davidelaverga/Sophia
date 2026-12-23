// A figure that is alive by itself (docs/plans/table-figures.md): while its person makes it, and on their Home.
import { useEffect, useRef } from 'react'
import { AT_REST, born, live, samePose } from './alive.ts'
import type { Look } from './look.ts'
import { sized } from './sitting.ts'
import { figureStudio } from './studio.ts'

/** How far it turns after the pointer, and how far away that is felt, in its own sizes. */
const FOLLOWS = { yaw: 0.55, pitch: 0.24 }
const PACE = 32

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const within = (n: number) => Math.min(1, Math.max(-1, n))

/** Someone's figure, large: it looks at the pointer and blinks. */
export function Living({ look, className, name }: { look: Look; className: string; name: string }) {
  const place = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const [canvas, studio] = [place.current, figureStudio()]
    if (!canvas || !studio) return undefined
    sized(canvas)
    const to = { yaw: 0, pitch: 0, loud: null, hand: false }
    let [is, last, frame] = [born(performance.now(), Math.random), performance.now(), 0]
    studio.draw(canvas, look, AT_REST)
    if (calm() || studio.slow()) return undefined
    const follow = (e: PointerEvent) => {
      const { left, top, width } = canvas.getBoundingClientRect()
      to.yaw = within((e.clientX - left - width / 2) / width) * FOLLOWS.yaw
      to.pitch = within((e.clientY - top - width * 0.45) / width) * FOLLOWS.pitch
    }
    const step = (now: number) => {
      frame = requestAnimationFrame(step)
      if (now - last < PACE) return
      const was = is
      is = live(was, to, now, now - last, Math.random)
      last = now
      if (!samePose(was.pose, is.pose)) studio.draw(canvas, look, is.pose)
    }
    window.addEventListener('pointermove', follow)
    frame = requestAnimationFrame(step)
    return () => {
      window.removeEventListener('pointermove', follow)
      cancelAnimationFrame(frame)
    }
  }, [look])
  return <canvas ref={place} className={className} role="img" aria-label={name} />
}
