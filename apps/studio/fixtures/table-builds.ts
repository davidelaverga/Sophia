// The toy, in the evening at the table (table-story.ts): painted three ways, built from the one that is chosen, tried and put right, and then used
// and changed as she is told. Every step of it can break off and be gone on with.
import { adds, asks, glad, hers, herTo, note, opens, removes, rest } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import { wayOf } from '../src/next/self/things/ways.ts'
import { ONBOARD } from './gears/figure.ts'
import { pause, stopper, tale, tells, writes, type Going } from './self-act.ts'
import { begins, breaks, breaksOff, keptSafe, slowly, type Making } from './self-fails.ts'
import { LINES } from './self-lines.ts'
import { takenFrom } from './table-brings.ts'
import {
  broughtNow,
  gears,
  isTurning,
  makesToy,
  makesWays,
  toy,
  toyNow,
  waysNow,
  waysPainted,
  WAYS,
  type WayId,
} from './table-made.ts'
import { follows, on, quietly, untilIs } from './table-talk.ts'
import { looksUp } from './table-looks.ts'

/* ── Three ways it could look ── */
const wayId = (id: WayId) => `as-${id}`
export async function showsWays(a: Going): Promise<void> {
  if (!(await begins({ what: 'the pictures', goesOn: follows('y3', showsWays) }, a))) return
  for (const { id } of WAYS) removes(wayId(id))
  const ways = waysPainted(0)
  const from = now().open
  for (const way of ways) adds(wayOf(wayId(way.id), way))
  const ids = ways.map(({ id }) => wayId(id))
  set({
    picks: ids,
    leads: ids[0] ?? null,
    open: null,
    also: null,
    choices: [],
    heirs: from === null ? {} : Object.fromEntries(ids.map((id) => [id, from])),
  })
  hers('write', 'is drawing them')
  await pause(700, a)
  const paints = (id: WayId) => () => {
    const way = ways.find((one) => one.id === id)
    if (!way || way.gears.painted > 0) return
    set({ leads: wayId(id) })
    way.gears.comes('painted', 1, 1.7)
    herTo(on(way.gears, 'brush'))
  }
  await tells('z6', a, { wood: paints('wood'), card: paints('card'), clear: paints('clear') })
  for (const { id, gears: one } of ways) {
    paints(id)()
    await untilIs(() => one.painted === 1, a, 2400)
  }
  note('Painted three ways it could look: wood, card and clear')
  set({ leads: wayId('wood') })
  asks(ways.map(({ id, name }) => ({ label: name, equal: true, run: follows('y4', builds(id)) })))
}

/* ── It is built, tried, put right, and works ── */
const PIECES = [
  { says: 'is cutting the board', to: 0.22, at: 'board', s: 0.8 },
  { says: 'is setting the pegs', to: 0.42, at: 'big', s: 0.7 },
  { says: 'is putting on the big gear', to: 0.7, at: 'big', s: 0.9 },
  { says: 'is putting on the small one', to: 1, at: 'small', s: 0.9 },
] as const
const TOY: Making = {
  id: 'toy',
  what: 'the toy',
  kept: 'What’s there is kept.',
  goesOn: () => follows('y4', assembles)(),
  at: () => gears.toy.at('small'),
  finishes: () => {
    gears.toy.built = 1
    gears.toy.cutWider(false)
    toyNow()?.ready(true)
    toyNow()?.keep('sophia', 'As you chose it')
    glad()
  },
}
export const builds = (way: WayId) => async (a: Going) => {
  if (toyNow()) return remakes(way, a)
  if (!(await begins({ what: 'the toy', goesOn: follows('y4', builds(way)) }, a))) return
  toy.finish = way
  const ways = makesWays((id) => follows('y4', builds(id))())
  ways.takes(way)
  ways.keep('sophia', 'Three ways it could look')
  makesToy()
  const figure = gears.toy
  figure.isMadeOf(way, true)
  figure.goes(ONBOARD, true)
  figure.built = 1
  set({ picks: [], leads: null, choices: [], heirs: { toy: wayId(way) } })
  opens('toy')
  setTimeout(() => {
    for (const { id } of WAYS) removes(wayId(id))
  }, 700)
  figure.comes('built', 0.1, 1.3)
  await tells('z7', a, { paint: looksUp })
  await assembles(a)
}
export async function assembles(a: Going): Promise<void> {
  const figure = gears.toy
  const works = makesToy()
  works.stays(null)
  opens('toy')
  const stop = stopper(
    'the toy',
    'What’s there is kept.',
    [{ label: 'Go on', run: follows('y4', assembles) }, quietly('Leave it', rest)],
    () => works.stays('unfinished'),
  )
  const waits = slowly('the toy', 'is building the toy')
  for (const { says, to, at, s } of PIECES) {
    if (figure.built >= to) continue
    hers('write', says, { acts: [stop], at: on(figure, at) })
    figure.comes('built', to, s)
    await waits(a, s * 1000 + 160)
    if (breaks() && to > 0.5) return breaksOff(TOY)
  }
  figure.cutWider(true)
  hers('check', 'is trying it', { at: on(figure, 'meets') })
  figure.drives = 0.6
  await pause(1300, a)
  note('Tried it: the teeth were too wide, and it stuck', 'no')
  await tells('z8', a, {
    sticks: () => herTo(on(figure, 'meets')),
    trimming: () => {
      figure.drives = null
      figure.cutWider(false)
    },
  })
  figure.cutWider(false)
  figure.drives = works.amount('speed')
  works.going('turn', true)
  works.ready(true)
  works.keep('sophia', 'As you chose it')
  if (keptSafe(TOY, follows('y4', showsToy))) await showsToy(a)
}
async function showsToy(a: Going): Promise<void> {
  glad()
  note('Built the toy, and trimmed its teeth so that it turns')
  await tells('z9', a, { turns: () => herTo(on(gears.toy, 'big')) })
}
/** Another of the ways is taken for the one there is: another version of it, and what was before is kept. */
async function remakes(way: WayId, a: Going): Promise<void> {
  const works = makesToy()
  waysNow()?.takes(way)
  opens('toy')
  set({ picks: [], leads: null })
  hers('write', `is making it in ${WAYS.find(({ id }) => id === way)?.name.toLowerCase() ?? way}`, {
    at: on(gears.toy, 'big'),
  })
  await pause(500, a)
  works.isMadeOf(way)
  await pause(1400, a)
  works.keep('sophia', `In ${way}`)
  note(`Made the toy in ${way}`)
  await writes('Here it is. The one before is kept too.', a)
}

/* ── It is changed, and used by her ── */
/** She moves it there, and it does so as it goes. */
async function moves(id: string, to: number, ms: number, a: Going): Promise<void> {
  const works = makesToy()
  const from = works.amount(id)
  herTo(() => works.knob(id))
  await pause(620, a)
  for (let gone = 0; gone < ms; gone += 32) {
    const k = gone / ms
    works.uses(id, Math.round((from + (to - from) * k * k * (3 - 2 * k)) * 10) / 10)
    await pause(32, a)
  }
  works.uses(id, to)
}
/** What of it is asked: its colour, how fast it goes, or both. */
const SPEEDS = [
  { is: /fast|quick/iu, to: 2, says: 'is turning it faster' },
  { is: /slow/iu, to: 0.4, says: 'is turning it slower' },
] as const
const turnsOn = (): void => {
  const works = makesToy()
  gears.toy.drives = works.amount('speed')
  works.going('turn', true)
}
async function turnsAt({ to, says }: (typeof SPEEDS)[number], a: Going): Promise<void> {
  const works = makesToy()
  if (!isTurning()) turnsOn()
  hers('write', says, { at: () => works.knob('speed') })
  await moves('speed', to, 1000, a)
  await pause(900, a)
}
const middle = () => {
  const r = broughtNow()?.picture.getBoundingClientRect()
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
}
/** Like what was brought: its colour is taken from there, and is on the small one. */
async function takesColour(a: Going, isSaid: boolean): Promise<string | null> {
  const works = makesToy()
  hers('check', 'is looking at your picture', { at: middle })
  const taken = await takenFrom()
  await pause(700, a)
  if (!taken) {
    await writes('I can’t tell which colour you mean. Which one is it?', a)
    return null
  }
  herTo(taken.at)
  const dyes = () => {
    herTo(on(gears.toy, 'small'))
    works.isMadeOf(taken.color)
  }
  await pause(500, a)
  if (isSaid) await tells('z10', a, { red: () => herTo(taken.at), kite: dyes })
  dyes()
  await pause(isSaid ? 500 : 1300, a)
  opens('toy')
  return `the small one is the colour of ${broughtNow()?.name ?? 'the picture'}`
}
async function reds(a: Going): Promise<string> {
  hers('write', 'is painting it red', { at: on(gears.toy, 'small') })
  makesToy().isMadeOf('red')
  await pause(1300, a)
  return 'the small one is red'
}
export async function changesToy(a: Going, said: string = LINES.y5.text): Promise<void> {
  const works = makesToy()
  opens('toy')
  if (tale.unchanged) return cantChange(said)
  const speed = SPEEDS.find(({ is }) => is.test(said))
  const what: string[] = []
  if (/kite|like (?:it|this|that)|colou?r of|picture/iu.test(said)) {
    const is = await takesColour(a, speed !== undefined)
    if (is === null) return
    what.push(is)
  } else if (/\bred\b/iu.test(said)) what.push(await reds(a))
  if (speed) {
    await turnsAt(speed, a)
    what.push(`it goes ${speed.to > 1 ? 'faster' : 'slower'}`)
  }
  const done = what.join(', and ')
  works.keep('sophia', done.charAt(0).toUpperCase() + done.slice(1))
  note(`Changed the toy: ${done}`)
}
function cantChange(said: string): void {
  tale.unchanged = false
  note('Couldn’t change the toy: the service she makes it with didn’t answer', 'no')
  hers('stuck', 'couldn’t change it', {
    short: 'It’s just as it was.',
    why: 'The service she makes it with didn’t answer.',
    acts: [{ label: 'Try again', run: follows('y5', (b) => changesToy(b, said)) }, quietly('Leave it', rest)],
  })
}
