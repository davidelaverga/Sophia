// The project's model as Home has it, under the cards (docs/plans/project-map.md): which piece a card is about, how the
// table is looked at, what of it is under the pointer, and the way a thread takes from a card to its piece. Pure.
import type { NeedAt } from '../../api/needs.ts'
import { fit, onMap, onStage, planeOf, type Camera, type View } from './camera.ts'
import type { Box, Chart, Land, Point, Spot } from './map-layout.ts'
import { TOP, topOf, type Now } from './scene/solids.ts'

/** A card on Home, by what it names. */
export interface Asking {
  id: string
  ref: { projectId: string | null; at?: NeedAt | undefined }
}

/** The piece a card is about, where it is about one of this project's: its decision's task, or the one that waits. */
export function pieceOf(card: Asking | undefined, projectId: string, { lands }: Chart): Spot | null {
  if (!card || card.ref.projectId !== projectId) return null
  const { decisionId, taskId } = card.ref.at ?? {}
  if (!decisionId && !taskId) return null
  const is = ({ piece }: Spot) =>
    piece.kind === 'task' && (decisionId ? piece.decisionId === decisionId : piece.id === taskId)
  return lands.flatMap((l) => l.spots).find(is) ?? null
}

/** On a phone the table is too small to tell its pieces apart, so it is seen by the goal the card in front is about. */
export const PHONE = 760

/** How far the table is from what stands over it and under it, and from the sides of the window: over it, in the air, a
 * thread says where it goes (HomeTable.tsx). */
const AIR = { over: 44, under: 6, side: 24 }
/** On a phone what it says takes two lines. */
const OVER_PHONE = 64

/** The window as the table is seen in it: only the room between the cards and the dock is clear. */
export function tableView(w: number, h: number, room: { top: number; bottom: number }): View {
  const top = Math.min(room.top + (w <= PHONE ? OVER_PHONE : AIR.over), room.bottom - 60)
  return {
    w,
    h,
    clear: { left: AIR.side, right: AIR.side, top, bottom: h - room.bottom + AIR.under },
    low: true,
  }
}

/** `near`: the card is open over the table, and the goal it is about comes close under it. */
export function tableAim(chart: Chart, view: View, land: Land | null, near = false): Camera {
  if (land && (near || view.w <= PHONE)) return fit([land.box], view, { most: near ? 0.62 : 0.5 })
  return fit(
    chart.lands.map((l) => l.box),
    view,
    { most: 0.42 },
  )
}

/** From where the words in the air stand down to a place on the table: the line that joins them. */
export interface Stem {
  x: number
  top: number
  height: number
}

export function stemOf(c: Camera, view: View, { land, spot }: Under, now: Now): Stem {
  const at = spot
    ? onStage(c, view, spot, topOf(spot.piece, now))
    : onStage(c, view, { x: land.x, y: land.box.top }, TOP)
  const top = view.clear.top - AIR.over + 10
  return { x: at.x, top, height: Math.max(0, at.y - top) }
}

const inside = ({ left, top, right, bottom }: Box, { x, y }: Point) =>
  x >= left && x <= right && y >= top && y <= bottom
const boxOf = ({ x, y, w, h }: Spot): Box => ({ left: x - w / 2, top: y - h / 2, right: x + w / 2, bottom: y + h / 2 })

export interface Under {
  land: Land
  spot: Spot | null
}

/** What a point of the window is over: the piece nearest to the eye, else the base; null off the model. */
export function underPoint(c: Camera, view: View, px: Point, { lands }: Chart, now: Now): Under | null {
  const [ex, ey] = planeOf(c, view).toEye
  const near = ({ x, y }: Point) => x * ex + y * ey
  const found = lands
    .flatMap((land) => land.spots.map((spot) => ({ land, spot })))
    .filter(({ spot }) => inside(boxOf(spot), onMap(c, view, px, topOf(spot.piece, now))))
    .toSorted((a, b) => near(b.spot) - near(a.spot))[0]
  if (found) return found
  const land = lands.find((l) => inside(l.box, onMap(c, view, px, TOP)))
  return land ? { land, spot: null } : null
}

/** How something lies on the screen: one corner, and its top and left edges from there. */
export interface Lying {
  x: number
  y: number
  along: readonly [number, number]
  down: readonly [number, number]
}

/** How the top of a piece lies for this look: a card comes up from it, and goes back to it. */
export function lyingOf(c: Camera, view: View, spot: Spot, now: Now): Lying {
  const { left, top, right, bottom } = boxOf(spot)
  const z = topOf(spot.piece, now)
  const corner = onStage(c, view, { x: left, y: top }, z)
  const along = onStage(c, view, { x: right, y: top }, z)
  const down = onStage(c, view, { x: left, y: bottom }, z)
  return {
    ...corner,
    along: [along.x - corner.x, along.y - corner.y],
    down: [down.x - corner.x, down.y - corner.y],
  }
}

export interface Wire {
  /** The ring it leaves the card by, against its edge. */
  from: Point
  d: string
  /** Where it passes at this height. */
  xAt: (y: number) => number
}

/** How far from a card's corner a thread may leave it, and how far off its edge the ring it leaves by stands. */
const EDGE = 34
const RING = 4

const at = (n: number) => String(Math.round(n * 10) / 10)
const p = (x: number, y: number) => `${at(x)} ${at(y)}`

const bent = (t: number, a: number, b: number, c: number, d: number) =>
  (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d

/** Where the bend from `from` to `to` passes at height `y`: it only ever goes down, so half and half again finds it. */
function passes(from: Point, to: Point, bend: number, y: number): number {
  let [low, high] = [0, 1]
  for (let i = 0; i < 20; i += 1) {
    const t = (low + high) / 2
    if (bent(t, from.y, from.y + bend, to.y - bend, to.y) < y) low = t
    else high = t
  }
  return bent(low, from.x, from.x, to.x, to.x)
}

/**
 * The way from a card to its piece: from its lower edge, from as near over the piece as the card goes, leaving straight
 * and arriving straight. It hangs behind whatever stands lower in the air.
 */
export function wireOf(card: Box, to: Point): Wire {
  const x = Math.max(card.left + EDGE, Math.min(card.right - EDGE, to.x))
  const from = { x, y: card.bottom + RING }
  const bend = Math.max(12, (to.y - from.y) * 0.52)
  return {
    from,
    d: `M${p(x, card.bottom)}V${at(from.y)}C${p(from.x, from.y + bend)} ${p(to.x, to.y - bend)} ${p(to.x, to.y)}`,
    xAt: (y) => passes(from, to, bend, y),
  }
}
