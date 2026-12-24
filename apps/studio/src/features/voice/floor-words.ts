// What is said of the floor where it isn't pressed: today's words, and the pilot's, which has no floor (docs/plans/room-says.md): it
// is whom Sophia hears, said beside her name alone. Pure, and read by what the room and the chat say (room-view.ts, chat-view.ts).
import { WAY } from '../../app/way.ts'

/** Who has it, by the name they are called here. */
export interface Holds {
  name: string | null
  mine: boolean
  present: boolean
}

export interface FloorWords {
  /** Beside a person's name, among the people and on their tile. Null where it isn't said there. */
  has: string | null
  tile: 'floor' | null
  /** The room's line in a call she isn't in, and under hers in one she is in. */
  line: (holds: Holds) => string
  note: (holds: Holds) => string | null
  changed: string
  taken: string
  toTalk: string
  toWrite: string
}

function lineOf({ name, mine, present }: Holds): string {
  if (name === null) return 'The floor is open'
  if (mine) return 'You have the floor'
  return present ? `${name} has the floor` : `${name} has the floor but isn’t here`
}

export const TODAY: FloorWords = {
  has: 'has the floor',
  tile: 'floor',
  line: lineOf,
  note: lineOf,
  changed: 'The floor changed meanwhile. Try again.',
  taken: 'Someone else has the floor now.',
  toTalk: 'Take the floor to talk with her',
  toWrite: 'Take the floor to message Sophia.',
}

export const PILOT: FloorWords = {
  has: null,
  tile: null,
  line: () => 'Sophia isn’t listening',
  note: () => null,
  changed: 'Whom Sophia hears changed meanwhile. Try again.',
  taken: 'Sophia hears someone else now.',
  toTalk: 'Let her hear you to talk with her',
  toWrite: 'Let Sophia hear you to message her.',
}

export const FLOOR: FloorWords = WAY ? PILOT : TODAY
