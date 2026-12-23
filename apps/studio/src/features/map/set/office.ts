// The room a project meets in, and one's own study before it, as a person has furnished them (docs/plans/studio-room.md):
// which building, whose table and whose chairs stand in it, and the colours of the chairs and the walls. Every building has
// the same places in it, so anything goes with anything and all the app has in the room is where it was. Until a person
// chooses, a project's comes from its address, and is always that one. Pure.
export const MEETING = ['ash', 'garden', 'library'] as const
export type Meeting = (typeof MEETING)[number]
export type Building = Meeting | 'study'

export interface Office {
  building: Building
  table: Meeting
  chairs: Meeting
  /** Which of CHAIRS and WALLS; null, as they were made. */
  cloth: number | null
  walls: number | null
}

/** One's own room, by the name it is kept under. */
export const OWN = 'own'

/** As they are said, and as they are picked. */
export const CHAIRS = ['#ded7cc', '#8f9c80', '#a5673e', '#c27f63', '#4c5878', '#c7a04c'] as const
export const WALLS = ['#eeeae3', '#dcc8ac', '#d0a48f', '#aab99d', '#456662', '#4a5876'] as const
export const CHAIR_NAMES = ['Oat', 'Sage', 'Cognac', 'Clay', 'Ink', 'Mustard'] as const
export const WALL_NAMES = ['Chalk', 'Sand', 'Rose', 'Sage', 'Petrol', 'Dusk'] as const
export const BUILDING_NAMES: Record<Meeting, string> = { ash: 'Gallery', garden: 'Garden', library: 'Library' }
export const TABLE_NAMES: Record<Meeting, string> = { ash: 'Ash', garden: 'Terrazzo', library: 'Walnut' }
export const CHAIR_SHAPES: Record<Meeting, string> = { ash: 'Tub', garden: 'Low', library: 'Leather' }

const whole = (building: Meeting): Office => ({ building, table: building, chairs: building, cloth: null, walls: null })

/** By its address: near ones, as a list of new projects has, don't all come to the same. */
export function officeFor(room: string): Office {
  if (room === OWN) return { ...whole('ash'), building: 'study' }
  let n = 2166136261
  for (const letter of room) n = Math.imul(n ^ (letter.codePointAt(0) ?? 0), 16777619)
  return whole(MEETING[((n ^ (n >>> 15)) >>> 0) % MEETING.length] ?? 'ash')
}

/** All that has to be here for it to be seen. */
export const neededFor = ({ building, table, chairs }: Office): readonly Building[] =>
  building === 'study' ? ['study'] : [...new Set([building, table, chairs])]

const isMeeting = (n: unknown): n is Meeting => MEETING.some((m) => m === n)
const oneOf = (n: unknown, all: readonly string[]) =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < all.length ? n : null

/** What was kept, as much of it as is still known; the rest is as the room comes. */
export function readOffice(kept: unknown, room: string): Office {
  const is = officeFor(room)
  if (typeof kept !== 'object' || kept === null) return is
  const { building, table, chairs, cloth, walls } = kept as Record<keyof Office, unknown> // oxlint-disable-line typescript/no-unsafe-type-assertion
  return {
    building: room !== OWN && isMeeting(building) ? building : is.building,
    table: isMeeting(table) ? table : is.table,
    chairs: isMeeting(chairs) ? chairs : is.chairs,
    cloth: oneOf(cloth, CHAIRS),
    walls: oneOf(walls, WALLS),
  }
}

export type Tint = readonly [number, number, number]
/** What the cloth and the walls of each are made of, as light. */
const MADE: Record<'cloth' | 'walls', Record<Building, Tint>> = {
  cloth: { ash: [0.74, 0.7, 0.65], garden: [0.29, 0.36, 0.235], library: [0.365, 0.155, 0.068], study: [1, 1, 1] },
  walls: { ash: [0.83, 0.82, 0.8], garden: [0.8, 0.73, 0.63], library: [0.105, 0.2, 0.178], study: [0.79, 0.74, 0.67] },
}
const asLight = (hex: string, i: number) => (parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255) ** 2.2

/** By how much of each colour what is there is more or less, to be that one: its weave and its grain stay. */
export function tintOf(what: 'cloth' | 'walls', made: Building, picked: number | null): Tint {
  const hex = picked === null ? undefined : (what === 'cloth' ? CHAIRS : WALLS)[picked]
  if (hex === undefined) return [1, 1, 1]
  const [r, g, b] = MADE[what][made]
  return [asLight(hex, 0) / r, asLight(hex, 1) / g, asLight(hex, 2) / b]
}
