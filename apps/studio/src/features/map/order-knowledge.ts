// Knowledge (docs/plans/project-map.md): what is known of the project, by when it was. Each report is its own sheets on the
// room's floor, as many as it has sources, with its name upright before it. Time goes back into the room: the last month is
// the front row and the last report the largest thing in it; every month before stands behind. Pure.
import type { Chart, Land, Spot } from './map-layout.ts'
import type { Island, MakingPiece, ReportPiece } from './map-model.ts'
import {
  BESIDE,
  captioned,
  LEAF,
  LEAF_IN_HAND,
  acrossNamed,
  deepOf,
  done,
  group,
  groupOn,
  lookFrom,
  namedAt,
  type Asked,
  type Named,
} from './order.ts'

type Known = ReportPiece | MakingPiece

/** The last of all: it is what one comes for. */
const LAST = { w: 128, h: 155, name: 244 }
/** Room for two lines of a report's name before its sheets, more the farther it is. */
const SAID = { least: 74, more: 15 }
/** What is farther is smaller, and words are not: so much less of a name goes in its place for every row back. */
const LESS = 11
/** The month's own name, at the left of its row; the most in a row; and between one row and what is behind it. */
const MONTH = { w: 158, most: 6, behind: 18 }
const MOST_MONTHS = 5

const IN_HAND: { leaf: Named; last: Named } = {
  leaf: LEAF_IN_HAND,
  last: { w: 92, h: 112, name: 222, row: 34, col: 0 },
}
const OVER = 58
const STREET = 44

const monthOf = (iso: string, year: number) => {
  const at = new Date(iso)
  const month = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(at)
  return at.getUTCFullYear() === year ? month : `${month} ${String(at.getUTCFullYear())}`
}

/** The reports by the month they are from, the last one first; what is older than there are rows for is together. */
export function monthsOf(all: readonly Island[], year: number) {
  const results = all.flatMap((i) => i.results)
  const making = results.filter((r) => r.kind === 'making')
  const reports = results
    .filter((r) => r.kind === 'report')
    .toSorted((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || b.id.localeCompare(a.id))
  const months = new Map<string, Known[]>()
  if (making.length > 0) months.set('Under way', [...making])
  for (const r of reports) {
    const month = r.createdAt ? monthOf(r.createdAt, year) : 'Earlier'
    const key = months.has(month) || months.size < MOST_MONTHS - 1 ? month : 'Earlier'
    months.set(key, [...(months.get(key) ?? []), r])
  }
  return [...months].map(([title, list]) => group(`month:${title}`, title, [], list))
}

/** A row of reports whose sheets come up to one line, each as far from the next as its name takes. */
function rowOf(
  pieces: readonly Known[],
  { line, nth }: { line: number; nth: number },
  last: Known | undefined,
): Spot[] {
  let x = MONTH.w
  return pieces.map((piece): Spot => {
    const size = piece === last ? LAST : LEAF
    const spot = captioned(piece, { ...size, name: size.name - nth * LESS }, { x, line })
    x += size.name + BESIDE
    return piece === last ? { ...spot, called: true } : spot
  })
}

/** On a desk a month is a row from its name to the right, and what doesn't fit in it stands behind. */
function monthOnDesk(island: Island, { front, nth }: { front: number; nth: number }, last: Known | undefined): Land {
  const said = SAID.least + nth * SAID.more
  const rows = Array.from({ length: Math.ceil(island.results.length / MONTH.most) }, (_, i) =>
    island.results.slice(i * MONTH.most, (i + 1) * MONTH.most),
  )
  let line = front - said
  const spots: Spot[] = []
  for (const some of rows) {
    const row = rowOf(some, { line, nth }, last)
    spots.push(...row)
    line -= Math.max(...row.map((s) => s.h)) + MONTH.behind + said
  }
  const right = Math.max(...spots.map((s) => s.x - s.w / 2 + (s.named ?? 0)))
  const top = Math.min(...spots.map((s) => s.y - s.h / 2))
  const box = { left: 0, top, right, bottom: front }
  return groupOn(island, { box, name: { x: 0, y: front - said + 10 }, spots, beyond: 0 })
}

const put = (some: readonly Known[], size: Named, y: number) =>
  namedAt(
    some.map((piece) => ({ piece })),
    size,
    1,
    { x: 0, y, back: false },
  )

/** On a phone a month is its name and, under it, each report with its own at its side. */
function monthInHand(island: Island, top: number, last: Known | undefined): Land {
  const first = island.results.filter((r) => r === last)
  const rest = island.results.filter((r) => r !== last)
  const { leaf, last: large } = IN_HAND
  const under = top + OVER + (first.length > 0 ? large.h + large.row : 0)
  const spots = [
    ...put(first, large, top + OVER).map((s) => ({ ...s, called: true as const })),
    ...put(rest, leaf, under),
  ]
  // A little in from the edge, where her light and the section's name begin.
  const box = {
    left: -14,
    top,
    right: acrossNamed(1, leaf),
    bottom: rest.length > 0 ? under + deepOf(rest.length, 1, leaf) : under - large.row,
  }
  return groupOn(island, { box, name: { x: 0, y: top + 6 }, spots, beyond: 0 })
}

export function knowledgeOf(all: readonly Island[], { narrow, year }: Asked): Chart {
  const months = monthsOf(all, year)
  const last = months[0]?.results[0]
  const lands: Land[] = []
  let at = 0
  for (const island of months) {
    const land = narrow ? monthInHand(island, at, last) : monthOnDesk(island, { front: at, nth: lands.length }, last)
    lands.push(land)
    at = narrow ? land.box.bottom + STREET : land.box.top - MONTH.behind
  }
  return done({ lands }, { pose: lookFrom(-5, 44, narrow), most: 1.1, least: narrow ? 0.88 : 0.6 })
}
