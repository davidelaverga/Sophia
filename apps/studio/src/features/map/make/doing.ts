// What a person does with something Sophia makes while it has the board (docs/plans/made-on-the-board.md), and the names of what is pressed
// there. Pure.
import type { Known } from '../set/knows.ts'
import type { Making } from './making.ts'

/** Nothing; looking for the part to say something of; seeing what is otherwise; looking at a version before; using it; writing a line of what
 * is asked; or going through what was asked, to approve it. */
export interface Doing {
  is: 'rests' | 'picks' | 'compares' | 'past' | 'uses' | 'writes' | 'checks'
  /** The part that was picked, or the line that is written; and the comment that was, where it was one. */
  place: string | null
  /** How far across the one before is shown, 0…1. */
  wipe: number
  /** Which leaf of it one is at: the page of a report, or the screen of a prototype. It stays there whatever is done. */
  leaf: number
  /** The version before that is looked at, or compared with. */
  version: number | null
  /** What was asked that this person has seen in it, by its line. */
  ticked: readonly string[]
  comment: string | null
}
export const RESTS: Doing = { is: 'rests', place: null, wipe: 0.5, leaf: 0, version: null, ticked: [], comment: null }

export interface Shown {
  now: number
  doing: Doing
  /** What the pointer is over, or the keyboard is at. */
  over: string | null
  /** What else she makes for the project: it waits in sight. */
  others: readonly Known[]
}

const after = (name: string) => ({
  key: (id: string) => `${name}:${id}`,
  of: (key: string | null): string | null => (key?.startsWith(`${name}:`) ? key.slice(name.length + 1) : null),
})
const [places, lines, leaves, versions] = [after('place'), after('line'), after('leaf'), after('version')]
const [ticks, comments] = [after('tick'), after('comment')]
/** Whether a line of what was asked is in it, as this person sees it; and what someone said of a part. */
export const tickKey = ticks.key
export const tickOf = ticks.of
export const commentKey = comments.key
export const commentOf = comments.of
export const placeKey = places.key
export const placeOf = places.of
/** A line of what is asked, while that is all there is; and the one that isn't there yet. */
export const lineKey = lines.key
export const lineOfKey = lines.of
export const NEW_LINE = 'new'
/** To another leaf of it. */
export const leafKey = (nth: number) => leaves.key(String(nth))
export const leafOf = (key: string | null): number | null => (leaves.of(key) === null ? null : Number(leaves.of(key)))
export const versionKey = (version: number) => versions.key(String(version))
export const versionOf = (key: string | null): number | null =>
  versions.of(key) === null ? null : Number(versions.of(key))
/** The way back to all the room knows; and the thing itself, where all of it is under the hand. */
export const LIST = 'made back'
export const SHEET_KEY = 'sheet'

/** No more of them than there is room for. */
const MOST_LINES = 5
/** While they can still be changed each line is pressed to change it, and one more can be said. */
export const canWrite = (m: Making) => m.standing === 'asked'
export const canAdd = (m: Making) => canWrite(m) && m.lines.length < MOST_LINES

/** The version before that this one is seen against: the one that was picked, or else the last. */
export const against = ({ past }: Making, { version }: Doing) => past.find((p) => p.version === version) ?? past.at(-1)

/** Two pages of a report are open at a time. */
export const spreadOf = (leaf: number): number => leaf - (leaf % 2)
/** The next one and the one before, of a report by its open pages and of a prototype by its screens; null where there is none. */
export function turnsTo({ kind, leaves: all }: Making, leaf: number): { back: number | null; on: number | null } {
  const [by, at, many] = [kind === 'report' ? 2 : 1, kind === 'report' ? spreadOf(leaf) : leaf, all?.length ?? 0]
  return { back: at - by >= 0 ? at - by : null, on: at + by < many ? at + by : null }
}
/** Which leaf has the part that answers a line; null where nothing of it does. */
export function leafOfLine({ places: all, leaves: own }: Making, line: string): number | null {
  const at = own?.findIndex((l) => l.id === all?.find((p) => p.line === line)?.leaf) ?? -1
  return at < 0 ? null : at
}
/** Once a line was seen the next that wasn't is there to be looked at. */
export function tickedNext(m: Making, doing: Doing, line: string): Doing {
  const had = doing.ticked.includes(line)
  const ticked = had ? doing.ticked.filter((l) => l !== line) : [...doing.ticked, line]
  const next = had ? undefined : m.lines.find((l) => !ticked.includes(l.id))
  return { ...doing, ticked, leaf: (next && leafOfLine(m, next.id)) ?? doing.leaf }
}
export const allTicked = ({ lines: all }: Making, { ticked }: Pick<Doing, 'ticked'>) =>
  all.every((l) => ticked.includes(l.id))
/** The leaf where something is otherwise than in that version, the first of them. */
export function changedLeaf(m: Making, { version }: Pick<Doing, 'version'>): number | null {
  const was = m.past.find((p) => p.version === version) ?? m.past.at(-1)
  const nth = m.leaves?.findIndex((l) => l.picture !== was?.leaves.find((w) => w.id === l.id)?.picture) ?? -1
  return was && nth >= 0 ? nth : null
}
