// The subject grows as one asks about it, in the evening at the table (table-story.ts): with a third gear after the two there is one more part to it; and beside what
// a gear does stands how a belt does the same, for the two to be compared.
import { adds, hers, herTo, note, opens, opensWith, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { Explains } from '../src/next/self/things/explains.ts'
import { Belt } from './gears/belt.ts'
import { DRAWN } from './gears/figure.ts'
import { nudge, pause, tells, type Going } from './self-act.ts'
import { FROM, PAGES, THREE } from './table-content.ts'
import { goesToPart, parts } from './table-explains.ts'
import { gears, makesPage, pageNow } from './table-made.ts'
import { countOf } from './table-hands.ts'
import { on, untilIs } from './table-talk.ts'

const TWO_OF_THEM = DRAWN
/** The big one is in the middle of them, whatever teeth there are. */
const allThree = () => ({ ...DRAWN, wide: 11.9, x: gears.page.turning.pair.big.x })
/** Only the two again, whatever was asked in between. */
export function isTwo(): void {
  gears.page.third.to(0)
  gears.page.goes(TWO_OF_THEM)
}
function thePage(): Explains {
  const page = pageNow() ?? makesPage(goesToPart)
  page.comes('title', 'figure', 'reads', 'parts')
  return page
}
export async function threeInARow(a: Going): Promise<void> {
  const page = thePage()
  page.has(THREE, true)
  opens('gears')
  hers('write', 'is adding one', { at: on(gears.page, 'big') })
  page.turnsTo(PAGES.three)
  gears.page.goes(allThree())
  await pause(500, a)
  gears.page.third.to(1)
  await untilIs(() => gears.page.third.x > 0.96, a, 1600)
  gears.page.turning.counts()
  gears.page.turning.drives = 0.36
  await tells('z19', a, {
    middle: () => herTo(on(gears.page, 'big')),
    last: () => herTo(on(gears.page, 'third')),
    first: () => herTo(on(gears.page, 'small')),
  }).finally(() => (gears.page.turning.drives = null))
  page.keep('sophia', 'Three in a row')
  note('One more part: three gears in a row')
}

const belt = new Belt()
const beltNow = (): Explains | null => {
  const is = thingOf('belt')
  return is instanceof Explains ? is : null
}
const [SMALL, LARGE] = ['Small wheel', 'Big wheel'] as const
function makesBelt(): Explains {
  const is = beltNow()
  if (is) return is
  const figure = {
    el: belt.el,
    draw: (dt: number) => {
      belt.draw(dt)
      beltNow()?.says(SMALL, countOf(belt.turns.small))
      beltNow()?.says(LARGE, countOf(belt.turns.big))
    },
  }
  const page = new Explains(space, {
    id: 'belt',
    name: 'How a belt does it',
    file: 'How a belt does it.txt',
    figure,
    parts: [],
    page: {
      part: 'belt',
      title: 'A belt turns them the same way',
      lead: 'It’s quieter, and it can slip.',
      reads: [
        { name: SMALL, is: '0 turns' },
        { name: LARGE, is: '0 turns' },
      ],
    },
    from: FROM,
    onPart: () => undefined,
  })
  adds(page)
  return page
}
/** Each does what it does at the same pace, and both are seen: that is what one compares. */
export async function besideABelt(a: Going): Promise<void> {
  const page = thePage()
  const other = makesBelt()
  isTwo()
  if (page.part !== 'push') page.turnsTo(PAGES.push)
  opens('gears')
  opensWith('belt')
  hers('write', 'is drawing it beside', { at: () => belt.at('belt') })
  other.comes('title', 'figure', 'reads', 'parts')
  gears.page.turning.counts()
  Object.assign(belt.turns, { small: 0, big: 0 })
  await pause(700, a)
  gears.page.turning.drives = 0.34
  belt.drives = 0.34
  await tells('z20', a, {
    belt: () => herTo(() => belt.at('belt')),
    slip: () => {
      belt.slips = true
      herTo(() => belt.at('big'))
      nudge(other.piece('reads').lastElementChild)
    },
    teeth: () => herTo(on(gears.page, 'meets')),
  }).finally(() => {
    gears.page.turning.drives = null
    belt.drives = 0
    belt.slips = false
  })
  other.keep('sophia', 'A belt, beside the two gears')
  note('Compared the two gears with a belt')
}
parts.three = threeInARow
