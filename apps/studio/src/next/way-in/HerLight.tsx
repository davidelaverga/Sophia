// Her one light on the way in, drawn: the same as on Home (features/light), larger, wherever her.ts has her. It begins as the seed
// the page showed before anything of this was here, or from where she was as Home went.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { At } from '../../app/passage.ts'
import { leaveFirstGround } from '../../app/way.ts'
import type { LightMode } from '../../features/light/engine.ts'
import { SophiaLight } from '../../features/light/SophiaLight.tsx'
import { alive, her, inStep, OWN, seed, sheIs } from './her.ts'

export interface Mood {
  mode: LightMode
  /** Where on the page she attends to: where one writes. */
  attention: { x: number; y: number } | null
}

interface Props {
  from: () => At | null
  mood: Mood
  /** Beside the piece. */
  slot: () => At
  page: RefObject<HTMLElement | null>
}

/** Towards where one writes, a little: she is told of it as from her own middle. */
const LEANS = 9

export function HerLight({ from, mood, slot, page }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const leans = useRef<Mood['attention']>(null)
  const begins = useRef<At | null>(null)
  useLayoutEffect(() => {
    if (!el.current) return undefined
    begins.current ??= from() ?? seed()
    const one = alive(el.current, begins.current)
    const off = sheIs(one)
    inStep(el.current)
    // The page's own seed is her from now on.
    leaveFirstGround()
    one.go(() => {
      const at = slot()
      const to = leans.current
      if (!to) return at
      const [x, y] = [to.x - at.x, to.y - at.y]
      const far = Math.max(1, Math.hypot(x, y))
      return { ...at, x: at.x + (x / far) * LEANS, y: at.y + (y / far) * LEANS }
    })
    return off
  }, [from, slot])
  useEffect(() => {
    const look = () => her()?.look()
    const moved = new ResizeObserver(look)
    if (page.current) moved.observe(page.current)
    window.addEventListener('resize', look)
    window.addEventListener('scroll', look, { passive: true, capture: true })
    return () => {
      moved.disconnect()
      window.removeEventListener('resize', look)
      window.removeEventListener('scroll', look, { capture: true })
    }
  }, [page])
  const { mode, attention } = mood
  const [x, y] = [attention?.x, attention?.y]
  useLayoutEffect(() => {
    leans.current = x === undefined || y === undefined ? null : { x, y }
    her()?.look()
  }, [x, y])
  const at = attention && el.current ? el.current.getBoundingClientRect() : null
  return (
    <div data-next className="wi-her" ref={el} aria-hidden>
      <div className="vn-light">
        <SophiaLight
          mode={mode}
          target={null}
          attention={
            attention && at
              ? { x: OWN / 2 + attention.x - at.x - at.width / 2, y: OWN / 2 + attention.y - at.y - at.height / 2 }
              : null
          }
          working={false}
          onPaper
        />
      </div>
    </div>
  )
}
