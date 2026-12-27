// Someone where the room shows them without a picture of theirs (docs/plans/table-figures.md): the figure they made, drawn by
// whoever has the box they are in (sitting.ts); or, without one, what the room shows of anyone (`children`).
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { AT_REST } from './alive.ts'
import { figureOf, useFigures } from './kept.ts'
import { TOP_COLOURS } from './look.ts'
import { sized } from './sitting.ts'
import { figureStudio } from './studio.ts'

/** They have a figure, and it can be drawn here. */
export const hasFigure = (id: string): boolean => figureOf(id) !== null && figureStudio() !== null

export function Face({ id, children }: { id: string; children: ReactNode }) {
  useFigures()
  const look = figureOf(id)
  if (!look || !hasFigure(id)) return children
  const wears: CSSProperties = { ['--wears' as string]: TOP_COLOURS[look.colour] }
  return <canvas className="face" data-figure={id} style={wears} aria-hidden />
}

/** The same in a small window of its own, where nothing is drawn but once: it sits still. */
export function StillFace({ id, children }: { id: string; children: ReactNode }) {
  const made = useFigures()
  const place = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const [canvas, look] = [place.current, figureOf(id)]
    if (!canvas || !look) return undefined
    const draw = () => {
      if (canvas.offsetWidth === 0) return
      sized(canvas)
      figureStudio()?.draw(canvas, look, AT_REST)
    }
    draw()
    // Out of sight it has no size: it is drawn as it comes to be seen, and again where it is seen larger.
    const sizes = new ResizeObserver(draw)
    sizes.observe(canvas)
    return () => sizes.disconnect()
  }, [id, made])
  if (!hasFigure(id)) return children
  return <canvas ref={place} className="face" aria-hidden />
}
