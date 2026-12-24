// What a person does with something Sophia makes while it has the board (docs/plans/made-on-the-board.md), and the names of what is pressed
// there. Pure.
import type { Known } from '../set/knows.ts'
import type { Making } from './making.ts'

/** Nothing; looking for the part to change; seeing what is otherwise; looking at a version before; using it; or writing a line of what is
 * asked. */
export interface Doing {
  is: 'rests' | 'picks' | 'compares' | 'past' | 'uses' | 'writes'
  /** The part that was picked, or the line that is written. */
  place: string | null
  /** How far across the one before is shown, 0…1. */
  wipe: number
  /** Which leaf of it one is at: the page of a report, or the screen of a prototype. It stays there whatever is done. */
  leaf: number
  /** The version before that is looked at, or compared with. */
  version: number | null
}
export const RESTS: Doing = { is: 'rests', place: null, wipe: 0.5, leaf: 0, version: null }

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
/** The leaf where something is otherwise than in that version, the first of them. */
export function changedLeaf(m: Making, { version }: Pick<Doing, 'version'>): number | null {
  const was = m.past.find((p) => p.version === version) ?? m.past.at(-1)
  const nth = m.leaves?.findIndex((l) => l.picture !== was?.leaves.find((w) => w.id === l.id)?.picture) ?? -1
  return was && nth >= 0 ? nth : null
}
