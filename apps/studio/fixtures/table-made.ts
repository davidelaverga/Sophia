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
import { Works } from '../src/next/self/things/works.ts'
import { DRAWN, Gears, LYING, ONBOARD } from './gears/figure.ts'
import { FROM, LARGE, LETTER, PAGES, PARTS, readyWith, REPORT, SMALL, WEEK, type PartId } from './table-content.ts'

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

/** What the evening knows of the toy: what Mara found out, chose and asked for goes on into all that comes after. */
export const toy = { teeth: 10, finish: 'wood' }

export const gears = {
  page: new Gears('drawn', DRAWN, { says: 'Two gears, a small one and a big one, that touch' }),
  lesson: new Gears('clay', LYING, { says: 'The two gears, solid, to be turned' }),
  toy: new Gears('wood', ONBOARD, { says: 'The toy: two gears on a wooden board' }),
}
const says = (n: number) => {
  const all = Math.round(Math.abs(n) * 10) / 10
  return `${String(all)} ${all === 1 ? 'turn' : 'turns'}`
}

const EIGHTH = Math.PI / 4
const KEYS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }
/** Turned by hand: the small one goes with the pointer round its middle, and goes on a little once it is let go. */
function turned(figure: Gears, el: HTMLElement): void {
  el.toggleAttribute('data-turns', true)
  el.tabIndex = 0
  el.role = 'slider'
  el.ariaLabel = 'Turn the small gear'
  el.ariaValueText = says(0)
  el.addEventListener('keydown', (e) => {
    const by = KEYS[e.key]
    if (by === undefined || figure.built < 1) return
    e.preventDefault()
    figure.turn += by * EIGHTH
    el.ariaValueText = says(figure.turns.small)
  })
  el.addEventListener('pointerdown', (e) => {
    const mid = figure.at('small')
    if (!mid || e.button !== 0 || figure.built < 1) return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    const big = figure.at('big')
    // Whichever is under the hand is the one that is turned.
    const isBig =
      big !== null &&
      Math.hypot(e.clientX - big.x, e.clientY - big.y) < Math.hypot(e.clientX - mid.x, e.clientY - mid.y)
    const [round, by] = isBig ? [big, -1 / (figure.teeth / 24)] : [mid, 1]
    const angle = (m: PointerEvent) => -Math.atan2(m.clientY - round.y, m.clientX - round.x)
    let [last, at] = [angle(e), performance.now()]
    figure.held = true
    el.toggleAttribute('data-held', true)
    const move = (m: PointerEvent) => {
      if (!figure.held) return
      const is = angle(m)
      const d = Math.atan2(Math.sin(is - last), Math.cos(is - last)) * by
      const t = performance.now()
      figure.turn += d
      figure.speed = figure.speed * 0.6 + (d / Math.max(0.008, (t - at) / 1000)) * 0.4
      ;[last, at] = [is, t]
    }
    const up = () => {
      figure.held = false
      el.removeAttribute('data-held')
      if (performance.now() - at > 90) figure.speed = 0
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  })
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
      const { small, big } = figure.turns
      page.says(SMALL, says(small))
      page.says(LARGE, says(big))
    } else {
      const times = `${String(Math.round((24 / figure.teeth) * 10) / 10)}×`
      page?.says('Slower', times)
      page?.says('Stronger', times)
    }
  }
  const about = { id: 'gears', name: 'How gears turn', file: 'How gears turn.txt' }
  const parts = { parts: PARTS, page: PAGES.push, from: FROM }
  const onAny = (id: string) => {
    const part = PARTS.find((one) => one.id === id)?.id
    if (part) onPart(part)
  }
  const page = new Explains(space, { ...about, ...parts, figure: seen(figure, reads), onPart: onAny })
  turned(figure, page.piece('figure'))
  adds(page)
  return page
}

export function makesLesson(): Tries {
  const is = lessonNow()
  if (is) return is
  const figure = gears.lesson
  const reads = () => {
    lessonNow()?.says(SMALL, says(figure.turns.small))
    if (counts.isTold) lessonNow()?.says(LARGE, says(figure.turns.big))
  }
  const lesson = new Tries(space, {
    id: 'turns',
    name: 'How many turns',
    file: 'How many turns.txt',
    figure: seen(figure, reads),
    reads: [
      { name: SMALL, is: '0 turns' },
      { name: LARGE, is: '?' },
    ],
    how: 'Turn either of them by hand.',
  })
  turned(figure, figure.el)
  figure.el.toggleAttribute('data-turns', true)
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
  const ways = new Ways(space, { ...about, ways: waysPainted(1), takes: goes })
  adds(ways)
  return ways
}

export function makesToy(): Works {
  const is = toyNow()
  if (is) return is
  const figure = gears.toy
  figure.teeth = toy.teeth
  const runs = (on: boolean) => {
    figure.drives = on ? (toyNow()?.amount('speed') ?? 1) : null
    toyNow()?.going('turn', on)
  }
  const works = new Works(space, {
    id: 'toy',
    name: 'The toy',
    file: 'The toy.txt',
    figure: seen(figure, () => undefined),
    finish: toy.finish,
    controls: [
      { id: 'turn', kind: 'do', name: 'Turn it', ends: 'Stop it' },
      {
        id: 'speed',
        kind: 'value',
        name: 'Speed',
        min: 0.2,
        max: 3,
        step: 0.1,
        start: 0.6,
        says: (value) => `${String(value)} ${value === 1 ? 'turn' : 'turns'} a second`,
      },
      { id: 'teeth', kind: 'choice', name: 'Teeth', options: [6, 8, 10, 12], start: toy.teeth },
      { id: 'again', kind: 'do', name: 'Start again' },
    ],
    onValue: (id, value) => {
      if (id === 'speed' && figure.drives !== null) figure.drives = value
      if (id !== 'teeth') return
      figure.hasTeeth(value)
      toy.teeth = value
    },
    onDo: (id) => {
      if (id === 'turn') return runs(figure.drives === null)
      runs(false)
      figure.speed = 0
      figure.turn = 0
      toyNow()?.uses('speed', 0.6)
    },
    onFinish: (finish) => {
      toy.finish = finish
      figure.isMadeOf(toy.finish)
    },
  })
  turned(figure, works.picture)
  adds(works)
  return works
}
export const isTurning = (): boolean => gears.toy.drives !== null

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
  const picture = new Gears(toy.finish, { ...ONBOARD, wide: 8.7, fits: 0 }, { teeth: toy.teeth, says: 'The toy' })
  const head = document.createElement('div')
  head.className = 'self-figure'
  head.append(picture.el)
  letter.el.prepend(head)
  const drawn = letter.draw.bind(letter)
  letter.draw = (dt) => {
    picture.isMadeOf(toy.finish)
    picture.hasTeeth(toy.teeth)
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
const madeOf = (finish: string): string => {
  if (finish.startsWith('#')) return `wood, with the small one in ${finish}, from the picture`
  return finish === 'red' ? 'wood, with the small one red' : finish
}
export function makesReady(): Ready {
  const ready = readyNow() ?? new Ready(space, readyWith(toy.teeth, madeOf(toy.finish)))
  if (!readyNow()) adds(ready)
  return ready
}
export const isOpen = (id: string): boolean => now().open === id || now().also === id
