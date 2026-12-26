// Around a report (docs/plans/project-map.md): the pages Sophia opens for it, each arriving at its own place with a thread
// from the sheet's edge to its own; her light goes from one to the next as she reads (scene/). When the report is out the
// cited ones go into it and the rest drift off. Around a finished report, what it cites: each says what it is and where it
// is from, and a record of the project is gone to where it stands. Words and places are from the records (around.ts).
import type { ReactNode } from 'react'
import type { Around } from './around.ts'
import { beside, threadTo, type Edge } from './words.ts'
import type { Spot } from './map-layout.ts'

/** The one source that is pointed at, here or in the list of them; and how either says so. */
export interface Lit {
  id: string | null
  set: (id: string | null) => void
}

interface AroundProps {
  spot: Spot
  z: number
  pages: readonly Around[]
  gathering: boolean
  label: string
  lit: Lit
  onOpen: (key: string) => void
}

const isLit = (lit: Lit, id: string) => (lit.id === null ? undefined : lit.id === id)

function Face({ page, onOpen, children }: { page: Around; onOpen: (key: string) => void; children: ReactNode }) {
  const { record, href } = page
  if (record)
    return (
      <button type="button" className="around-face" onClick={() => onOpen(record)}>
        {children}
      </button>
    )
  return href ? (
    <a className="around-face" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <span className="around-face">{children}</span>
  )
}

function Label({ page, order, on }: { page: Around; order: number; on: AroundProps }) {
  const { spot, z, lit } = on
  const point = (id: string | null) => () => lit.set(id)
  return (
    <li
      className="around-page"
      {...beside(spot, z, page)}
      style={{
        ['--dx' as string]: page.x,
        ['--dy' as string]: page.y,
        ['--w' as string]: `${String(page.w)}px`,
        ['--n' as string]: order,
      }}
      data-state={page.state}
      data-cited={page.cited ?? undefined}
      data-lit={isLit(lit, page.id)}
      onPointerEnter={point(page.id)}
      onPointerLeave={point(null)}
      onFocus={point(page.id)}
      onBlur={point(null)}
    >
      <Face page={page} onOpen={on.onOpen}>
        <span className="around-title" key={page.state}>
          {page.title}
        </span>
        {page.note && (
          <span className="around-note">
            {page.record && <span className="piece-mark" data-kind="report" />}
            {page.note}
          </span>
        )}
      </Face>
    </li>
  )
}

/** How far apart the threads leave the sheet's edge, in the map's own units. */
const APART = 24

/** Where a thread leaves its sheet: on the edge that is at that side, by its row. */
const edgeOf = (spot: Spot, z: number, page: Around): Edge => {
  const side = page.x < 0 ? -1 : 1
  return { x: spot.x + (side * spot.w) / 2, y: spot.y + page.row * APART, z, side }
}

/** A thread for each: joined to the sheet and to what it goes to, and what she reads travels along it. */
function Threads({ spot, z, pages, gathering, lit }: AroundProps) {
  return (
    <svg className="around-threads" data-gathering={gathering || undefined} aria-hidden>
      <defs>
        <marker id="thread-sheet" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="6" refY="6">
          <circle cx="6" cy="6" r="3.6" />
        </marker>
        <marker id="thread-page" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="6" refY="6">
          <circle cx="6" cy="6" r="3" />
        </marker>
      </defs>
      {pages.map((page) => {
        const way = threadTo(edgeOf(spot, z, page), spot, page)
        const flows = page.state === 'under_way' || (gathering && page.cited)
        return (
          <g key={page.id} data-state={page.state} data-cited={page.cited ?? undefined} data-lit={isLit(lit, page.id)}>
            <path {...way} pathLength={1} markerStart="url(#thread-sheet)" markerEnd="url(#thread-page)" />
            {flows && <path {...way} className="around-bead" pathLength={100} />}
          </g>
        )
      })}
    </svg>
  )
}

/** What is around one sheet, over its top at `z`. `gathering`: the report is out, so the cited go in and the others leave. */
export function AroundSheet(props: AroundProps) {
  return (
    <>
      <Threads {...props} />
      <ul className="around" data-gathering={props.gathering || undefined} data-own aria-label={props.label}>
        {props.pages.map((page, i) => (
          <Label key={page.id} page={page} order={i} on={props} />
        ))}
      </ul>
    </>
  )
}
