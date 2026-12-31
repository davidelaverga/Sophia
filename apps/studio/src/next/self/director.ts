// Whoever tells the person's own space what goes on beyond what is served there: her voice, and the things she makes. Neither is served
// today (docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md, 17 and 18), so in the app there is nobody here, and nothing of it is shown;
// the pilot's fixture page has one, simulated (fixtures/self-story.ts).
import { saidInTalkBy } from '../../features/personal/face/in-talk.ts'
import { now } from './store.ts'
import type { Point } from './types.ts'

/** What the space can do for whoever tells it. */
export interface Can {
  /** Keep that in the person's notes; whether it is kept. */
  keep: (text: string) => Promise<boolean>
}
export interface Director {
  /** She is only talked with: what is asked for in writing, on Home or in a project, the page goes on doing by itself. */
  onlyTalks?: true
  /** What is written in the middle of a talk is said to her in it, and isn't sent as a message besides; whether it was. */
  writes?: (text: string) => boolean
  /** The space is there to be told. */
  begins: (can: Can) => void
  talks: () => void
  ends: () => void
  mutes: (on: boolean) => void
  /** She is speaking, and the person goes in. */
  cutsIn: () => void
  /** That isn't what was said, from that word or as a whole: it waits while it is put right. */
  wrong: (key: string, word: number | null) => void
  /** What was heard was put right, or was right after all: it goes on from there. */
  corrected: (key: string) => void
  /** How loud whoever speaks is just now, 0…1. */
  loud: () => number
  /** What it could be told in writing now. */
  hints: () => readonly string[]
  /** A part of something, changed as it was asked. */
  changes: (part: string, how: 'shorter' | 'warmer' | 'out') => void
  /** One place up or down, where the order can be changed by hand. */
  moves?: (part: string, by: -1 | 1) => void
  /** The person had that one another way: whether it is for that one alone can be asked. */
  dressed: (id: string) => void
  /** What was left as it was is gone on with, saved again, or thrown away. */
  goesOn: (id: string) => void
  throws: (id: string) => void
  /** Something that is whole is thrown away, and can be brought back. */
  away?: (id: string) => void
  /** The picture was let go on the letter. */
  joins: () => void
  /** A picture was brought, and where it was let go; without it nothing can be. */
  brings?: (file: File, at: Point | null) => void
  /** What was written to her in a project is hers to answer; without it only what the project's own records say is (next/room). */
  inProject?: (text: string) => void
  /** What the person said that a part of something comes from, in their words. */
  from: (part: string) => string | null
}

let director: Director | null = null
export const direct = (is: Director | null): void => {
  director = is
  saidInTalkBy(is && ((text) => now().talks && is.writes?.(text) === true))
}
export const directorNow = (): Director | null => director
