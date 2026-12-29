// What she made and what was said stay on this computer: whoever comes back to the page, or loads it again, finds the table as they left it. It is kept in
// this browser and goes nowhere else; what the board makes is kept by its own program. Whatever can't be read again is left out, and the rest is there.
import { goesWithAccount } from '../src/app/own-things.ts'
import { hers, note, opens, rest, thingOf } from '../src/next/self/acts.ts'
import { follows, now } from '../src/next/self/store.ts'
import { Letter, type Paragraph } from '../src/next/self/things/letter.ts'
import { Checklist } from '../src/next/self/things/list.ts'
import type { Thing } from '../src/next/self/types.ts'
import type { Options, Planned, Seeing, Trip, Weather } from './live-ask.ts'
import { boardAway, shows } from './live-board.ts'
import { letterAgain, paragraphsOf } from './live-letter.ts'
import { linesKept, saidAgain, turns, type Before } from './live-lines.ts'
import { listAgain } from './live-list.ts'
import { LiveOptions, optionsAgain } from './live-options.ts'
import { keepsPage, LivePages, type Kept as Page } from './live-pages.ts'
import { LivePhotos, photosAgain } from './live-photos.ts'
import { pictureAgain } from './live-picture.ts'
import { LivePlan } from './live-plan-card.ts'
import { planAgain } from './live-plan.ts'
import { LiveRoute } from './live-route-card.ts'
import { routeAgain } from './live-route.ts'
import { Still, type Shot } from './live-still.ts'
import { LiveTrip } from './live-trip-card.ts'
import { tripAgain } from './live-trip.ts'
import { LiveWeather, weatherAgain } from './live-weather-card.ts'
import { LiveWeek } from './live-week-card.ts'
import { weekAgain } from './live-week.ts'
import { isWorking } from './live-draft.ts'

type Painted = Omit<Shot, 'image'>
type Is =
  | { kind: 'list'; name: string; items: Checklist['items'] }
  | { kind: 'letter'; name: string; paragraphs: readonly Paragraph[]; picture: { name: string; shot: Painted } | null }
  | { kind: 'picture'; name: string; shot: Painted }
  | { kind: 'weather'; is: Weather; toldAt: number }
  | { kind: 'options'; is: Options; chosen: string | null }
  | { kind: 'photos'; is: Seeing }
  | { kind: 'pages'; all: readonly Page[] }
  | { kind: 'trip' | 'plan'; trip: Trip; plan: Planned }
  | { kind: 'week'; plan: Planned }
  | { kind: 'route'; way: LiveRoute['way']; facts: LiveRoute['facts']; trip: string | null }
interface Kept {
  lines: readonly Before[]
  things: readonly { id: string; is: Is }[]
  open: string | null
  /** What the board made and was thrown away here. */
  away?: readonly string[]
  /** What they had asked for last, where she was still at it as the page was left: nobody goes on with it. */
  wish?: string | null
}

/* ── What each is, as plain things ── */
function paintedOf(still: Still): { name: string; shot: Painted } | null {
  const { data, painted, words, name } = still
  return data === null ? null : { name, shot: { data, says: painted, words } }
}
function plannedOf(thing: LivePlan): Is | null {
  const plan = thing.whole
  if (plan.blocks.length === 0 && !plan.own) return null
  if (thing instanceof LiveWeek) return { kind: 'week', plan }
  return { kind: thing instanceof LiveTrip ? 'trip' : 'plan', trip: thing.trip, plan }
}
const OF: readonly ((thing: Thing) => Is | null)[] = [
  (one) => (one instanceof Checklist ? { kind: 'list', name: one.name, items: one.items } : null),
  (one) => {
    if (!(one instanceof Letter) || one.versions.length === 0) return null
    const picture = one.picture instanceof Still ? paintedOf(one.picture) : null
    return { kind: 'letter', name: one.name, paragraphs: paragraphsOf(one), picture }
  },
  (one) => {
    const is = one instanceof Still ? paintedOf(one) : null
    return is && { kind: 'picture', ...is }
  },
  (one) => (one instanceof LiveWeather ? { kind: 'weather', is: one.whole, toldAt: one.toldAt } : null),
  (one) => (one instanceof LiveOptions ? { kind: 'options', is: one.options, chosen: one.chosen?.id ?? null } : null),
  (one) => (one instanceof LivePhotos ? { kind: 'photos', is: one.whole } : null),
  (one) => (one instanceof LivePages ? { kind: 'pages', all: one.pages } : null),
  (one) => (one instanceof LivePlan ? plannedOf(one) : null),
  (one) =>
    one instanceof LiveRoute ? { kind: 'route', way: one.way, facts: one.facts, trip: one.trip?.id ?? null } : null,
]
const isOf = (thing: Thing): Is | null => OF.reduce<Is | null>((is, of) => is ?? of(thing), null)

/* ── Each is made again ── */
/** By what it was called before: a way is one of a trip that is there by then. */
type Made = ReadonlyMap<string, Thing>
async function letterOf({ name, paragraphs, picture }: Of<'letter'>): Promise<Thing> {
  const letter = letterAgain(name, paragraphs)
  if (picture) await pictureAgain(picture.name, picture.shot, letter)
  return letter
}
function pagesOf(all: readonly Page[]): Thing | null {
  for (const page of all) keepsPage(page)
  return now().things.find((one) => one instanceof LivePages) ?? null
}
type Of<Kind extends Is['kind']> = Extract<Is, { kind: Kind }>
const AGAIN: { readonly [Kind in Is['kind']]: (is: Of<Kind>, made: Made) => Thing | null | Promise<Thing> } = {
  list: ({ name, items }) => listAgain(name, items),
  letter: letterOf,
  picture: ({ name, shot }) => pictureAgain(name, shot, null),
  weather: ({ is, toldAt }) => weatherAgain(is, toldAt),
  options: ({ is, chosen }) => optionsAgain(is, chosen),
  photos: ({ is }) => photosAgain(is),
  pages: ({ all }) => pagesOf(all),
  trip: ({ trip, plan }) => tripAgain(trip, plan),
  plan: ({ trip, plan }) => planAgain(trip, plan),
  week: ({ plan }) => weekAgain(plan),
  route: ({ way, facts, trip }, made) => {
    const its = made.get(trip ?? '')
    return routeAgain(way, facts, its instanceof LiveTrip ? its : null)
  },
}
async function again<Kind extends Is['kind']>(is: Of<Kind>, made: Made): Promise<Thing | null> {
  const makes: (is: Of<Kind>, made: Made) => Thing | null | Promise<Thing> = AGAIN[is.kind]
  return makes(is, made)
}

/* ── Where it is kept ── */
const [NAME, STORE, LAST] = ['sophia-table', 'table', 'last']
const base = (): Promise<IDBDatabase> =>
  new Promise((ok, no) => {
    const asked = indexedDB.open(NAME, 1)
    asked.addEventListener('upgradeneeded', () => asked.result.createObjectStore(STORE))
    asked.addEventListener('success', () => ok(asked.result))
    asked.addEventListener('error', () => no(asked.error ?? new Error('It can’t be kept here')))
  })
async function within<Got>(mode: IDBTransactionMode, does: (store: IDBObjectStore) => IDBRequest<Got>): Promise<Got> {
  const db = await base()
  try {
    return await new Promise<Got>((ok, no) => {
      const asked = does(db.transaction(STORE, mode).objectStore(STORE))
      asked.addEventListener('success', () => ok(asked.result))
      asked.addEventListener('error', () => no(asked.error ?? new Error('It can’t be kept here')))
    })
  } finally {
    db.close()
  }
}
const isKept = (is: unknown): is is Kept =>
  typeof is === 'object' && is !== null && 'lines' in is && 'things' in is && Array.isArray(is.things)

/** So long after the last change it is written down. */
const SOON = 500
/** So many lines are kept: what one talks about for days doesn’t grow without an end. */
const LINES = 400
/** She was at that. Nothing of it goes on once the page is left. */
const wishNow = (): string | null => (isWorking() ? (turns().at(-1)?.text ?? null) : null)
/** What it is told by whether anything of it is another: what was said, what lies there in which version, and what is open. */
const markOf = ({ lines, open, away, wish }: Kept): string =>
  JSON.stringify([
    lines.length,
    lines.at(-1)?.text,
    now().things.map(({ id, versions, at }) => [id, versions.length, at]),
    open,
    away,
    wish,
  ])
let mark = ''
/** The same table may be open in two windows: whoever comes back to one finds what was done in the other. */
const others = new BroadcastChannel('sophia-table')
let isOld = false
function comesIn(): void {
  if (!isOld || document.hidden || isWorking() || now().talks) return
  // It is as it was kept, and what is being written waits in its field.
  window.location.reload()
}
let later = 0
/** As the page is left all she is at breaks off, and that is no news of hers: it is kept as it was right before. */
let left = -Infinity
const LEAVING = 3000
function leaves(): void {
  keeps()
  left = performance.now()
}
function keeps(): void {
  if (performance.now() - left < LEAVING) return
  const { things, open } = now()
  const all = things.flatMap((thing) => {
    const is = isOf(thing)
    return is ? [{ id: thing.id, is }] : []
  })
  const kept: Kept = { lines: linesKept().slice(-LINES), things: all, open, away: boardAway(), wish: wishNow() }
  // A page that only lies open somewhere changes nothing: it doesn’t write over what was done in another.
  const is = markOf(kept)
  if (is === mark) return
  mark = is
  within('readwrite', (store) => store.put(kept, LAST)).then(
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a channel is heard by this origin alone, and takes none
    () => others.postMessage('changed'),
    (e: unknown) => {
      console.warn('The table could not be kept', e)
    },
  )
}
const soon = (): void => {
  window.clearTimeout(later)
  later = window.setTimeout(keeps, SOON)
}

function brokeOff(run: () => void): void {
  note('The page was left while she was at it', 'stop')
  hers('stopped', 'broke off when the page was left', {
    acts: [
      { label: 'Start again', run },
      { label: 'Leave it', quiet: true, run: rest },
    ],
  })
}
async function laysAgain(last: Kept, startsAgain: (wish: string) => void): Promise<void> {
  for (const id of last.away ?? []) shows(`board-${id}`, false)
  const wish = last.wish ?? null
  // What she said she would do was not done: only what they asked for stands there.
  const asked = wish === null ? -1 : last.lines.findLastIndex(({ who }) => who === 'you')
  saidAgain(asked < 0 ? last.lines : last.lines.slice(0, asked + 1))
  const made = new Map<string, Thing>()
  for (const { id, is } of last.things) {
    const thing = await again(is, made).catch(() => null)
    if (thing) made.set(id, thing)
  }
  const open = made.get(last.open ?? '')
  if (open && thingOf(open.id)) opens(open.id)
  if (wish !== null) brokeOff(() => startsAgain(wish))
}
/** The table as it was left, before anything new comes to it; and from here on it is kept. */
export async function comesBack(startsAgain: (wish: string) => void): Promise<void> {
  const last: unknown = await within('readonly', (store) => store.get(LAST) as IDBRequest<unknown>).catch(() => null)
  if (isKept(last)) await laysAgain(last, startsAgain)
  follows(soon)
  others.addEventListener('message', () => (isOld = true))
  document.addEventListener('visibilitychange', comesIn)
  window.addEventListener('focus', comesIn)
  window.addEventListener('beforeunload', leaves)
  window.addEventListener('pagehide', keeps)
  goesWithAccount(() => void within('readwrite', (store) => store.delete(LAST)).catch(() => undefined))
}
