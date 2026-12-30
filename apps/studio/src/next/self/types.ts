// The person's own space with Sophia (docs/plans/personal-face-to-face.md): what the stage, what she makes and whoever tells it what
// goes on have in common. Nothing here is of any one story: what is said and made comes from outside (director.ts).

import type { Look } from './taste.ts'

export interface Point {
  x: number
  y: number
}
/** Where on the page something is, asked again at every frame: what it is on may move. */
export type Where = () => Point | null

export type Who = 'you' | 'sophia'

/** One state of something she made, kept: who left it like that, and what was done. */
export interface Version<Is> {
  by: Who
  what: string
  is: Is
  when: Date
}

/** What something she made may ask of the space it is in. */
export interface Space {
  /** She is at work, or speaking: nothing is taken from under her hand. */
  busy: () => boolean
  /** Something that was asked by hand can't be: what, and why. */
  cant: (says: string, why: string) => void
  /** It has another version. */
  kept: (thing: Thing) => void
  /** The person changed it, and there is something to say of it (what else that moved). */
  changed: (thing: Thing, says: string, why: string) => void
  /** A part of it is being looked at, to be changed; null for none. */
  part: (thing: Thing, part: string | null) => void
  /** Its size may be another. */
  sized: () => void
}

/** It isn't as it was asked, and is left so for now: she was stopped, or couldn't go on; she will, later; or it is kept nowhere but here. */
export type Rests = 'unfinished' | 'later' | 'unsaved'

/** What is said of something by its name while it is put away: she is still at it, or it is there and wasn't seen yet. */
export interface News {
  says: string
  isReady: boolean
}

/** What can be named of something she made, and where that is on the page: as she says it she is there. */
export interface Named {
  says: string
  at: Where
}

/** Something she made, as the stage and what is beside it have it. */
export interface Thing {
  readonly id: string
  readonly name: string
  readonly el: HTMLElement
  /** How wide it is where there is room for all of it. */
  readonly wide: number
  readonly made: Date
  /** Which side of a card it could be; nothing where it is no side of any. */
  readonly side?: 'letter' | 'picture'
  readonly versions: readonly Version<unknown>[]
  /** Which of them is seen. */
  readonly at: number
  /** What changed since the one before is seen. */
  readonly compares: boolean
  /** Whether that can be seen of it. */
  readonly comparable: boolean
  /** What to do with it by hand, said beside it; null where there is nothing to say. */
  readonly how: string | null
  show: (at: number) => void
  compare: (on: boolean) => void
  /** Another version of it is kept, as it is now. */
  keep: (by: Who, what: string) => void
  /** The version that is seen becomes the last one. */
  goBack: () => void
  /** The last version goes, as if it had never been. */
  undo: () => void
  /** It is open to be changed by hand, or not. */
  open: (on: boolean) => void
  copy: () => Promise<void>
  save: () => void
  /** On what paper it is, and in what letters; null for what has its own. */
  readonly look: Look | null
  wears: (look: Look) => void
  readonly rests: Rests | null
  stays: (rests: Rests | null) => void
  /** Drawn at every frame, for what lives. */
  draw?: (dt: number) => void
  /** All of it is seen at once, in its own shape: where there is less room it is smaller, and it isn’t rolled. */
  readonly keepsShape?: boolean
  /** It is the person’s, and no artifact: their notes, their taste, a picture they brought. */
  readonly own?: boolean
  /** It is a place, and nothing that was made: it has all the room there is, and no versions, and nothing to take away with one. */
  readonly isPlace?: boolean
  readonly news?: News | null
  /** Where she is on it while she is at it; null while she isn't. */
  readonly herAt?: Point | null
  /** What of it she may speak of; where it doesn't say, it is told from what it has on it. */
  readonly canName?: () => readonly Named[]
  /** Where it came onto the page, for what wasn’t made there. */
  readonly cameFrom?: Point | null
}
