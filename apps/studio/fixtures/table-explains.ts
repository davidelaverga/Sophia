// Two gears explained, and then tried, in the evening at the table (table-story.ts): the page is drawn and led through; the drawing rises
// and is turned by one's own hand; and any part of the subject is one press away on it.
import { asks, glad, hers, herTo, note, opens } from '../src/next/self/acts.ts'
import { LYING, type Gears } from './gears/figure.ts'
import { nudge, pause, points, tells, until, type Going } from './self-act.ts'
import { begins } from './self-fails.ts'
import { LARGE, PAGES, type PartId } from './table-content.ts'
import { gears, counts, makesLesson, makesPage, pageNow } from './table-made.ts'
import { follows, goesOnFrom, on, quietly, untilIs } from './table-talk.ts'
import { readies } from './table-ready.ts'

/* ── It is explained ── */
export async function explains(a: Going): Promise<void> {
  const what = { what: 'the page', goesOn: follows('y1', explains) }
  if (!pageNow() && !(await begins(what, a))) return
  const page = makesPage(goesToPart)
  opens('gears')
  if (page.part !== 'push') page.turnsTo(PAGES.push)
  if (page.versions.length === 0) {
    gears.page.painted = 0
    hers('write', 'is drawing it', { at: on(gears.page, 'brush') })
    page.comes('title', 'figure')
    await pause(420, a)
    gears.page.comes('painted', 1, 1.5)
    await untilIs(() => gears.page.painted === 1, a)
    page.keep('sophia', 'Why one gear turns the other')
  }
  const reads = () => page.comes('reads')
  await tells('z1', a, {
    push: () => herTo(on(gears.page, 'meets')),
    round: () => {
      reads()
      gears.page.turning.goesRound(1, 2.6)
    },
    halfway: () => nudge(page.piece('reads').lastElementChild),
  })
  reads()
  page.comes('parts')
  note('Explained how two gears turn each other')
}
/** What grew later is told here by who made it grow (table-grows.ts), so that neither reads the other in a circle. */
export const parts: { three: (a: Going) => Promise<void> } = { three: () => Promise.resolve() }
/** What of the subject was asked for by its name on the page. */
export function goesToPart(id: PartId): void {
  if (id === 'turns') return follows('y2', tries)()
  if (id === 'cut') return follows('y8', readies)()
  if (id === 'three') return follows('y12', (a) => parts.three(a))()
  follows('y1', id === 'push' ? explains : saysStrong)()
}
const saysStrong = async (a: Going): Promise<void> => {
  const page = makesPage(goesToPart)
  opens('gears')
  page.turnsTo(PAGES.strong)
  page.comes('title', 'figure', 'reads', 'parts')
  gears.page.turning.drives = 0.42
  await tells('z16', a, {
    quick: () => herTo(on(gears.page, 'small')),
    strong: () => herTo(on(gears.page, 'big')),
    harder: () => nudge(page.piece('reads').lastElementChild),
  }).finally(() => (gears.page.turning.drives = null))
  page.keep('sophia', 'Fast or strong')
}

/* ── It is tried: guessed, turned, seen, and once more with another ── */
type Guess = 'right' | 'wrong' | 'none'
const GUESSES: readonly (readonly [string, Guess])[] = [
  ['Five times too', 'wrong'],
  ['About twice', 'right'],
  ['Twelve times', 'wrong'],
  ['Just show me', 'none'],
]
async function asksOne<T>(ways: readonly (readonly [string, T])[], a: Going): Promise<T | null> {
  const is: { answer: T | null } = { answer: null }
  await until(a, (go) =>
    asks(
      ways.map(([label, answer]) => ({
        label,
        equal: true,
        run: () => {
          is.answer = answer
          go()
        },
      })),
    ),
  )
  return is.answer
}
export async function tries(a: Going): Promise<void> {
  const from = pageNow() ? { id: 'gears', figure: gears.page } : null
  const lesson = makesLesson()
  const figure = gears.lesson
  counts.isTold = false
  lesson.says(LARGE, '?')
  await goesOnFrom({ id: 'turns', figure }, from, a)
  await pause(120, a)
  figure.goes(LYING)
  figure.isMadeOf('clay')
  pageNow()?.went('push')
  await tells('z2', a, {
    small: () => herTo(on(figure, 'small')),
    far: () => {
      lesson.asks(LARGE, true)
      points(lesson.readingOf(LARGE), 26)
    },
  })
  const guess = await asksOne(GUESSES, a)
  await turnsFive(figure, guess === 'none', a)
  lesson.asks(LARGE, false)
  if (guess === 'right') glad()
  await tells(guess === 'right' ? 'z3' : 'z3w', a, { twice: () => points(lesson.readingOf(LARGE), 26) })
  await another(figure, a)
  lesson.keep('sophia', 'Five turns, and three turns for one')
  pageNow()?.went('turns')
  note(guess === 'right' ? 'You guessed right: about twice' : 'You saw how far the big one goes')
}
/** By one’s own hand; or she does it, where that is asked. */
const FIVE = 5
async function turnsFive(figure: Gears, shows: boolean, a: Going): Promise<void> {
  const { turning } = figure
  // It is counted from here: nothing of it moves for that.
  turning.counts()
  turning.speed = 0
  counts.isTold = true
  const mine = { shows }
  const show = () => {
    mine.shows = true
  }
  const small = () => Math.abs(turning.turns.small)
  if (!shows) {
    hers('wait', 'waits for you to turn it', {
      short: 'Drag the small gear round, five times.',
      acts: [quietly('Turn it for me', show)],
    })
    await untilIs(() => mine.shows || small() >= FIVE * 0.985, a)
  }
  // Five, and not a little more: a hand is let go there.
  const [way, takes] = [Math.sign(turning.turns.small) || 1, mine.shows ? 4400 : 400]
  if (mine.shows) hers('write', 'is turning it', { at: on(figure, 'small') })
  turning.held = false
  turning.goesRound(way * (FIVE - small()), takes / 1000)
  await pause(takes + 60, a)
}
/** What was understood is used on another one: which has to have how many teeth. */
const OTHERS: readonly (readonly [string, number])[] = [
  ['Six teeth', 6],
  ['Eight teeth', 8],
  ['Twelve teeth', 12],
]
async function another(figure: Gears, a: Going): Promise<void> {
  const { turning } = figure
  await tells('z4', a, { small: () => herTo(on(figure, 'small')) })
  const teeth = (await asksOne(OTHERS, a)) ?? 8
  hers('write', 'is trying it', { at: on(figure, 'small') })
  turning.hasTeeth(teeth)
  await pause(520, a)
  turning.counts()
  turning.goesRound(3, 2.6)
  await pause(2700, a)
  if (teeth === 8) glad()
  await tells(teeth === 8 ? 'z5' : 'z5w', a, { 'twenty-four': () => herTo(on(figure, 'big')) })
  turning.hasTeeth(8)
  note('Eight teeth: exactly three turns for one')
}
