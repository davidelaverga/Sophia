// The toy, in the evening at the table (table-story.ts): painted three ways, built from the one that is chosen, tried and put right, and then used
// and changed as she is told. Every step of it can break off and be gone on with.
import { adds, asks, glad, hers, herTo, note, opens, removes, rest } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import { wayOf } from '../src/next/self/things/ways.ts'
import { ONBOARD } from './gears/figure.ts'
import { pause, stopper, tells, writes, type Going } from './self-act.ts'
import { begins, breaks, breaksOff, keptSafe, slowly, type Making } from './self-fails.ts'
import { gears, makesToy, makesWays, toyNow, waysNow, waysPainted, WAYS, type WayId } from './table-made.ts'
import { makesIn } from './table-changes.ts'
import { lookLine, looks } from './table-toy.ts'
import { follows, on, quietly, talk, untilIs } from './table-talk.ts'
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
    gears.toy.turning.cutWider(false)
    toyNow()?.ready(true)
    toyNow()?.keep('sophia', 'As you chose it')
    glad()
  },
}
export const builds = (way: WayId) => async (a: Going) => {
  if (toyNow()?.versions.length) return remakes(way, a)
  if (!(await begins({ what: 'the toy', goesOn: follows('y4', builds(way)) }, a))) return
  looks({ base: way, small: null, big: null })
  const ways = makesWays((id) => follows('y4', builds(id))())
  ways.takes(way)
  ways.keep('sophia', 'Three ways it could look')
  makesToy()
  const figure = gears.toy
  figure.isMadeOf(lookLine(), true)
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
/** Something else was asked for as she built it: it is left as far as it came, and she goes on with it once that is over. */
export async function assembles(a: Going): Promise<void> {
  try {
    await putsTogether(a)
  } finally {
    const works = toyNow()
    if (a.over && works?.versions.length === 0 && !works.rests) {
      works.stays('unfinished')
      talk.left = { what: 'the toy', goesOn: assembles }
    }
  }
}
async function putsTogether(a: Going): Promise<void> {
  talk.left = null
  const figure = gears.toy
  const works = makesToy()
  works.stays(null)
  opens('toy')
  const stop = stopper(
    'the toy',
    'What’s there is kept.',
    [{ label: 'Go on', run: follows('y4', assembles) }, quietly('Leave it', rest)],
    () => {
      works.stays('unfinished')
      talk.left = null
    },
  )
  const waits = slowly('the toy', 'is building the toy')
  for (const { says, to, at, s } of PIECES) {
    if (figure.built >= to) continue
    hers('write', says, { acts: [stop], at: on(figure, at) })
    figure.comes('built', to, s)
    await waits(a, s * 1000 + 160)
    if (breaks() && to > 0.5) return breaksOff(TOY)
  }
  figure.turning.cutWider(true)
  hers('check', 'is trying it', { at: on(figure, 'meets') })
  figure.turning.drives = 0.6
  await pause(1300, a)
  note('Tried it: the teeth were too wide, and it stuck', 'no')
  await tells('z8', a, {
    sticks: () => herTo(on(figure, 'meets')),
    trimming: () => {
      figure.turning.drives = null
      figure.turning.cutWider(false)
    },
  })
  figure.turning.cutWider(false)
  figure.turning.drives = works.amount('speed')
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
  waysNow()?.takes(way)
  set({ picks: [], leads: null, choices: [] })
  await makesIn(way, a)
  await writes('Here it is. The one before is kept too.', a)
}

/** Two of them beside each other, both as they turn: that is what one compares. */
const LIKE: Readonly<Record<WayId, string>> = {
  wood: 'Wood lasts for years',
  card: 'card you can cut tonight',
  clear: 'the light comes through plastic',
}
export async function compares([one, other]: readonly [WayId, WayId], a: Going): Promise<void> {
  for (const { id } of WAYS) removes(wayId(id))
  const both = waysPainted(1).filter(({ id }) => id === one || id === other)
  both.sort((way) => (way.id === one ? -1 : 1))
  for (const way of both) {
    way.gears.turning.drives = 0.5
    adds(wayOf(wayId(way.id), way))
  }
  set({ picks: both.map(({ id }) => wayId(id)), leads: null, open: null, also: null, choices: [], heirs: {} })
  const text = `${LIKE[one]}, ${LIKE[other]}.`
  await writes(text.charAt(0).toUpperCase() + text.slice(1), a)
  asks(both.map(({ id, name }) => ({ label: name, equal: true, run: follows('y4', takes(id)) })))
}
/** That one is taken, whether there is a toy yet or not; the pictures of them go. */
const takes = (way: WayId) => async (a: Going) => {
  await builds(way)(a)
  setTimeout(() => {
    for (const { id } of WAYS) removes(wayId(id))
  }, 700)
}
