// Updates on the ledge of the room's window (docs/plans/studio-room.md): what changed since the person last looked stands
// there, as what comes in is left by a window, what waits on them first, each saying what became of it. What is new and is
// no piece is on a note over them. With nothing new the ledge is empty. More than it holds are counted, and are all on the
// floor once that is pressed (arrange.ts). With the room open and clear they are the same. Pure.
import { rad, type Pose } from './camera.ts'
import type { Box, Chart, Land, Spot } from './map-layout.ts'
import type { Island, Piece } from './map-model.ts'
import { LINES } from './order-rows.ts'
import { group, groupOn, type Asked } from './order.ts'
import { LEDGE, onLedge } from './set/lie.ts'

const METRE = 300
const WIDE = LEDGE.w * METRE
const TALL = 0.46 * METRE
const CARD = { task: 0.58 * METRE, sheet: 0.38 * METRE, gap: 0.05 * METRE, tall: 9 }
/** How far over the ledge the note begins. */
const NOTE = { room: 1.42 * METRE, clear: 0.86 * METRE }

const POSE: Pose = { turn: 0, up: rad(90), held: 1, leans: 0.3 }
const WHOLE: Box = { left: -0.3 * METRE, top: -1.56 * METRE, right: WIDE + 0.3 * METRE, bottom: 0.52 * METRE }
const BARE: Box = { left: -20, top: -NOTE.clear - 10, right: WIDE + 20, bottom: 30 }
const LENS = 1.35

export interface News {
  piece: Piece
  says: string
}

const across = ({ piece }: News) => (piece.kind === 'task' ? CARD.task : CARD.sheet)

/** The fewer they are the wider each is, up to so many times. */
const WIDER = 1.28
const wider = (news: readonly News[]) => {
  const gaps = (news.length - 1) * CARD.gap
  const all = news.reduce((sum, one) => sum + across(one), 0)
  return Math.max(1, Math.min(WIDER, (WIDE - gaps) / all))
}

/** As many as stand beside each other. */
function stood(news: readonly News[]): Spot[] {
  const by = wider(news)
  let x = 0
  return news.flatMap((one): Spot[] => {
    const w = across(one) * by
    if (x + w > WIDE + 1) return []
    const spot = { ...one, x: x + w / 2, y: -TALL / 2, w, h: TALL, tall: CARD.tall }
    x += w + CARD.gap
    return [spot]
  })
}

export function ledgeOf(news: readonly News[], { page, room, lines }: Asked): Chart {
  const all = stood(news)
  // The place of the last is for how many more there are.
  const spots = all.length < news.length ? all.slice(0, -1) : all
  const told = lines.slice(0, LINES.most)
  const beyond = news.length - spots.length
  const last = spots.at(-1)
  const land: Land = {
    ...groupOn(GROUP, {
      box: { left: 0, top: -TALL, right: WIDE, bottom: 0 },
      name: { x: 0, y: -(room ? NOTE.room : NOTE.clear) },
      spots: page ? before(spots, page) : spots,
      beyond: beyond > 0 ? beyond : lines.length - told.length,
    }),
    lines: told,
    ...(beyond > 0 && {
      enters: true,
      more: { x: (last ? last.x + last.w / 2 : 0) + 22, y: -TALL * 0.6 },
    }),
  }
  const whole = room ? WHOLE : BARE
  return {
    lands: [land],
    box: whole,
    look: { pose: POSE, most: 1.2, least: 0.5, whole, lens: LENS, holds: true },
    ...(room ? { lies: { on: 'ledge' as const, lie: onLedge({ metre: METRE, x: WIDE / 2, y: 0 }) } } : { clear: true }),
  }
}

const GROUP: Island = group('ledge', 'Since you last looked', [], [])
export const LEDGED = GROUP.id

/** One that is open comes out before the others. */
function before(spots: readonly Spot[], page: NonNullable<Asked['page']>): Spot[] {
  const own = spots.find((s) => s.piece.key === page.key)
  if (!own) return [...spots]
  const { w, h } = page
  const itself: Spot = { piece: own.piece, x: WIDE / 2, y: -TALL, w, h, page: true, foot: 60, tall: 22 }
  return [...spots.filter((s) => s !== own), itself]
}
