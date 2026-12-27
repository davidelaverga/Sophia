// What is said on the model where it is seen from low (HomeTable.tsx, SectionStage.tsx): each goal's name on the floor before
// it, and the name of what is under the pointer, over it. Seen only: every section says the same in its own words.
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Chart, Land, Spot } from './map-layout.ts'
import { doneOf } from './map-model.ts'
import type { Stem, Under } from './table.ts'
import { placed } from './words.ts'

/** What the pointer is over, and where its name stands. */
export interface Over extends Under {
  stem: Stem
}

/** What is under the pointer in the table's own room, and the press on it. */
export function useHover(
  room: RefObject<HTMLElement | null>,
  find: (at: { x: number; y: number }) => Over | null,
  open: (u: Under) => void,
) {
  const [under, setUnder] = useState<Over | null>(null)
  const latest = useRef({ find, open })
  useEffect(() => {
    latest.current = { find, open }
  })
  useEffect(() => {
    const el = room.current
    if (!el) return undefined
    const at = (e: MouseEvent) => latest.current.find({ x: e.clientX, y: e.clientY })
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const next = at(e)
      setUnder((was) => (was?.spot === next?.spot && was?.land === next?.land ? was : next))
    }
    const away = () => setUnder(null)
    const press = (e: MouseEvent) => {
      const on = at(e)
      if (on) latest.current.open(on)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', away)
    el.addEventListener('click', press)
    return () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', away)
      el.removeEventListener('click', press)
    }
  }, [room])
  return under
}

/**
 * What is under the pointer, said over it: a piece by its name and its goal's, or a goal by its own and how far it is. A
 * goal whose name is on the floor lights there, and isn't said twice (`data-goal`, home-table.css).
 */
export function Name({ land: { island }, spot, stem }: { land: Land; spot: Spot | null; stem: Stem }) {
  const side = stem.x > window.innerWidth / 2 ? 'left' : 'right'
  return (
    <p
      className="vt-name"
      data-side={side}
      data-goal={!spot || undefined}
      style={{ left: stem.x, top: stem.top, height: stem.height }}
    >
      <strong>{spot ? spot.piece.title : island.title}</strong>
      <span>{spot ? island.title : island.total > 0 ? doneOf(island) : ''}</span>
    </p>
  )
}

/** How far before its goal a name stands on the floor, in the map's units, and how far in from its corner. */
const BEFORE = { x: 10, y: 22 }

interface GoalsProps {
  chart: Chart
  lit: string | null
  /** The model is seen from its right: its fronts come nearer to that side, and there the names stand clear of them. */
  right?: boolean
}

/** Each goal's name on the floor before it, and how far it is: what the model is a model of. */
export function Goals({ chart, lit, right = false }: GoalsProps) {
  return (
    <>
      {chart.lands.map(({ island, box }) => (
        <p
          key={island.id}
          className="vt-goal"
          data-lit={lit === island.id || undefined}
          data-yours={island.tasks.some((t) => t.standing === 'yours') || undefined}
          data-right={right || undefined}
          style={{ ['--wide' as string]: box.right - box.left }}
          {...placed({ x: right ? box.right - BEFORE.x : box.left + BEFORE.x, y: box.bottom + BEFORE.y })}
        >
          <strong>{island.title}</strong>
          {island.total > 0 && (
            <span>
              {island.done} of {island.total}
            </span>
          )}
        </p>
      ))}
    </>
  )
}
