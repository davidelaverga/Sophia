// How Mara likes things, in the simulated evening (`fx=map,self=taste`): the first time Sophia makes something she shows it two ways and asks for one, and from
// then on she starts from there; and one that is changed by hand is asked about once, for it may be of that one alone. Nothing of it is kept
// beyond the page.
import { adds, asks, glad, note, opens, rest, thingOf } from '../src/next/self/acts.ts'
import { isSample, sampleOf } from '../src/next/self/samples.ts'
import { now, set } from '../src/next/self/store.ts'
import { isSame, knows, learns, lookOf, UNKNOWN, type Look } from '../src/next/self/taste.ts'
import type { Thing } from '../src/next/self/types.ts'
import { act, doing, isGoing, pause, stops, tells, until, type Going } from './self-act.ts'

/** Two that nobody takes one for the other. */
const WAYS: readonly { label: string; look: Look }[] = [
  { label: 'The white one', look: { paper: 'white', letters: 'plain' } },
  { label: 'The peach one', look: { paper: 'peach', letters: 'book' } },
]
/** One's taste is kept from here on; nothing of it is known. */
export const startTaste = (): void => set({ taste: UNKNOWN })
/** What she makes is on their paper from its first moment. */
export function dresses(thing: Thing): void {
  const { taste } = now()
  if (taste) thing.wears(lookOf(taste))
}

const LEAVES = 700
const drops = () => set({ things: now().things.filter(({ id }) => !isSample(id)) })
/** Shown two ways, out of the one there is; the one that is chosen is the one there is, and the other goes. */
export async function picks(of: Thing, what: string, a: Going): Promise<void> {
  const { taste } = now()
  if (!taste || knows(taste)) return
  const all = WAYS.map(({ look }, nth) => sampleOf(of, nth, look))
  const ids = all.map(({ id }) => id)
  for (const one of all) adds(one)
  set({ picks: ids, open: null, heirs: Object.fromEntries(ids.map((id) => [id, of.id])) })
  await tells('t1', a)
  const way: { chosen: number | null } = { chosen: null }
  await until(a, (go) => {
    const chooses = (nth: number | null) => () => {
      way.chosen = nth
      go()
    }
    asks([
      ...WAYS.map(({ label }, nth) => ({ label, equal: true, run: chooses(nth) })),
      { label: 'Either is fine', equal: true, run: chooses(null) },
    ])
  }).catch((stopped: unknown) => {
    // Something else was asked for: both go, and it is where what was made is, as it was.
    set({ picks: [], heirs: {} })
    setTimeout(drops, LEAVES)
    throw stopped
  })
  set({ picks: [] })
  const look = WAYS[way.chosen ?? 0]?.look
  if (look) of.wears(look)
  set({ heirs: { [of.id]: ids[way.chosen ?? 0] ?? '' } })
  opens(of.id)
  rest()
  // The one that was chosen is where it is by now; the other is still on its way out.
  set({ things: now().things.filter(({ id }) => id !== ids[way.chosen ?? 0]) })
  setTimeout(drops, LEAVES)
  if (way.chosen === null || !look) return note(`Either was fine: ${what} stays plain, and nothing is kept`)
  await pause(LEAVES, a)
  set({ taste: learns(now().taste ?? UNKNOWN, look, `You chose it for ${what}`) })
  note(`Sophia starts from ${what} next time, because you chose it`)
  glad()
  await tells('t2', a)
}

/** One changed by hand: once one is done with it, whether it is for new things too is asked, once for each way it was left. */
const WAITS = 2400
const asked = new Map<string, string>()
let waits: ReturnType<typeof setTimeout> | undefined
/** What is asked now is of that one, as it was then. */
let asking = false
const lookAs = ({ paper, letters }: Look) => `${paper} ${letters}`
export function dressed(id: string, what: string): void {
  clearTimeout(waits)
  // It is another by now: what she was asking isn't about it any more.
  if (asking) {
    asking = false
    stops()
    asked.delete(id)
    set({ choices: [] })
    rest()
  }
  waits = setTimeout(() => asksFor(id, what), WAITS)
}
function asksFor(id: string, what: string): void {
  const [look, { taste, choices, open }] = [thingOf(id)?.look, now()]
  // «This one» is the one that is seen.
  if (!look || !taste || open !== id || isSame(look, lookOf(taste)) || isGoing() || choices.length > 0) return
  if (asked.get(id) === lookAs(look)) return
  asked.set(id, lookAs(look))
  const done = (run: () => void) => () => {
    asking = false
    run()
  }
  doing(async (a) => {
    asking = true
    await tells('t3', a)
    asks([
      { label: 'Just this one', equal: true, run: done(rest) },
      { label: 'New things too', equal: true, run: done(always(id, what)) },
    ])
  })
}
/** As it is when it is pressed, and not as it was when she began to ask. */
const always = (id: string, what: string) =>
  act(async (a) => {
    const look = thingOf(id)?.look
    if (!look) return rest()
    set({ taste: learns(now().taste ?? UNKNOWN, look, `You chose it for ${what}`) })
    note(`Sophia starts from ${what} from now on`)
    glad()
    await tells('t2', a)
    rest()
  })
