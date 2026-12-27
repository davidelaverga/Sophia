// The project's model as Home has it, under the cards (docs/plans/project-map.md): which piece a card is about, how the
// table is looked at, and what of it is under the pointer. Pure.
import type { NeedAt } from '../../api/needs.ts'
import { fit, onMap, onStage, type Camera, type View } from './camera.ts'
import { union, type Box, type Chart, type Land, type Point, type Spot } from './map-layout.ts'
import { footOf, topOf, type Now } from './scene/solids.ts'
import { POSES } from './world/poses.ts'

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
/** On a phone what it says takes two lines, and the goal's name stands between the model and the dock. */
const ON_PHONE = { over: 64, under: 30 }

/** The window as the table is seen in it: only the room between the cards and the dock is clear. */
export function tableView(w: number, h: number, room: { top: number; bottom: number }): View {
  const top = Math.min(room.top + (w <= PHONE ? ON_PHONE.over : AIR.over), room.bottom - 60)
  return {
    w,
    h,
    clear: {
      left: AIR.side,
      right: AIR.side,
      top,
      bottom: h - room.bottom + (w <= PHONE ? ON_PHONE.under : AIR.under),
    },
    pose: POSES.home,
  }
}

/** How a card is over the table: open, or standing in words. Either way the goal it is about comes close under it. */
export interface Stands {
  open?: boolean
  /** Where it stands in words: its piece, toward which the look goes, and the goals the others are about. */
  words?: { at: Point; others: readonly Land[] } | null
}

const NEAR = { open: 0.62, stands: 0.5, phone: 0.5 }
/** However far the others are, the goal of what stands comes no less near than this. */
const LEAST = 0.3
/** How much of the way from the middle of all that waits to the piece of what stands the look goes. */
const TOWARDS = 0.42

/** The same, to the other side of `at`: what holds both has `at` in its middle. */
const across = ({ x, y }: Point, { left, right, top, bottom }: Box): Box => ({
  left: 2 * x - right,
  right: 2 * x - left,
  top: 2 * y - bottom,
  bottom: 2 * y - top,
})

/** The same look from beside: with `at` in the middle of the window's width. */
function under(c: Camera, view: View, at: Point): Camera {
  const is = onMap(c, view, { x: view.w / 2, y: onStage(c, view, at, 0).y }, 0)
  return { ...c, x: c.x + at.x - is.x, y: c.y + at.y - is.y }
}

export function tableAim(chart: Chart, view: View, land: Land | null, { open, words }: Stands = {}): Camera {
  const phone = view.w <= PHONE
  if (land && words && !open && !phone) {
    const lands = [land, ...words.others].map((l) => l.box)
    const { left, right, top, bottom } = union(lands)
    const part = (middle: number, n: number) => middle + (n - middle) * TOWARDS
    const at = { x: part((left + right) / 2, words.at.x), y: part((top + bottom) / 2, words.at.y) }
    const boxes = lands.flatMap((box) => [box, across(at, box)])
    return under(fit(boxes, view, { most: NEAR.stands, least: LEAST }), view, at)
  }
  if (land && (open || phone)) return fit([land.box], view, { most: open ? NEAR.open : NEAR.phone })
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

/** In the room (use-home-room.ts) what is said of a piece is right over it: there is no air kept for it. */
const CLOSE = 58

export function stemOf(c: Camera, view: View, { land, spot }: Under, now: Now): Stem {
  const at = spot ? onStage(c, view, spot, topOf(spot, now)) : onStage(c, view, { x: land.x, y: land.box.top })
  const top = view.pose?.leans !== undefined ? at.y - CLOSE : view.clear.top - AIR.over + 10
  return { x: at.x, top, height: Math.max(0, at.y - top) }
}

const inside = ({ left, top, right, bottom }: Box, { x, y }: Point) =>
  x >= left && x <= right && y >= top && y <= bottom
const boxOf = ({ x, y, w, h }: Spot): Box => ({ left: x - w / 2, top: y - h / 2, right: x + w / 2, bottom: y + h / 2 })

export interface Under {
  land: Land
  spot: Spot | null
}

/** How far along the way from one point to another a box is first met: 0 at its beginning, null where it never is. */
function meets(from: Point, to: Point, { left, right, top, bottom }: Box): number | null {
  let [first, last] = [0, 1]
  for (const [at, by, low, high] of [
    [from.x, to.x - from.x, left, right],
    [from.y, to.y - from.y, top, bottom],
  ] as const) {
    if (by === 0 && (at < low || at > high)) return null
    if (by === 0) continue
    const [a, b] = [(low - at) / by, (high - at) / by]
    first = Math.max(first, Math.min(a, b))
    last = Math.min(last, Math.max(a, b))
  }
  return first <= last ? first : null
}

/**
 * What a point of the window is over: the piece the eye meets first, by its top or by its front, which from low is most of
 * it; else the goal it is on the ground of; null off the model.
 */
export function underPoint(c: Camera, view: View, px: Point, { lands }: Chart, now: Now): Under | null {
  // How high the eye's way down to there is when it comes to a piece: the first it comes to is the highest.
  const metAt = (spot: Spot): number | null => {
    const [foot, top] = [footOf(spot, now), topOf(spot, now)]
    const [high, low] = [Math.max(foot, top), Math.min(foot, top)]
    const met = meets(onMap(c, view, px, high), onMap(c, view, px, low), boxOf(spot))
    return met === null ? null : high - met * (high - low)
  }
  let found: { land: Land; spot: Spot; z: number } | null = null
  for (const land of lands)
    for (const spot of land.spots) {
      const z = metAt(spot)
      if (z !== null && (!found || z > found.z)) found = { land, spot, z }
    }
  if (found) return { land: found.land, spot: found.spot }
  const land = lands.find((l) => inside(l.box, onMap(c, view, px)))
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
  const z = topOf(spot, now)
  const corner = onStage(c, view, { x: left, y: top }, z)
  const along = onStage(c, view, { x: right, y: top }, z)
  const down = onStage(c, view, { x: left, y: bottom }, z)
  return {
    ...corner,
    along: [along.x - corner.x, along.y - corner.y],
    down: [down.x - corner.x, down.y - corner.y],
  }
}
