// The evening at the table plays itself through (self-play.ts, table-story.ts): Mara speaks, and what one does by hand is done by a hand that is seen.
import { whereIs } from '../src/features/map/set/pressing.ts'
import { roomNow } from '../src/features/map/world/world.ts'
import { now } from '../src/next/self/store.ts'
import type { Player } from './self-play.ts'
import { kiteFile } from './table-brings.ts'
import { postNow } from './table-card.ts'
import { brings, linkNow } from './table-link.ts'
import { gears, toyNow, weekNow } from './table-made.ts'
import { siteOf } from './web/places.ts'

const offers = (label: string) => () => now().choices[0]?.label === label
const isQuiet = () => now().her?.is === 'listen'
const $ = (what: string) => () => document.querySelector(what)
const LONG = 120_000
const versions = (n: number) => () => (toyNow()?.versions.length ?? 0) >= n && isQuiet()
/** Where on the page what somebody said of it is, on the board of the room. */
function pinOf(): { x: number; y: number } | null {
  const at = whereIs(/^comment:/u)
  return (at && roomNow()?.scene.where(at)) ?? null
}
const BROUGHT = 'toymakers.example/small-hands  Make it with what you learn there.'

export const TABLE_STEPS: readonly ((p: Player) => Promise<void>)[] = [
  async ({ press, until }) => {
    brings.link = true
    await press('Talk')
    await until(offers('Five times too'), 'her question')
  },
  async ({ press, until, wait, rounds }) => {
    await wait(500)
    await press('About twice')
    await until(() => now().her?.is === 'wait' && now().choices.length === 0, 'her to wait')
    await wait(300)
    await rounds(() => gears.lesson.at('small'), gears.lesson.el, 74, 5.02)
    await until(offers('Six teeth'), 'the other question')
    await wait(400)
    await press('Eight teeth')
  },
  async ({ until, wait, lets, over, press }) => {
    await until(versions(1), 'the toy', LONG)
    await until(() => now().live.some(({ line }) => line === 'z28') && isQuiet(), 'her to say what she thinks', LONG)
    await lets(await kiteFile(), { x: window.innerWidth * 0.66, y: window.innerHeight * 0.46 })
    // The hand is on the big one as she says «this one».
    await until(() => now().live.some(({ line }) => line === 'y5'), 'her to say it')
    await over(() => gears.toy.at('big'), gears.toy.el, 26)
    await until(versions(2), 'it to be painted', LONG)
    await press($('.self-vers button[aria-label="The version before"]'))
    await wait(1300)
    await press($('.self-vers button[aria-label="The version after"]'))
  },
  async ({ until, write }) => {
    await until(() => now().live.some(({ line }) => line === 'y10') && isQuiet(), 'it to be faster', LONG)
    await write(BROUGHT)
    await until(() => linkNow() !== null, 'her to read it')
  },
  async ({ until, wait, drag }) => {
    await until(() => (weekNow()?.versions.length ?? 0) === 1 && isQuiet(), 'the week', LONG)
    await wait(300)
    await drag($('.self-blocks [data-b="make"]'), 0, 46, 500)
  },
  async ({ until, wait, press }) => {
    await until(offers('Train'), 'the ways there', LONG)
    await wait(700)
    await press('Train')
    await until(() => now().also === 'week' && isQuiet(), 'the week beside it', LONG)
    await wait(500)
    await press('Connect it')
  },
  async ({ until, wait, press }) => {
    // She has filled it in, and the last press is Mara's.
    await until(() => now().her?.name === 'The last press is yours.', 'the last press', LONG)
    await wait(900)
    await press(() => siteOf('mill').at('.books'))
  },
  async ({ until, wait, press }) => {
    await until(() => postNow()?.goes === 'mail' && isQuiet(), 'the mail', LONG)
    await wait(500)
    await press('Send')
  },
  async ({ until, wait }) => {
    await until(() => now().spreads && isQuiet(), 'all of it', LONG)
    await wait(400)
  },
  async ({ until, wait, press, over }) => {
    await until(offers('Show it there'), 'her to ask', LONG)
    await wait(800)
    await press('Show it there')
    await until(() => !now().talks && pinOf() !== null, 'Tomás to say something of it', LONG)
    await wait(700)
    const pin = pinOf()
    const room = pin && document.elementFromPoint(pin.x, pin.y)
    if (room) await over(pinOf, room)
    await wait(4200)
  },
]
