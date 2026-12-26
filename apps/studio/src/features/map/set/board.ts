// What the board of the Studio's room has on it while people talk (docs/plans/studio-room.md): what was asked in this call,
// and what is being done, or was done, meanwhile. Only what the project has: a question is written there because someone
// wrote it, and nothing says whether it was answered. Pure; MeetingBoard.tsx draws it.
import type { DiscussionEntry } from '@sophia/contracts'
import { asksIn } from '../../figure/said.ts'
import type { Island, Piece } from '../map-model.ts'

export interface Asked {
  id: string
  text: string
  /** Who asked, as the call names them; and by whom they are known there, where they wrote it. */
  who: string
  by: string | null
  toSophia: boolean
}

/** Asked as one was coming in is still what is being talked of; and clocks differ. */
const BEFORE = 60_000

/** What was asked since then, the last one last. */
export const askedSince = (
  entries: readonly DiscussionEntry[],
  since: number,
  nameOf: (entry: DiscussionEntry) => string,
): Asked[] =>
  entries
    .filter((e) => Date.parse(e.createdAt) >= since - BEFORE)
    .filter((e) => e.intent === 'ask_sophia' || (e.origin === 'composer' && asksIn(e.text)))
    .toSorted((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .map((e) => ({
      id: e.id,
      text: e.text.replace(/\s+/g, ' ').trim(),
      who: nameOf(e),
      by: e.origin === 'composer' ? e.actorId : null,
      toSophia: e.intent === 'ask_sophia',
    }))

export interface Doing {
  key: string
  title: string
  who: string | null
  standing: 'moving' | 'done'
}

const isMoving = (piece: Piece) => piece.kind === 'making' || (piece.kind === 'task' && piece.standing === 'moving')
const workOf = (islands: readonly Island[]): readonly Piece[] => islands.flatMap((i) => [...i.tasks, ...i.results])

/** What is under way now, by its keys. */
export const movingIn = (islands: readonly Island[]): string[] =>
  workOf(islands)
    .filter(isMoving)
    .map((p) => p.key)

const whoOf = (piece: Piece) => (piece.kind === 'task' ? piece.doer : 'Sophia')

/** What was seen under way in this call and is done now, and then what still is. */
export function doingIn(islands: readonly Island[], seen: ReadonlySet<string>): Doing[] {
  const all = workOf(islands)
  const said = (standing: Doing['standing']) => (piece: Piece) => ({
    key: piece.key,
    title: piece.title,
    who: whoOf(piece),
    standing,
  })
  const done = all.filter((p) => p.kind === 'task' && p.standing === 'done' && seen.has(p.key))
  return [...done.map(said('done')), ...all.filter(isMoving).map(said('moving'))]
}

/** How tall a line of words is, who it is of under it, and what is between two of them; what fits across half of the board, and
 * how tall one is that has all of it. */
const LINE = { words: 18, who: 16, gap: 8, chars: 34 }
export const ROW = 32
const tallOf = ({ text }: Asked) => (text.length > LINE.chars ? 2 : 1) * LINE.words + LINE.who + LINE.gap

/** As much as there is room for down the board, in pixels: the last questions, and beside them what the room knows; with
 * none asked that has all of the board. */
export function onBoard<T>(asked: readonly Asked[], knows: readonly T[], room: number) {
  let left = room + LINE.gap
  const last = asked.toReversed().filter((one, i) => (left -= tallOf(one)) >= 0 || i === 0)
  const tall = last.length > 0 ? LINE.words + LINE.who + LINE.gap : ROW
  return { asked: last.toReversed(), knows: knows.slice(0, Math.max(1, Math.floor((room + LINE.gap) / tall))) }
}
