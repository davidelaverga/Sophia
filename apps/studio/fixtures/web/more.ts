// A few more pages of this simulation's web, for there to be many open at once: some for the flat, some to stay at, and one that is heard. Made up, as all of it is.
import dairy from '../images/stay/s3.webp'
import grand from '../images/stay/s2.webp'
import lodge from '../images/stay/s1.webp'
import rivers from '../images/stay/s0.webp'
import type { Known } from '../../src/next/browser/driver.ts'
import common from './common.css?inline'
import css from './more.css?inline'
import { markOf, Site } from './site.ts'

const PAINTS = [
  ['Milk', '#ece4d6'],
  ['Oat', '#dcc8a6'],
  ['Clay', '#cf9f7b'],
  ['Moss', '#a9ae87'],
  ['Brick', '#9c4a34'],
  ['Slate', '#4d5a62'],
  ['Pine', '#2f4a3e'],
  ['Night', '#1f2430'],
] as const
const stay = (name: string, picture: string, says: string) =>
  `<div class="more stay"><img src="${picture}" alt="" draggable="false"><section><h1>${name}</h1><p>${says}</p></section></div>`
interface Made {
  title: string
  icon: string
  html: string
  about: string
  uses: number
}
const MADE: Readonly<Record<string, Made>> = {
  grand: {
    title: 'Grand Valdoro',
    icon: markOf('G', '#7a2338'),
    html: stay('Grand Valdoro', grand, 'A hundred and ten rooms on the square, and somebody at every door.'),
    about: 'Where to stay',
    uses: 210,
  },
  lodge: {
    title: 'Pine Lodge',
    icon: markOf('P', '#2f4a3e'),
    html: stay('Pine Lodge', lodge, 'Twenty-four minutes into the woods, and worth every one of them.'),
    about: 'Where to stay',
    uses: 64,
  },
  rivers: {
    title: 'River Rooms',
    icon: markOf('R', '#2b5876'),
    html: stay('River Rooms', rivers, 'Six rooms over the water, across the bridge.'),
    about: 'Where to stay',
    uses: 58,
  },
  dairy: {
    title: 'The Old Dairy',
    icon: markOf('D', '#4b6b4a'),
    html: stay('The Old Dairy', dairy, 'Rooms for six, and milk at the door.'),
    about: 'Where to stay',
    uses: 52,
  },
  paint: {
    title: 'Eight Paints',
    icon: markOf('8', '#cf9f7b', '#2c2620'),
    html: `<div class="more paint"><header><h1>Eight paints</h1><p>That is all we make.</p></header><ul>${PAINTS.map(([name, of]) => `<li style="--of:${of}">${name}</li>`).join('')}</ul></div>`,
    about: 'The new flat',
    uses: 96,
  },
  van: {
    title: 'Two People and a Van',
    icon: markOf('2', '#f7c948', '#1d1a10'),
    html: '<div class="more van"><section><h1>Two people and a van.</h1><p>We carry it down, drive it over and carry it up. You make the tea.</p></section><dl><div><dt>Half a day</dt><dd>€140</dd></div><div><dt>A day</dt><dd>€240</dd></div><div><dt>A piano</dt><dd>Ask</dd></div></dl></div>',
    about: 'The new flat',
    uses: 71,
  },
  radio: {
    title: 'Radio Valdoro',
    icon: markOf('V', '#16616b'),
    html: '<div class="more radio"><h1>Radio Valdoro</h1><p>Slow music from the top of the hill, all night.</p><button type="button">Listen</button></div>',
    about: '',
    uses: 118,
  },
}
export const MORE = Object.keys(MADE)
const open = new Map<string, Site>()
export function moreOf(id: string): Site | null {
  const [was, made] = [open.get(id), MADE[id]]
  if (was || !made) return was ?? null
  const address = `${made.title.toLowerCase().replaceAll(' ', '-')}.example`
  const site = new Site({ id, title: made.title, address, icon: made.icon }, common + css, made.html)
  open.set(id, site)
  return site
}
/** What came down, as a page. */
export function paperOf(id: string, name: string, of: HTMLElement): Site {
  const site = new Site(
    { id, title: name, address: name, icon: markOf('P', '#8a8794') },
    common + css,
    '<div class="more file"><div></div></div>',
  )
  site.at('.file > div').append(of)
  return site
}
/** What there is to know of a page from the start; how much each uses is made up. */
const USES: Readonly<Record<string, number>> = { list: 184, mill: 88, alta: 82, vega: 131 }
export const knownOf = (id: string): Partial<Known> => ({
  about: MADE[id]?.about ?? (id in USES ? 'Where to stay' : ''),
  uses: MADE[id]?.uses ?? USES[id] ?? 40,
  isSafe: id !== 'dairy',
})
