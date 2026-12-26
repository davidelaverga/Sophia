// The picture of the sea, in the simulated evening (self-story.ts): painted from its sky down, with an hour that can be moved; and, let go on
// the letter, the other side of a card.
import { adds, asks, glad, hers, note, opens, removes, rest, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { set } from '../src/next/self/store.ts'
import { Sea } from '../src/next/self/things/sea.ts'
import { act, by, type Going, pause, stopper, tale, tells, withHer } from './self-act.ts'
import { SEA } from './self-content.ts'
import { letterNow } from './self-letter.ts'
import { begins, breaks, breaksOff, keptSafe, slowly, type Making } from './self-fails.ts'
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
const MAKING: Making = {
  id: 'sea',
  what: 'the picture',
  kept: 'What’s painted is kept.',
  goesOn: () => paintsSea(),
  at: () => {
    const sea = seaNow()
    return sea && brush(sea)()
  },
  finishes: () => {
    const sea = seaNow()
    sea?.lays(1)
    sea?.keep('sophia', 'The bay of Port Alba')
    glad()
  },
}
/** How much of it there is when it breaks off, and when it does once more. */
const BREAKS = { first: 0.52, again: 0.78 }
async function paints(sea: Sea, a: Going) {
  const acts = [
    { label: 'Go on', run: act((b) => paints(sea, b)) },
    { label: 'Leave it', quiet: true, run: rest },
  ]
  const stop = stopper('the picture', 'What’s painted is kept.', acts, () => sea.stays('unfinished'))
  const waits = slowly('the picture', 'is painting the picture')
  sea.stays(null)
  for (let at = -1; sea.laid < 1; sea.lays(0.0062)) {
    const part = partAt(sea.laid)
    if (part !== at) {
      at = part
      hers('write', `is painting ${PARTS[part]?.name ?? ''}`, { acts: [stop], at: brush(sea) })
    }
    await waits(a, 24)
    if (breaks() && sea.laid > (tale.stuck ? BREAKS.first : BREAKS.again)) return breaksOff(MAKING)
  }
  sea.keep('sophia', 'The bay of Port Alba')
  if (keptSafe(MAKING, () => showsSea())) showsSea()
}
const showsSea = act(async (a) => {
  const sea = seaNow()
  if (!sea) return rest()
  glad()
  note('Painted the bay')
  await tells('s8', a, { sun: () => sea.glints(), hour: () => sea.sways() })
  rest()
  await withHer(a)
  await pause(letterNow() ? 3600 : 5200, a)
  if (letterNow()) offersCard()
  else goesOn.keep()
})
export const paintsSea = act(async (a) => {
  const begun = seaNow()
  if (!begun && !(await begins(MAKING, a))) return
  const sea = begun ?? new Sea(space, SEA)
  if (!begun) adds(sea)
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
/** They couldn't be made one: each is where it was, and as it was. */
function unjoined(): void {
  tale.unjoined = false
  note('Couldn’t put the picture on the letter: the server didn’t answer', 'no')
  hers('stuck', 'couldn’t put them together', {
    short: 'Both are just as they were.',
    why: 'The server didn’t answer.',
    acts: [
      { label: 'Try again', run: () => joinsCard() },
      { label: 'Keep them apart', quiet: true, run: () => goesOn.keep() },
    ],
  })
}
export const joinsCard = act(async (a) => {
  const [letter, sea] = [letterNow(), thingOf('sea')]
  if (!letter || !(sea instanceof Sea)) return rest()
  opens('letter')
  hers('write', 'is putting the picture on the letter', { at: by(sea.picture, -40) })
  set({ lands: 'sea' })
  await pause(760, a).finally(() => set({ lands: null }))
  if (tale.unjoined) return unjoined()
  removes('sea')
  opens('letter')
  letter.join(sea)
  letter.keep('sophia', 'Made a card: the picture and the letter')
  note('Put the picture on the letter: it’s a card with two sides')
  glad()
  await tells('s13', a, { sides: () => letter.peeks(), turn: () => letter.peeks() })
  rest()
  await pause(4200, a)
  goesOn.keep()
})
