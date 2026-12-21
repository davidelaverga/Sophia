// The islands' ground, as layers of paper on the water (docs/plans/project-map.md). The coast is drawn from what stands on
// the island (relief.ts), so when a piece joins, the ground rises under it and the coast moves out to hold it. Seen only:
// everything here is said by the names and pieces over it (land-view.tsx).
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Land } from './map-layout.ts'
import { reliefOf, seedOf, type Height, type Rise } from './relief.ts'

/** How long the ground takes to come up under something new. */
const RISING = 1200
/** The islands come up one after another when the map opens. */
const ONE_BY_ONE = 90

/** What a place not finished yet holds of the ground: enough for a shore, not for a hill. */
const SOFT = 0.42

const HEART_HOLD = { rx: 262, ry: 132 }
const HOLD = { task: { rx: 132, ry: 72 }, sheet: { rx: 106, ry: 106 } }

interface Held extends Omit<Rise, 'up'> {
  key: string
  up: number
}

const holdsOf = (land: Land): Held[] => [
  { key: 'heart', x: land.x, y: land.y, ...HEART_HOLD, up: 0.98 },
  ...land.spots.map((s) => ({
    key: s.piece.key,
    x: s.x,
    y: s.y,
    ...(s.piece.kind === 'task' ? HOLD.task : HOLD.sheet),
    up: s.piece.kind === 'making' ? SOFT : 0.8,
  })),
]

const settle = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const PATHS: readonly { height: Height; className: string }[] = [
  { height: 'far', className: 'relief-line far' },
  { height: 'near', className: 'relief-line near' },
  { height: 'shore', className: 'relief-under' },
  { height: 'shore', className: 'relief-shore' },
  { height: 'land', className: 'relief-under' },
  { height: 'land', className: 'relief-land' },
  { height: 'high', className: 'relief-under' },
  { height: 'high', className: 'relief-high' },
]

/** Draws the island's lines, and redraws them while its ground is on its way to what it holds now. */
function useGround(group: RefObject<SVGGElement | null>, land: Land, order: number) {
  const ups = useRef<ReadonlyMap<string, number>>(new Map())
  const holds = useMemo(() => holdsOf(land), [land])
  // The snapshot is read again and again: only what changed on this island moves its ground.
  const shape = holds.map((h) => `${h.key}@${String(h.x)},${String(h.y)}:${String(h.up)}`).join('|')
  const latest = useRef({ holds, box: land.box, seed: seedOf(land.island.id) })
  useEffect(() => {
    latest.current = { holds, box: land.box, seed: seedOf(land.island.id) }
  })
  useEffect(() => {
    const { holds: next, box, seed } = latest.current
    const from = ups.current
    const opening = from.size === 0
    const draw = (t: number) => {
      const now = next.map((h) => ({ ...h, up: (from.get(h.key) ?? 0) + (h.up - (from.get(h.key) ?? 0)) * t }))
      ups.current = new Map(now.map((h) => [h.key, h.up]))
      const lines = reliefOf(now, box, seed)
      for (const path of group.current?.children ?? []) {
        const at = PATHS[Number(path.getAttribute('data-n'))]
        if (at) path.setAttribute('d', lines[at.height])
      }
    }
    if (calm()) return draw(1)
    const began = performance.now() + (opening ? order * ONE_BY_ONE : 0)
    let frame = requestAnimationFrame(function step() {
      const t = settle((performance.now() - began) / RISING)
      draw(t)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [shape, group, order])
}

interface Props {
  land: Land
  order: number
  /** Looked at now; or another one is. */
  on: boolean
  aside: boolean
  onEnter: () => void
}

function Ground({ land, order, on, aside, onEnter }: Props) {
  const group = useRef<SVGGElement>(null)
  useGround(group, land, order)
  return (
    <g ref={group} className="relief" data-on={on || undefined} data-aside={aside || undefined} onClick={onEnter}>
      {PATHS.map((p, i) => (
        <path key={`${p.className}-${p.height}`} data-n={i} className={p.className} />
      ))}
    </g>
  )
}

export function Relief({
  lands,
  at,
  onEnter,
}: {
  lands: readonly Land[]
  at: string | null
  onEnter: (id: string) => void
}) {
  return (
    <svg className="map-relief" aria-hidden>
      <g className="map-world">
        {lands.map((land, i) => (
          <Ground
            key={land.island.id}
            land={land}
            order={i}
            on={at === land.island.id}
            aside={at !== null && at !== land.island.id}
            onEnter={() => onEnter(land.island.id)}
          />
        ))}
      </g>
    </svg>
  )
}
