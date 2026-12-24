// What someone new sees beside the sign-in (docs/plans/first-minute.md), as beats: people meet, one of them asks something, it goes
// to Sophia, whoever decides has it before them, they answer, and it is on their day. It is played twice and then stays as it
// ends; it stops as soon as they begin to write. Pure. It is an example, and it says so. New words, to be approved.

export type Shown = 'live' | 'asks' | 'decision' | 'day'
export interface Beat {
  shows: readonly Shown[]
  /** It was answered. */
  chosen?: true
  /** What was asked goes to her. */
  hears?: true
  ms: number
}

export const BEATS: readonly Beat[] = [
  { shows: [], ms: 900 },
  { shows: ['live'], ms: 1500 },
  { shows: ['live', 'asks'], ms: 1900 },
  { shows: ['live'], hears: true, ms: 650 },
  { shows: ['live', 'decision'], ms: 2300 },
  { shows: ['live', 'decision'], chosen: true, ms: 1100 },
  { shows: ['live', 'decision', 'day'], chosen: true, ms: 4200 },
]
export const LAST = BEATS.length - 1
/** On a phone there is room for one of them at a time: the last that came, and none while what was asked goes to her. */
export const oneOf = ({ shows, hears }: Beat): readonly Shown[] => (hears ? [] : shows.slice(-1))

/** The beat after this one, and the round it is in; the same one where it stays. */
export const ROUNDS = 2
export const after = (beat: number, round: number): { beat: number; round: number } =>
  beat < LAST ? { beat: beat + 1, round } : round < ROUNDS ? { beat: 0, round: round + 1 } : { beat, round }

export const SCENE = {
  is: 'Where your team and Sophia think together.',
  people: ['Lucía', 'Tomás'],
  meets: 'Lucía and Tomás are meeting',
  project: 'Example project',
  asks: 'Do we launch on Friday?',
  decides: 'You decide',
  choices: ['Yes, on Friday', 'Wait a week'],
  day: { number: '24', name: 'Friday', what: 'Launch', where: 'Example project' },
} as const
