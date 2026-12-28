// What is meant at the table (table-says.ts) is done there: by the same controls one has by hand, on the piece that is meant, one thing after the
// other. Where which of the two is meant can’t be told, both come up and it is asked; where it is nothing she can do, she says what she can.
import { asks, closes, hers, note, opens, rest, spreads } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import { doing, pause, points, writes, type Going } from './self-act.ts'
import { changesPart } from './self-letter.ts'
import { across, PARTS, THREE } from './table-content.ts'
import { builds, compares, showsWays } from './table-builds.ts'
import { explains, goesToPart, tries } from './table-explains.ts'
import { learns } from './table-link.ts'
import { tellsInes } from './table-goes.ts'
import { readies } from './table-ready.ts'
import { cuts, makesIn, paints, turnsAt } from './table-changes.ts'
import { tellsPaint } from './table-looks.ts'
import {
  broughtNow,
  doesToy,
  gears,
  isTurning,
  letterNow,
  TEETH,
  toyNow,
  turnsOn,
  waysNow,
  weekNow,
  pageNow,
} from './table-made.ts'
import { pointedNow } from './table-hands.ts'
import { follow, settles } from './table-knows.ts'
import { NOT_IN_PLAN, type There, type Want, type Which } from './table-says.ts'
import { after, quietly, type Part } from './table-talk.ts'
import { toy } from './table-toy.ts'

const last: { which: Which | null } = { which: null }
export const thereNow = (): There => ({
  open: now().open,
  has: now().things.map(({ id }) => (id.startsWith('brought') ? 'brought' : id)),
  pointed: pointedNow(),
  last: last.which,
  speed: toyNow()?.amount('speed') ?? 0.6,
  teeth: toy.teeth,
  look: { small: toy.look.small, big: toy.look.big },
  days: weekNow()?.dayNames,
})

/* ── Which one? ── */
/** Both of them come up in turn, and the one its button is on: it is chosen by what one sees. */
function asksWhich(run: (which: Which) => Part, a: Going): void {
  opens('toy')
  const choice = (label: string, which: Which) => ({
    label,
    equal: true,
    run: () => {
      gears.toy.points = null
      doing(async (b) => {
        await run(which)(b, '')
        await after(b)
      })
    },
  })
  asks([choice('The small one', 'small'), choice('The big one', 'big'), choice('Both', 'both')])
  void (async () => {
    for (const which of ['small', 'big'] as const) {
      gears.toy.points = which
      await pause(620, a)
    }
    gears.toy.points = null
  })().catch(() => undefined)
}

/* ── What is asked about it ── */
/** The day it is made, as it is in the week by now. */
function whenIs(): string {
  const block = weekNow()?.blocks.find(({ id }) => id === 'make')
  if (!block) return 'There’s no day for it yet.'
  const hour = `${String(Math.floor(block.from))}:${block.from % 1 === 0 ? '00' : '30'}`
  return `${dayOf(block.day)}, from ${hour}.`
}
const WHOLE = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
/** «Sat 9», as one says it. */
function dayOf(day: number): string {
  const [name = '', nth = ''] = (weekNow()?.dayNames[day] ?? '').split(' ')
  return `${WHOLE.find((one) => one.startsWith(name.slice(0, 3))) ?? 'That day'} the ${nth}th`
}
/** Those there are, where one is asked for that isn’t. */
function daysThere(): string {
  const all = (weekNow()?.dayNames ?? []).map((_, i) => dayOf(i))
  const final = all.at(-1) ?? ''
  return all.length > 5
    ? `It goes from ${all[0] ?? ''} to ${final}.`
    : `It has ${all.slice(0, -1).join(', ')} and ${final}.`
}
const clockOf = (hour: number) => `${String(Math.floor(hour))}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`
const TELLS: Readonly<Record<Extract<Want, { does: 'tell' }>['what'], () => string>> = {
  size: () =>
    `The big one is ${String(across(24))} millimetres across, and the small one ${String(across(toy.teeth))}. All of it fits on a page.`,
  stuck: () => 'The teeth were as wide as the gaps between them. They need a little room, so I trimmed them.',
  turns: () => {
    const times = Math.round((24 / toy.teeth) * 10) / 10
    return `The small one goes round ${times === 2 ? 'twice' : `${String(times)} times`} for each turn of the big one.`
  },
  print: () => 'Yes. Each sheet fits on an ordinary page: print them at their real size, and not fitted to it.',
  train: () => {
    const train = weekNow()?.blocks.find(({ id }) => id === 'train')
    const leaves = train?.from ?? 17.7
    return `On Friday the 15th, at ${clockOf(leaves)}. It gets in at ${clockOf(leaves + 2.3)}.`
  },
  long: () =>
    `About ${toy.teeth > 10 ? 'three and a half' : toy.teeth < 10 ? 'two and a half' : 'three'} hours to cut and sand them.`,
  cost: () => 'I haven’t looked up what anything costs.',
  teeth: () => `The big one has 24, and the small one ${String(toy.teeth)}.`,
  when: whenIs,
}

/** What each of them is about: with nothing open, that is what one sees as she says it. */
const ABOUT: Readonly<Record<keyof typeof TELLS, string>> = {
  size: 'toy',
  stuck: 'toy',
  turns: 'toy',
  print: 'toy',
  train: 'week',
  long: 'toy',
  cost: 'toy',
  teeth: 'toy',
  when: 'week',
}
/** It isn’t there yet: she says that, and can make it. */
interface Makes {
  is: string
  does: string
  run: Part
}
const MAKES: Readonly<Record<string, Makes>> = {
  toy: { is: 'There’s no toy yet.', does: 'Build it in wood', run: (a) => builds('wood')(a) },
  letter: { is: 'There’s no letter yet.', does: 'Write to Inés', run: tellsInes },
  week: { is: 'There’s no plan yet.', does: 'Find a day', run: tellsInes },
  ready: { is: 'There are no sheets yet.', does: 'Draw them', run: readies },
  ways: { is: 'There’s only one way so far.', does: 'Show me three', run: showsWays },
  gears: { is: 'I haven’t explained that yet.', does: 'Explain it', run: explains },
  turns: { is: 'There’s no lesson yet.', does: 'Let me try', run: tries },
}
async function missing(id: string, a: Going): Promise<void> {
  const makes = MAKES[id]
  if (!makes) {
    await writes(can(), a)
    return
  }
  await writes(makes.is, a)
  const run = () =>
    doing(async (b) => {
      await makes.run(b, '')
      await after(b)
    })
  asks([{ label: makes.does, run }, quietly('Not now', rest)])
}

/* ── One of them ── */
/** She uses it, and one sees by what: each control she moves is one that can be moved by hand. */
async function showsHow(a: Going): Promise<void> {
  opens('toy')
  if (!isTurning()) turnsOn()
  await turnsAt(1.4, a)
  await writes('You turn the small one, and the big one follows it, slower and stronger.', a)
  await turnsAt(0.6, a)
}
/** How it was is seen for a moment, and then how it is. */
async function saysChanged(a: Going): Promise<void> {
  const thing = now().things.find(({ id }) => id === now().open) ?? toyNow()
  const [at, is] = [thing?.versions.length ?? 0, thing?.versions.at(-1)]
  if (!thing || !is || at < 2) return writes('Nothing yet: it’s still as I made it.', a)
  opens(thing.id)
  thing.show(at - 2)
  hers('check', 'is showing you the one before')
  await pause(1500, a).finally(() => thing.show(at - 1))
  await writes(`${is.what}. That’s all that is different from the one before.`, a)
}
/** The first part of the subject one hasn’t been through. */
async function nextPart(a: Going): Promise<void> {
  const page = pageNow()
  if (!page) return explains(a)
  const { next } = page
  if (next === null) return writes('That was all of it. Ask me something about it, and it grows.', a)
  const part = [...PARTS, THREE].find(({ id }) => id === next)
  if (part) goesToPart(part.id)
}
type Kind = Want['does']
type Does = { [K in Kind]: (want: Extract<Want, { does: K }>, a: Going) => Promise<void> | void }
const needsToy = async (a: Going): Promise<void> => {
  if (!toyNow()?.versions.length) await builds('wood')(a)
}
async function movesBlock({ block, day, by, to }: Extract<Want, { does: 'move' }>, a: Going): Promise<void> {
  const week = weekNow()
  const is = week?.blocks.find(({ id }) => id === (block ?? 'make'))
  if (!week || !is) return
  opens('week')
  if (day === NOT_IN_PLAN) {
    await writes(`That day isn’t in this plan. ${daysThere()}`, a)
    return
  }
  hers('write', `is moving “${is.name}”`)
  points(week.blockEl(is.id), -14)
  await pause(600, a)
  // Whether it can go there is the week’s to say, and it says so itself.
  week.drop(is.id, day ?? is.day, to ?? is.from + by)
  await pause(900, a)
}
async function writesIt(how: 'warmer' | 'shorter', a: Going): Promise<void> {
  if (!letterNow()) return
  opens('letter')
  await pause(300, a)
  set({ part: now().part ?? 'toy' })
  changesPart(how)
}
const DOES: Does = {
  paint: async ({ which, colour }, a) => {
    await needsToy(a)
    if (which === null) return asksWhich((is) => (b) => paints([{ which: is, colour }], b), a)
    last.which = which
    await paints([{ which, colour }], a)
  },
  teeth: async ({ teeth }, a) => {
    await needsToy(a)
    const fits = TEETH.find((one) => one === teeth)
    if (fits) return cuts(fits, a)
    await writes('I can cut it with 6, 8, 10 or 12.', a)
    asks(
      TEETH.map((one) => ({
        label: String(one),
        equal: true,
        run: () =>
          doing(async (b) => {
            await cuts(one, b)
            await after(b)
          }),
      })),
    )
  },
  speed: async ({ to }, a) => {
    await needsToy(a)
    await turnsAt(to, a)
  },
  turn: async (_, a) => {
    await needsToy(a)
    opens('toy')
    if (!isTurning()) turnsOn()
  },
  stop: () => {
    if (isTurning()) doesToy('turn')
  },
  again: () => doesToy('again'),
  undo: async ({ by }, a) => {
    const thing = now().things.find(({ id }) => id === now().open)
    if (!thing || thing.at < 1) {
      await writes('There’s nothing before this to go back to.', a)
      return
    }
    thing.show(by === null ? 0 : Math.max(0, thing.at - by))
    thing.goBack()
    note(`Went back to an earlier version of ${thing.name.toLowerCase()}`)
    await pause(700, a)
  },
  show: async (_, a) => {
    await needsToy(a)
    await showsHow(a)
  },
  changed: (_, a) => saysChanged(a),
  learn: (_, a) => learns(a),
  next: (_, a) => nextPart(a),
  thanks: (_, a) => writes('You’re welcome.', a),
  hello: (_, a) => writes('I’m here.', a),
  close: () => closes(),
  all: () => spreads(),
  made: async ({ of }, a) => {
    if (!toyNow()?.versions.length) return builds(of)(a)
    waysNow()?.takes(of)
    await makesIn(of, a)
  },
  compare: ({ of }, a) => compares(of, a),
  open: async ({ id }, a) => {
    if (id === 'paint') return tellsPaint(a)
    opens(id === 'brought' ? (broughtNow()?.id ?? id) : id)
  },
  move: movesBlock,
  letter: ({ how }, a) => writesIt(how, a),
  tell: async ({ what }, a) => {
    const about = ABOUT[what]
    const isThere = now().things.some(({ id }) => id === about)
    if (!isThere) return missing(about, a)
    if (now().open === null) opens(about)
    await writes(TELLS[what](), a)
  },
  missing: ({ id }, a) => missing(id, a),
  dislike: async (_, a) => {
    await writes('What would you change?', a)
    asks([
      {
        label: 'Its colours',
        equal: true,
        run: () => doing((b) => writes('Tell me which one, and what colour. You can point at it.', b).then(rest)),
      },
      { label: 'What it’s made of', equal: true, run: () => doing((b) => compares(['wood', 'card'], b)) },
      { label: 'Go back one', equal: true, run: () => doing((b) => does([{ does: 'undo', by: 1 }], b).then(rest)) },
    ])
  },
}
const one = <K extends Kind>(kind: K, want: Extract<Want, { does: K }>, a: Going) => DOES[kind](want, a)
type Paints = Extract<Want, { does: 'paint' }>
const isPaint = (want: Want): want is Paints & { which: Which } => want.does === 'paint' && want.which !== null
/** What is painted at once is one change of it, and one more version. */
const together = (all: readonly Want[]): readonly (Want | readonly (Paints & { which: Which })[])[] => {
  const many = all.filter(isPaint)
  if (many.length < 2) return all
  return [many, ...all.filter((want) => !isPaint(want))]
}
/** One after the other; what follows from it is done once all of it is, and is said once. */
export async function does(all: readonly Want[], a: Going): Promise<void> {
  follow.quiet = true
  try {
    for (const want of together(all)) {
      if ('does' in want) await one(want.does, want, a)
      else {
        await needsToy(a)
        last.which = want.at(-1)?.which ?? null
        await paints(want, a)
      }
      if (now().choices.length > 0) return
    }
  } finally {
    follow.quiet = false
    const said = settles()
    if (said.length > 0) note(`The toy changed, so Sophia ${said.join(', and ')}`)
  }
  if (follow.last.length > 0) hers('rest', follow.last.join(', and '))
}
/** What she can do with what is there: she says that, where what was said is none of it. */
export function can(): string {
  const { open } = now()
  if (open === 'letter') return 'I can’t do that one yet. I can make the letter warmer or shorter.'
  if (open === 'week') return 'I can’t do that one yet. I can move anything here to another day or hour.'
  if (toyNow())
    return 'I can’t do that one yet. I can change its colours, its teeth and its speed, or make it in wood, card or clear plastic.'
  return 'I can’t do that one yet. Shall I explain how gears turn, or show you three ways it could look?'
}
