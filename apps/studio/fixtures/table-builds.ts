// The toy, in the evening at the table (table-story.ts): painted three ways, built from the one that is chosen, tried and put right, and then used
// and changed as she is told. Every step of it can break off and be gone on with.
import { adds, asks, glad, hers, herTo, note, opens, removes, rest } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import { wayOf } from '../src/next/self/things/ways.ts'
import { ONBOARD } from './gears/figure.ts'
import { pause, stopper, tale, tells, writes, type Going } from './self-act.ts'
import { begins, breaks, breaksOff, keptSafe, slowly, type Making } from './self-fails.ts'
import {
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
  if (!keptSafe(TOY, () => rest())) return
  glad()
  note('Built the toy, and trimmed its teeth so that it turns')
  await tells('z9', a, { turns: () => herTo(on(figure, 'big')) })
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
export async function changesToy(a: Going): Promise<void> {
  const works = makesToy()
  opens('toy')
  if (tale.unchanged) return cantChange()
  await tells('z10', a, {
    red: () => {
      herTo(on(gears.toy, 'small'))
      works.isMadeOf('red')
    },
  })
  works.isMadeOf('red')
  if (!isTurning()) {
    works.uses('speed', works.amount('speed'))
    gears.toy.drives = works.amount('speed')
    works.going('turn', true)
  }
  hers('write', 'is turning it faster', { at: () => works.knob('speed') })
  await moves('speed', 2, 1000, a)
  await pause(900, a)
  works.keep('sophia', 'The small one is red, and it goes faster')
  note('Made the small one red, and turned the speed up to 2 turns a second')
}
function cantChange(): void {
  tale.unchanged = false
  note('Couldn’t change the toy: the service she makes it with didn’t answer', 'no')
  hers('stuck', 'couldn’t change it', {
    short: 'It’s just as it was.',
    why: 'The service she makes it with didn’t answer.',
    acts: [{ label: 'Try again', run: follows('y5', changesToy) }, quietly('Leave it', rest)],
  })
}
