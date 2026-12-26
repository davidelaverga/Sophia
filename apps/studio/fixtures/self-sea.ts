// The picture of the sea, in the simulated evening (self-story.ts): painted from its sky down, with an hour that can be moved; and, let go on
// the letter, the other side of a card.
import { adds, asks, hers, note, opens, removes, rest, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { set } from '../src/next/self/store.ts'
import { Sea } from '../src/next/self/things/sea.ts'
import { act, by, pause, stopper, tells, type Going } from './self-act.ts'
import { SEA } from './self-content.ts'
import { letterNow } from './self-letter.ts'
import { goesOn } from './self-next.ts'

/** The picture, by itself or on the card. */
export const seaNow = (): Sea | null => {
  const thing = thingOf('sea')
  return thing instanceof Sea ? thing : (letterNow()?.sea ?? null)
}
export const offersSea = act(async (a) => {
  if (seaNow()) return rest()
  await pause(700, a)
  await tells(letterNow() ? 's7' : 's7b', a)
  asks([
    { label: 'Yes, paint it', run: paintsSea },
    { label: 'No, thanks', run: () => goesOn.keep() },
  ])
})

/** What of it she is at, and how far down it that is. */
const PARTS = [
  { name: 'the sky', down: 0.25 },
  { name: 'the sun', down: 0.4 },
  { name: 'the hills', down: 0.5 },
  { name: 'the water', down: 0.68 },
  { name: 'the town', down: 0.45 },
  { name: 'the two of you', down: 0.88 },
] as const
const partAt = (laid: number) => Math.min(PARTS.length - 1, Math.floor(laid * PARTS.length))
const brush = (sea: Sea) => () => {
  const r = sea.picture.getBoundingClientRect()
  const along = (sea.laid * PARTS.length) % 1
  return { x: r.left + r.width * along, y: r.top + r.height * (PARTS[partAt(sea.laid)]?.down ?? 0) }
}
async function paints(sea: Sea, a: Going) {
  const acts = [
    { label: 'Go on', run: act((b) => paints(sea, b)) },
    { label: 'Leave it', quiet: true, run: rest },
  ]
  const stop = stopper('the picture', 'What’s painted is kept, but it isn’t finished.', acts)
  for (let at = -1; sea.laid < 1; sea.lays(0.0062)) {
    const part = partAt(sea.laid)
    if (part !== at) {
      at = part
      hers('write', `is painting ${PARTS[part]?.name ?? ''}`, { timed: true, acts: [stop], at: brush(sea) })
    }
    await pause(24, a)
  }
  sea.keep('sophia', 'The bay of Port Alba')
  note('Painted the bay')
  await tells('s8', a, { sun: () => sea.glints(), hour: () => sea.sways() })
  rest()
  await pause(letterNow() ? 3600 : 5200, a)
  if (letterNow()) offersCard()
  else goesOn.keep()
}
export const paintsSea = act(async (a) => {
  const sea = new Sea(space, SEA)
  adds(sea)
  opens('sea')
  await paints(sea, a)
})

/* ── Two things made one: the picture and the letter are the two sides of a card ── */
const offersCard = act(async (a) => {
  await tells('s12', a)
  asks([
    { label: 'Yes, put it on', run: joinsCard },
    { label: 'Keep them apart', run: () => goesOn.keep() },
  ])
})
export const joinsCard = act(async (a) => {
  const [letter, sea] = [letterNow(), thingOf('sea')]
  if (!letter || !(sea instanceof Sea)) return rest()
  opens('letter')
  hers('write', 'is putting the picture on the letter', { timed: true, at: by(sea.picture, -40) })
  set({ lands: 'sea' })
  await pause(760, a).finally(() => set({ lands: null }))
  removes('sea')
  opens('letter')
  letter.join(sea)
  letter.keep('sophia', 'Made a card: the picture and the letter')
  note('Put the picture on the letter: it’s a card with two sides')
  await tells('s13', a, { sides: () => letter.peeks(), turn: () => letter.peeks() })
  rest()
  await pause(4200, a)
  goesOn.keep()
})
