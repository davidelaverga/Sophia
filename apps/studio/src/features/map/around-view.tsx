// Around a report (docs/plans/project-map.md): the pages Sophia opens for it, each arriving at its own place with a thread
// to the sheet, and her light going from one to the next as she reads. When the report is out the cited ones go into it
// and the rest drift off. Around a finished report, what it cites. Words and places are from the records (around.ts).
import type { CSSProperties } from 'react'
import type { Around, LightAt } from './around.ts'
import { placeAt } from './land-view.tsx'
import type { Point, Spot } from './map-layout.ts'

const offset = ({ x, y }: Point): CSSProperties => ({
  ['--dx' as string]: x,
  ['--dy' as string]: y,
  ['--far' as string]: Math.hypot(x, y).toFixed(1),
  ['--turn' as string]: `${Math.atan2(y, x).toFixed(4)}rad`,
})

function Page({ page, order }: { page: Around; order: number }) {
  const words = (
    <>
      <span className="around-title" key={page.state}>
        {page.title}
      </span>
      {page.note && <span className="around-note">{page.note}</span>}
    </>
  )
  return (
    <li
      className="around-page"
      style={{ ...offset(page), ['--n' as string]: order }}
      data-state={page.state}
      data-cited={page.cited ?? undefined}
    >
      <span className="around-thread" aria-hidden />
      {page.href ? (
        <a className="around-face" href={page.href} target="_blank" rel="noopener noreferrer">
          {words}
        </a>
      ) : (
        <span className="around-face">{words}</span>
      )}
    </li>
  )
}

/** The pages around one sheet. `gathering`: the report is out, so the cited ones go in and the others leave. */
export function AroundSheet({
  spot,
  pages,
  gathering,
  label,
}: {
  spot: Spot
  pages: readonly Around[]
  gathering: boolean
  label: string
}) {
  return (
    <ul className="around" style={placeAt(spot)} data-gathering={gathering || undefined} data-own aria-label={label}>
      {pages.map((page, i) => (
        <Page key={page.id} page={page} order={i} />
      ))}
    </ul>
  )
}

/** A thread across the map, from the sheet to one of the project's own records. */
export function Thread({ from, to }: { from: Point; to: Point }) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const at = {
    ...placeAt(from),
    ['--far' as string]: Math.hypot(dx, dy).toFixed(1),
    ['--turn' as string]: `${Math.atan2(dy, dx).toFixed(4)}rad`,
  }
  return <span className="map-thread" style={at} aria-hidden />
}

/** Sophia's light, over what she is reading, or over the sheet while she thinks. */
export function Light({
  sheet,
  at,
  pages,
  spots,
}: {
  sheet: Spot
  at: LightAt
  pages: readonly Around[]
  spots: ReadonlyMap<string, Spot>
}) {
  const page = at.on === 'page' ? pages.find((p) => p.id === at.id) : undefined
  const piece = at.on === 'piece' ? spots.get(at.key) : undefined
  const place = { ...placeAt(piece ?? sheet), ...offset(page ?? { x: 0, y: 0 }) }
  return (
    <span className="map-light" style={place} data-reading={at.on !== 'sheet' || undefined} aria-hidden>
      <i />
    </span>
  )
}
