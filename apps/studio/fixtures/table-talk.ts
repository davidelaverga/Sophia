// What the parts of the evening at the table have in common (table-story.ts): which of its lines were followed, how something asked for by hand goes
// on into the talk, and how one picture of the two gears becomes the next.
import { hers, opens, rest } from '../src/next/self/acts.ts'
import { now, set, type Act as Choice } from '../src/next/self/store.ts'
import type { Where } from '../src/next/self/types.ts'
import type { Gears } from './gears/figure.ts'
import { act, pause, type Going } from './self-act.ts'
import type { LineId } from './self-lines.ts'

export type Part = (a: Going, said: string) => Promise<void>
/** The lines of the evening that were followed. */
export const went = new Set<LineId>()
export const quietly = (label: string, run: () => void): Choice => ({ label, quiet: true, run })
export const on =
  (figure: Gears, what: Parameters<Gears['at']>[0]): Where =>
  () =>
    figure.at(what)

/** Until something is so, or for as long as that. */
export async function untilIs(is: () => boolean, a: Going, most = Infinity): Promise<boolean> {
  for (let gone = 0; !is(); gone += 80) {
    if (gone > most) return false
    await pause(80, a)
  }
  return true
}

/** How the talk goes on, and what is said between two parts: told by the story, so that no part reads another in a circle. */
type Runs = (a: Going) => Promise<void>
export const talk: {
  goesOn: Runs
  between: Runs
  /** What she was at as something else was asked for: she goes on with it by herself after that. */
  left: { what: string; goesOn: Runs } | null
} = {
  goesOn: () => Promise.resolve(),
  between: () => Promise.resolve(),
  left: null,
}
/** It broke off, or it can't be: what can be done is said, and nothing else goes on meanwhile. */
export const isHeld = (): boolean => now().her?.is === 'stuck' || now().her?.is === 'stopped'
/** One part is over: the talk goes on where there is one, and what was asked is waited for. */
export async function after(a: Going): Promise<void> {
  if (isHeld()) return
  await talk.between(a)
  const { left } = talk
  if (left && now().choices.length === 0) {
    talk.left = null
    // What was asked for is looked at first.
    await pause(1800, a)
    hers('write', `is going on with ${left.what}`)
    await pause(700, a)
    await left.goesOn(a)
    if (isHeld()) return
  }
  if (now().talks) return talk.goesOn(a)
  if (now().choices.length === 0) rest()
}
/** Asked for by hand: it is done as if it was said, and the talk goes on from there. */
export const follows = (says: LineId, run: (a: Going) => Promise<void>): (() => void) =>
  act(async (a) => {
    went.add(says)
    await run(a)
    await after(a)
  })

/** One that goes on from another that is seen: it is there first exactly as that is, and what that was on goes without it. */
export async function goesOnFrom(
  { id, figure }: { id: string; figure: Gears },
  from: { id: string; figure: Gears } | null,
  a: Going,
): Promise<void> {
  const isSeen = from !== null && now().open === from.id
  set({ heirs: from ? { [id]: from.id } : {} })
  figure.el.style.opacity = isSeen ? '0' : ''
  opens(id)
  if (!isSeen) return
  await pause(40, a).finally(() => {
    // Drawn there before it is seen: it is never seen as anything else first.
    figure.isMadeOf('drawn', true)
    figure.matches(from.figure)
    figure.el.style.opacity = ''
  })
  const goes = [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }]
  from.figure.el.animate(goes, { duration: 900 })
}
