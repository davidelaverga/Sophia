// What is on the table in that evening (table-story.ts), each made once and found again by its name; and the two gears on them, turned by hand.
import { adds, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { Brought } from '../src/next/self/things/brought.ts'
import { Explains } from '../src/next/self/things/explains.ts'
import type { Figure } from '../src/next/self/things/figure.ts'
import { Letter } from '../src/next/self/things/letter.ts'
import { Ready } from '../src/next/self/things/ready.ts'
import { Report } from '../src/next/self/things/report.ts'
import { Tries } from '../src/next/self/things/tries.ts'
import { Ways, type WayContent } from '../src/next/self/things/ways.ts'
import { Weekend } from '../src/next/self/things/weekend.ts'
import { Works, type Control } from '../src/next/self/things/works.ts'
import { DRAWN, Gears, LYING, ONBOARD } from './gears/figure.ts'
import { lookFrom } from './gears/finish.ts'
import { byHand, countOf } from './table-hands.ts'
import { lookLine, toy, toyIs } from './table-toy.ts'
import {
  FIRST,
  FROM,
  LARGE,
  LAST,
  LETTER,
  PAGES,
  PARTS,
  readyWith,
  REPORT,
  SMALL,
  THREE,
  WEEK,
  type PartId,
} from './table-content.ts'

/** By its kind, whoever made it. */
function made<T>(id: string, kind: new (...args: never[]) => T): T | null {
  const thing: unknown = thingOf(id)
  return thing instanceof kind ? thing : null
}
export const pageNow = (): Explains | null => made('gears', Explains)
export const lessonNow = (): Tries | null => made('turns', Tries)
export const waysNow = (): Ways | null => made('ways', Ways)
export const toyNow = (): Works | null => made('toy', Works)
export const reportNow = (): Report | null => made('paint', Report)
export const letterNow = (): Letter | null => made('letter', Letter)
export const weekNow = (): Weekend | null => made('week', Weekend)
/** The last picture that was brought. */
export const broughtNow = (): Brought | null =>
  now().things.findLast((one): one is Brought => one instanceof Brought) ?? null
export const readyNow = (): Ready | null => made('ready', Ready)

export const gears = {
  page: new Gears('drawn', DRAWN, { says: 'Two gears, a small one and a big one, that touch' }),
  lesson: new Gears('clay', LYING, { says: 'The two gears, solid, to be turned' }),
  toy: new Gears('wood', ONBOARD, { says: 'The toy: two gears on a wooden board' }),
}

/** The gears, and what is read off them, at every frame. */
const seen = (figure: Gears, reads: () => void): Figure => ({
  el: figure.el,
  draw: (dt) => {
    figure.draw(dt)
    reads()
  },
})

export function makesPage(onPart: (id: PartId) => void): Explains {
  const is = pageNow()
  if (is) return is
  const figure = gears.page
  const reads = () => {
    const page = pageNow()
    if (page?.part === 'push') {
      const { small, big } = figure.turning.turns
      page.says(SMALL, countOf(small))
      page.says(LARGE, countOf(big))
    } else if (page?.part === 'three') {
      page.says(FIRST, countOf(figure.turning.turns.small))
      page.says(LAST, countOf(figure.turning.turns.small))
    } else {
      const times = `${String(Math.round((24 / figure.turning.teeth) * 10) / 10)}×`
      page?.says('Slower', times)
      page?.says('Stronger', times)
    }
  }
  const about = { id: 'gears', name: 'How gears turn', file: 'How gears turn.txt' }
  const parts = { parts: PARTS, page: PAGES.push, from: FROM }
  const onAny = (id: string) => {
    const part = [...PARTS, THREE].find((one) => one.id === id)?.id
    if (part) onPart(part)
  }
  const page = new Explains(space, { ...about, ...parts, figure: seen(figure, reads), onPart: onAny })
  byHand(figure, page.piece('figure'))
  adds(page)
  return page
}

export function makesLesson(): Tries {
  const is = lessonNow()
  if (is) return is
  const figure = gears.lesson
  const reads = () => {
    lessonNow()?.says(SMALL, countOf(figure.turning.turns.small))
    if (counts.isTold) lessonNow()?.says(LARGE, countOf(figure.turning.turns.big))
  }
  const lesson = new Tries(space, {
    id: 'turns',
    name: 'What you tried',
    file: 'What you tried.txt',
    figure: seen(figure, reads),
    reads: [
      { name: SMALL, is: '0 turns' },
      { name: LARGE, is: '?' },
    ],
    how: 'Turn either of them by hand.',
  })
  byHand(figure, figure.el)
  adds(lesson)
  return lesson
}
/** Whether what the big one does is told yet: it is what is guessed. */
export const counts = { isTold: false }

export const WAYS = [
  { id: 'wood', name: 'Wood', says: 'Heavy, warm, for years' },
  { id: 'card', name: 'Card', says: 'Cut tonight, with scissors' },
  { id: 'clear', name: 'Clear', says: 'The light comes through' },
] as const
export type WayId = (typeof WAYS)[number]['id']
/** Each way with a picture of its own, painted or not yet. */
export function waysPainted(painted: number): readonly (WayContent & { id: WayId; gears: Gears })[] {
  return WAYS.map(({ id, name, says: line }) => {
    const figure = new Gears(id, ONBOARD, { teeth: toy.teeth, says: `The toy in ${name.toLowerCase()}` })
    figure.painted = painted
    return { id, name, says: line, figure, gears: figure }
  })
}
export function makesWays(takes: (id: WayId) => void): Ways {
  const is = waysNow()
  if (is) return is
  const goes = (id: string) => {
    const way = WAYS.find((one) => one.id === id)
    if (way) takes(way.id)
  }
  const about = { id: 'ways', name: 'Three ways', file: 'Three ways.txt' }
  const painted = waysPainted(1)
  const ways = new Ways(space, {
    ...about,
    is: {
      ways: painted.map(({ id, name, says: line }) => ({ id, name, says: line, picture: null, failed: null })),
      taken: null,
    },
    figure: (id) => painted.find((one) => one.id === id)?.figure ?? null,
    takes: goes,
  })
  adds(ways)
  return ways
}

const runs = (on: boolean): void => {
  gears.toy.turning.drives = on ? (toyNow()?.amount('speed') ?? 1) : null
  toyNow()?.going('turn', on)
}
export const turnsOn = (): void => runs(true)
export const isTurning = (): boolean => gears.toy.turning.drives !== null
export const TEETH = [6, 8, 10, 12] as const
export const SLOW = 0.6
const CONTROLS: readonly Control[] = [
  { id: 'turn', kind: 'do', name: 'Turn it', ends: 'Stop it' },
  {
    id: 'speed',
    kind: 'value',
    name: 'Speed',
    min: 0.2,
    max: 3,
    step: 0.1,
    start: SLOW,
    says: (value) => `${String(value)} ${value === 1 ? 'turn' : 'turns'} a second`,
  },
  { id: 'teeth', kind: 'choice', name: 'Teeth', options: TEETH, start: 10 },
  { id: 'again', kind: 'do', name: 'Start again' },
]
export function doesToy(id: string): void {
  if (id === 'turn') return runs(!isTurning())
  runs(false)
  gears.toy.turning.speed = 0
  gears.toy.turning.counts()
  toyNow()?.uses('speed', SLOW)
}
export function makesToy(): Works {
  const is = toyNow()
  if (is) return is
  const figure = gears.toy
  figure.turning.hasTeeth(toy.teeth, true)
  const works = new Works(space, {
    id: 'toy',
    name: 'The toy',
    file: 'The toy.txt',
    figure: seen(figure, () => undefined),
    finish: lookLine(),
    controls: CONTROLS.map((one) => (one.id === 'teeth' && one.kind === 'choice' ? { ...one, start: toy.teeth } : one)),
    onValue: (id, value) => {
      if (id === 'speed' && isTurning()) figure.turning.drives = value
      if (id !== 'teeth') return
      figure.turning.hasTeeth(value)
      toyIs({ teeth: value })
    },
    onDo: doesToy,
    onFinish: (line) => {
      toyIs({ look: lookFrom(line) })
      figure.isMadeOf(line)
    },
  })
  byHand(figure, works.picture)
  adds(works)
  return works
}

export function makesReport(): Report {
  const report = reportNow() ?? new Report(space, REPORT)
  if (!reportNow()) adds(report)
  return report
}
export function makesLetter(): Letter {
  const is = letterNow()
  if (is) return is
  const letter = new Letter(space, LETTER)
  // The toy as it is now, at the head of it.
  const picture = new Gears(lookLine(), { ...ONBOARD, wide: 8.7, fits: 0 }, { teeth: toy.teeth, says: 'The toy' })
  const head = document.createElement('div')
  head.className = 'self-figure'
  head.append(picture.el)
  letter.el.prepend(head)
  const drawn = letter.draw.bind(letter)
  letter.draw = (dt) => {
    picture.isMadeOf(lookLine())
    picture.turning.hasTeeth(toy.teeth)
    picture.draw(dt)
    drawn(dt)
  }
  adds(letter)
  return letter
}
export function makesWeek(): Weekend {
  const week = weekNow() ?? new Weekend(space, WEEK)
  if (!weekNow()) adds(week)
  return week
}
export function makesReady(): Ready {
  const ready = readyNow() ?? new Ready(space, readyWith(toy))
  if (!readyNow()) adds(ready)
  return ready
}
export const isOpen = (id: string): boolean => now().open === id || now().also === id
