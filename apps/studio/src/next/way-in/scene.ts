// How Sophia works, for whoever asks to see it on the way in (docs/plans/first-minute.md), as beats. Each is something she does
// today: in a meeting she is asked for a report and writes it (media-bridge/src/tools.ts, start_research), it is the project's, and
// so is what is decided. Nobody is named, nothing has a date and there is nothing to press in it, so it is never taken for anyone's
// own. It is played once, as it was asked for, and stays as it ends. Pure. New words, to be approved.

export type Shown = 'meets' | 'asks' | 'report' | 'decided'
export interface Beat {
  shows: readonly Shown[]
  /** She is at what she was asked for. */
  works?: true
  ms: number
}

export const BEATS: readonly Beat[] = [
  { shows: [], ms: 600 },
  { shows: ['meets'], ms: 1500 },
  { shows: ['meets', 'asks'], ms: 2600 },
  { shows: ['meets'], works: true, ms: 700 },
  { shows: ['meets', 'report'], works: true, ms: 2300 },
  { shows: ['meets', 'report'], ms: 2300 },
  { shows: ['meets', 'report', 'decided'], ms: 0 },
]
export const LAST = BEATS.length - 1

export const SCENE = {
  is: 'Where your team and Sophia think together.',
  /** Nobody who read the first had known whether she is a person. */
  who: 'Sophia is an AI for your team’s meetings, tasks and reports.',
  see: 'See how Sophia works',
  title: 'How Sophia works',
  how: 'This is an example, not a real team.',
  back: 'Back to sign in',
  again: 'Play it again',
  meets: 'A team meets',
  asks: 'Someone asks Sophia to look into something',
  writes: 'Sophia writes a report',
  going: 'Under way',
  read: 'Everyone in the project can read it',
  decided: 'What they decide is saved in the project',
} as const

/** All of it in order, for whoever has it read to them. */
export const TOLD = [SCENE.meets, SCENE.asks, SCENE.writes, SCENE.read, SCENE.decided] as const
