// How it goes wrong with what she makes in the simulated evening, the same whatever it is: she can't begin it, it breaks off, and again; it takes
// long; it can't be changed, kept or joined; there is no more of it today. What there is of it is never lost, and there is always a way on.
import { adds, asks, closes, hers, note, opens, removes, rest, thingOf } from '../src/next/self/acts.ts'
import { now, type Act } from '../src/next/self/store.ts'
import type { Where } from '../src/next/self/types.ts'
import { makes } from '../src/features/personal/face/making.ts'
import { pictureOf } from '../src/next/self/copies.ts'
import { doing, isGoing, pause, tale, writes, type Going } from './self-act.ts'

/** One of the things she makes, as she speaks of it. */
export interface Making {
  id: string
  /** «the letter» */
  what: string
  /** «What’s written is kept.» */
  kept: string
  goesOn: () => void
  /** Where she was at it, for what broke off is seen there. */
  at: Where
  /** Nobody sees her at it: it is there, whole. */
  finishes: () => void
}
const quiet = (label: string, run: () => void): Act => ({ label, quiet: true, run })

/** Whether she can begin: the day has so much of it, and what she makes it with has to answer. */
export async function begins({ what, goesOn }: Pick<Making, 'what' | 'goesOn'>, a: Going): Promise<boolean> {
  if (tale.spent) {
    note(`Couldn’t begin ${what}: no more can be made today`, 'no')
    hers('stopped', 'can’t make more today', { short: 'You can go on talking to her.', acts: [quiet('OK', rest)] })
    return false
  }
  if (!tale.noStart) return true
  hers('write', `is starting ${what}`)
  await pause(1600, a)
  tale.noStart = false
  note(`Couldn’t begin ${what}: the service she makes it with didn’t answer`, 'no')
  hers('stuck', `couldn’t start ${what}`, {
    short: 'Nothing you told her is lost.',
    why: 'The service she makes it with didn’t answer.',
    acts: [{ label: 'Try again', run: goesOn }, quiet('Not now', rest)],
  })
  return false
}

/** How many times each broke off. */
const broke = new Map<string, number>()
/** It breaks off here, where the page was asked to have it do so. */
export const breaks = (): boolean => tale.stuck || tale.stuckAgain
export function breaksOff(making: Making): void {
  const { id, what, kept, goesOn, at } = making
  const times = (broke.get(id) ?? 0) + 1
  broke.set(id, times)
  if (tale.stuck) tale.stuck = false
  else tale.stuckAgain = false
  thingOf(id)?.stays('unfinished')
  note(`${what} broke off halfway: the service she makes it with closed the connection`.replace(/^t/u, 'T'), 'no')
  const why = 'The service she makes it with closed the connection halfway.'
  if (times === 1)
    return hers('stuck', `couldn’t finish ${what}`, {
      short: kept,
      why,
      at,
      acts: [{ label: 'Go on from there', run: goesOn }, quiet('Leave it for now', leaves(what))],
    })
  // The same press that didn't help once isn't what is offered first.
  hers('stuck', `couldn’t finish ${what} this time either`, {
    short: kept,
    why,
    at,
    acts: [{ label: 'Finish it later', run: () => finishesLater(making) }, quiet('Try once more', goesOn)],
  })
}
const leaves = (what: string) => () => {
  note(`You left ${what} for now`)
  closes()
  rest()
}

const LATER = 9000
/** She goes on with it by herself once it can be, and says so when it is there: one doesn't have to come back to look. */
function finishesLater({ id, what, finishes }: Making): void {
  thingOf(id)?.stays('later')
  note(`She will finish ${what} later, and tell you`)
  closes()
  hers('rest', `will finish ${what} later`, { short: 'She’ll tell you when it’s ready.' })
  const name = thingOf(id)?.name ?? ''
  const picture = () => {
    const thing = thingOf(id)
    return thing ? pictureOf(thing) : null
  }
  makes({ name, is: 'making', says: `Sophia will finish ${what} later`, picture })
  const mine = now().her
  setTimeout(() => {
    if (now().her === mine) rest()
  }, LATER / 2)
  const tries = setInterval(() => {
    // Not over what goes on, or is asked.
    if (tale.offline || isGoing() || now().choices.length > 0) return
    clearInterval(tries)
    broke.delete(id)
    thingOf(id)?.stays(null)
    finishes()
    note(`Finished ${what}`)
    makes({ name, is: 'ready', says: 'It’s ready', picture })
    doing(async (a) => {
      await writes(`I’ve finished ${what}. Do you want to see it?`, a)
      asks([
        { label: 'Show me', run: () => shows(id) },
        { label: 'Not now', run: rest },
      ])
    })
  }, LATER)
}
const shows = (id: string) => {
  opens(id)
  rest()
}

/** So long at it, it is said to be long, and that one needn't wait. */
const LONG = 7000
export function slowly(what: string, does: string): (a: Going, ms: number) => Promise<void> {
  const from = performance.now()
  let said = false
  return async (a, ms) => {
    await pause(tale.slow ? ms * 9 : ms, a)
    const { her } = now()
    if (said || performance.now() - from < LONG || !tale.slow || her?.is !== 'write') return
    said = true
    hers('write', does.replace(/^is /u, 'is still '), { ...her, short: 'You can do something else meanwhile.' })
    note(`${what} takes longer than usual`.replace(/^t/u, 'T'))
  }
}

/** Whether it is kept beyond the page; where it isn't, it is said, and it goes no further. */
export function keptSafe(making: Pick<Making, 'id' | 'what'>, then: () => void): boolean {
  const thing = thingOf(making.id)
  if (!tale.unsaved) {
    thing?.stays(null)
    return true
  }
  tale.unsaved = false
  thing?.stays('unsaved')
  unsaved(making, then)
  return false
}
function unsaved({ id, what }: Pick<Making, 'id' | 'what'>, then: () => void): void {
  note(`Couldn’t save ${what}: the server didn’t answer`, 'no')
  const again = () => {
    thingOf(id)?.stays(null)
    note(`Saved ${what}`)
    then()
  }
  waiting.set(id, again)
  hers('stuck', `couldn’t save ${what}`, {
    short: 'It’s only on this page for now.',
    why: 'The server didn’t answer. If you close the page before it’s saved, it’s lost.',
    acts: [{ label: 'Save it again', run: again }],
  })
}
/** What was left to be saved, by what it is. */
const waiting = new Map<string, () => void>()
export const savesAgain = (id: string): void => waiting.get(id)?.()

/** It is thrown away, and for a while it can be had back. */
export function throwsAway(id: string, what: string): void {
  const thing = thingOf(id)
  if (!thing) return
  removes(id)
  note(`You threw ${what} away`)
  const back = () => {
    adds(thing)
    note(`You brought ${what} back`)
    opens(id)
    rest()
  }
  hers('rest', '', { name: `You threw ${what} away.`, acts: [quiet('Bring it back', back)] })
  const mine = now().her
  setTimeout(() => {
    if (now().her === mine) rest()
  }, LATER)
}
