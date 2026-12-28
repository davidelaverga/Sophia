// The evening at the table plays itself through (self-play.ts, table-story.ts): Mara speaks, and what one does by hand is done by a hand that is seen.
import { now } from '../src/next/self/store.ts'
import type { Player } from './self-play.ts'
import { kiteFile } from './table-brings.ts'
import { gears, toyNow, weekNow } from './table-made.ts'

const offers = (label: string) => () => now().choices[0]?.label === label
const isQuiet = () => now().her?.is === 'listen'
const $ = (what: string) => () => document.querySelector(what)

export const TABLE_STEPS: readonly ((p: Player) => Promise<void>)[] = [
  async ({ press, until }) => {
    await press('Talk')
    await until(offers('Five times too'), 'her question')
  },
  async ({ press, until, wait, rounds }) => {
    await wait(500)
    await press('About twice')
    await until(() => now().her?.is === 'wait' && now().choices.length === 0, 'her to wait')
    await wait(300)
    const el = gears.lesson.el
    await rounds(() => gears.lesson.at('small'), el, 74, 5.02)
  },
  async ({ until, wait, lets, over, press }) => {
    await until(() => (toyNow()?.versions.length ?? 0) === 1 && isQuiet(), 'the toy', 90_000)
    await wait(300)
    await lets(await kiteFile(), { x: window.innerWidth * 0.66, y: window.innerHeight * 0.46 })
    // The hand is on the big one as she says «this one».
    await until(() => now().live.some(({ line }) => line === 'y5'), 'her to say it')
    await over(() => gears.toy.at('big'), gears.toy.el, 26)
    await until(() => (toyNow()?.versions.length ?? 0) === 2 && isQuiet(), 'it to be painted', 90_000)
    await press($('.self-vers button[aria-label="The version before"]'))
    await wait(1300)
    await press($('.self-vers button[aria-label="The version after"]'))
  },
  async ({ until, wait, drag }) => {
    await until(() => (weekNow()?.versions.length ?? 0) === 1 && isQuiet(), 'the week', 90_000)
    await wait(300)
    await drag($('.self-blocks [data-b="make"]'), 0, 46, 500)
  },
  async ({ until, wait }) => {
    await until(() => now().spreads && isQuiet(), 'all of it', 90_000)
    await wait(2600)
  },
]
