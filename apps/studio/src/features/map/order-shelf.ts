// Knowledge on the shelves of the room (docs/plans/studio-room.md): every report stands with its cover to the person, its
// name and its day on it, the last one first, on the two shelves that are kept for them; what Sophia is making is before all
// of them. More than they hold are counted, and are all together on the floor once that is pressed (order-knowledge.ts).
// With the room open and clear they stand the same, with nothing round them. One that is open is before the rest. Pure.
import { rad, type Pose } from './camera.ts'
import type { Box, Chart, Land, Spot } from './map-layout.ts'
import type { Island } from './map-model.ts'
import { monthsOf } from './order-knowledge.ts'
import { group, groupOn, type Asked } from './order.ts'
import { onShelf, SHELF } from './set/lie.ts'

const METRE = 330
const WIDE = SHELF.w * METRE
/** A cover, and between one and the next. */
const COVER = { w: 0.425 * METRE, h: 0.515 * METRE, tall: 9, gap: 0.04 * METRE }
/** From one shelf to the one under it. */
const STEP = SHELF.step * METRE
export const ACROSS = Math.floor((WIDE + COVER.gap) / (COVER.w + COVER.gap))
const HELD = ACROSS * SHELF.rows
/** The section's own name is at its head: that of all of it is only heard (map.css). */
const NAME = 0.6 * METRE

const POSE: Pose = { turn: 0, up: rad(90), held: 1, leans: 0.3 }
const LENS = 1.45
/** What is looked at: the two shelves with the one over them, and at the foot the heads of who is before them. The section's name
 * is over the books of the first. */
const WHOLE: Box = {
  left: -0.5 * METRE,
  top: -1.3 * METRE,
  right: WIDE + 0.5 * METRE,
  bottom: SHELF.rows * STEP - 0.04 * METRE,
}

/** With nothing round them, only they are. */
const BARE: Box = { left: -20, top: -COVER.h - 20, right: WIDE + 20, bottom: (SHELF.rows - 1) * STEP + 20 }

/** No farther back than the wall that is behind one. */
const WALL = 0.64

export function shelvesOf(all: readonly Island[], { page, room, year }: Asked): Chart {
  const known = monthsOf(all, year).flatMap((m) => m.results)
  const more = known.length > HELD
  const shown = known.slice(0, more ? HELD - 1 : HELD)
  const spots = shown.map((piece, i): Spot => {
    const [col, row] = [i % ACROSS, Math.floor(i / ACROSS)]
    return {
      piece,
      x: col * (COVER.w + COVER.gap) + COVER.w / 2,
      y: row * STEP - COVER.h / 2,
      w: COVER.w,
      h: COVER.h,
      tall: COVER.tall,
    }
  })
  const land: Land = {
    ...groupOn(GROUP(known), {
      box: { left: 0, top: -COVER.h, right: WIDE, bottom: (SHELF.rows - 1) * STEP },
      name: { x: 0, y: -NAME },
      spots: page ? opened(spots, page) : spots,
      beyond: known.length - shown.length,
    }),
    ...(more && {
      enters: true,
      more: { x: (ACROSS - 1) * (COVER.w + COVER.gap) + 12, y: (SHELF.rows - 1) * STEP - COVER.h * 0.6 },
    }),
  }
  return {
    lands: [land],
    box: room ? WHOLE : BARE,
    look: { pose: POSE, most: 1.12, least: room ? WALL : 0.5, whole: room ? WHOLE : BARE, lens: LENS, holds: true },
    ...(room ? { lies: { on: 'shelf' as const, lie: onShelf({ metre: METRE, x: WIDE / 2, y: 0 }) } } : { clear: true }),
  }
}

const GROUP = (known: Island['results']) => group('shelves', 'Reports', [], known)
export const SHELVED = GROUP([]).id

/** It comes out before the others, in the middle of them. */
function opened(spots: readonly Spot[], page: NonNullable<Asked['page']>): Spot[] {
  const own = spots.find((s) => s.piece.key === page.key)
  if (!own) return [...spots]
  const { w, h } = page
  const itself: Spot = { piece: own.piece, x: WIDE / 2, y: 0, w, h, page: true, foot: 60, tall: 22 }
  return [...spots.filter((s) => s !== own), itself]
}
