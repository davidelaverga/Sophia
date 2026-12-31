// Updates on the ledge of the room's window (docs/plans/studio-room.md): what changed since the person last looked stands
// there, as what comes in is left by a window, what waits on them first, each saying what became of it. What is new and is
// no piece is on a sheet of its own, before them. With nothing new the ledge is empty. More than it holds are counted, and are all on the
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
/** What is new and is no piece is on a sheet that stands before the others. */
const NOTE = 1.02 * METRE
/** What is over it that is seen too, with nothing round it. */
const AIR = 0.86 * METRE

const POSE: Pose = { turn: 0, up: rad(90), held: 1, leans: 0.3 }
/** The section's name is on the light of the wall over the rail. */
const WHOLE: Box = { left: -0.3 * METRE, top: -1.84 * METRE, right: WIDE + 0.3 * METRE, bottom: 0.24 * METRE }
const BARE: Box = { left: -20, top: -AIR - 10, right: WIDE + 20, bottom: 30 }
const LENS = 1.35

export interface News {
  piece: Piece
  says: string
}

const across = ({ piece }: News) => (piece.kind === 'task' ? CARD.task : CARD.sheet)

/** The fewer they are the wider each is, up to so many times. */
const WIDER = 1.28
const wider = (news: readonly News[], from: number) => {
  const gaps = (news.length - 1) * CARD.gap
  const all = news.reduce((sum, one) => sum + across(one), 0)
  return Math.max(1, Math.min(WIDER, (WIDE - from - gaps) / all))
}

/** As many as stand beside each other. */
function stood(news: readonly News[], from: number): Spot[] {
  const by = wider(news, from)
  let x = from
  return news.flatMap((one): Spot[] => {
    // A report stands: it is never wider than it is tall.
    const w = Math.min(across(one) * by, one.piece.kind === 'task' ? WIDE : TALL * 0.92)
    if (x + w > WIDE + 1) return []
    const spot = { ...one, x: x + w / 2, y: -TALL / 2, w, h: TALL, tall: CARD.tall }
    x += w + CARD.gap
    return [spot]
  })
}

/** With nothing new, the last that came in stand there, each with its day: an empty ledge says nothing. */
const LAST = 6
export const lastOf = (all: readonly Island[]): News[] =>
  all
    .flatMap((i) => i.results)
    .flatMap((piece) => (piece.kind === 'report' && piece.createdAt ? [{ piece, at: piece.createdAt }] : []))
    .toSorted((a, b) => b.at.localeCompare(a.at))
    .slice(0, LAST)
    .map(({ piece }) => ({ piece, says: piece.note }))

const endOf = (spots: readonly Spot[]) => Math.max(0, ...spots.map((s) => s.x + s.w / 2))

/** What stands there and what is said over it: what is new, or, where nothing is, the last that came in. */
function standing(is: readonly News[], lines: Asked['lines'], known: readonly Island[]) {
  const old = is.length === 0 && lines.length === 0 ? lastOf(known) : []
  if (old.length > 0) return { group: CAME_LAST, news: old, told: [THESE], unsaid: 0, own: { last: true } }
  const told = lines.slice(0, LINES.most)
  return { group: GROUP, news: is, told, unsaid: lines.length - told.length, own: {} }
}

export function ledgeOf(is: readonly News[], { page, room, lines }: Asked, known: readonly Island[] = []): Chart {
  const { group: of, news, told, unsaid, own } = standing(is, lines, known)
  // What is no piece is on a sheet of its own, that stands there before them.
  const says = told.length > 0 && !('last' in own)
  const sheet = says ? NOTE + CARD.gap : 0
  const all = stood(news, sheet)
  // The place of the last is for how many more there are.
  const spots = all.length < news.length ? all.slice(0, -1) : all
  const beyond = news.length - spots.length
  const land: Land = {
    ...groupOn(of, {
      box: { left: 0, top: -TALL, right: WIDE, bottom: 0 },
      name: { x: 0, y: -TALL },
      spots: page ? before(spots, page) : spots,
      beyond: beyond > 0 ? beyond : unsaid,
    }),
    ...own,
    lines: told,
    ...(says && { note: { x: 0, y: -TALL, w: NOTE, h: TALL } }),
    ...(beyond > 0 && { enters: true, more: { x: endOf(spots) + 22, y: -TALL * 0.6 } }),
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
export const CAME_LAST: Island = { ...GROUP, title: 'Nothing new since you last looked' }
export const THESE = { key: 'last', text: 'These came last', by: null }
export const LEDGED = GROUP.id

/** One that is open comes out before the others. */
function before(spots: readonly Spot[], page: NonNullable<Asked['page']>): Spot[] {
  const own = spots.find((s) => s.piece.key === page.key)
  if (!own) return [...spots]
  const { w, h } = page
  const itself: Spot = { piece: own.piece, x: WIDE / 2, y: -TALL, w, h, page: true, foot: 60, tall: 22 }
  return [...spots.filter((s) => s !== own), itself]
}
