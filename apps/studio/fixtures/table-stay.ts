// Where one stays, in the evening at the table (table-story.ts, docs/plans/she-goes-out.md): Inés's house is full, so Sophia uses the browser of the person's space. She
// opens what there is, goes to the page of each place that could be it for what the first one doesn't say, puts them side by side, and fills in the form of the
// one that is taken: the last press is the person's. One steers her by talking as she is at it, or takes the page by touching it. Nothing is made of what
// she finds: it is lit where she read it, and said under the page's name. Simulated: this web is made up (web/places.ts).
import { browserNow, type Browser } from '../src/next/browser/browser.ts'
import type { Driver } from '../src/next/browser/driver.ts'
import type { Heard } from '../src/next/browser/hears.ts'
import { asks, glad, hers, note } from '../src/next/self/acts.ts'
import { directorNow } from '../src/next/self/director.ts'
import { now } from '../src/next/self/store.ts'
import { act, hears, isGoing, nudge, pause, tale, tells, until, writes, type Going } from './self-act.ts'
import { follows, quietly, talk } from './table-talk.ts'
import { Hand, page, waits, works } from './web/hand.ts'
import { knows, orders, reads } from './web/orders.ts'
import { euros, NIGHTS, offersOf, pageAt, saysBooked, siteOf, STAYS, wantsPerson, type StayId } from './web/places.ts'
import { links } from './web/site.ts'

/** How far she is, and what was asked for since: what else is said meanwhile is done, and then she goes on from there. */
const far = { part: 0, breakfast: false, isBooked: false }

/** The browser there is, open, and with her beside it. */
export function opensBrowser(): Browser {
  const browser = browserNow()
  if (!browser) throw new Error('Nobody mounted the browser')
  browser.withHer()
  if (!browser.isSeen) browser.open()
  return browser
}
/** By hand: the page that was written there, or where one was. */
export const browses = (address: string | null): (() => void) =>
  act((_a) => {
    const browser = browserNow()
    if (address === null) browser?.open()
    else browser?.opens(pageAt(address))
    return Promise.resolve()
  })
/** What drives it on this page (src/next/browser/driver.ts). */
export function webOf(asked: (text: string) => void): Driver {
  // From where she is on it, a link opens behind the page; from a hand of the person's, one goes there.
  links.goes = (to) => browserNow()?.opens(pageAt(to), page.isHers)
  return {
    goes: pageAt,
    offers: offersOf,
    orders,
    reads,
    knows,
    touched: takesPage,
    asks: asked,
    talks: () => directorNow()?.talks(),
    ends: () => directorNow()?.ends(),
  }
}
/** Touched while she is on it, it is the person's, and she waits; with nobody on it, it is only used. */
function takesPage(): void {
  if (page.isYours || !isGoing() || now().her?.is !== 'check') return
  page.isYours = true
  note('You took the page', 'stop')
}

/* ── What she reads ── */
const READ: Readonly<Record<StayId, Readonly<Record<'night' | 'breakfast', string>>>> = {
  mill: { night: 'Only the river at night', breakfast: 'Only the river, and breakfast' },
  alta: { night: 'Asleep by ten', breakfast: 'No breakfast' },
  vega: { night: 'Trains until one', breakfast: 'Trains until one, and breakfast' },
}
type Part = (browser: Browser, a: Going) => Promise<void>
/** What there is: her nights, what costs too much away, and then the three that could be it, each opened behind this one. */
const looksAtList: Part = async (browser, a) => {
  const [hand, list] = [new Hand(browser, a), siteOf('list')]
  await hand.goes(list, 'is going to staynear.example')
  if (!list.at('.cookies').hasAttribute('data-gone')) {
    works('is saying no to cookies')
    await hand.pushes(list, '.needed')
    note('Said no to the cookies that aren’t needed')
  }
  if (!list.at('.when').hasAttribute('data-set')) {
    works('is choosing your nights')
    for (const what of ['.when', '[data-day="15"]', '[data-day="17"]']) await hand.pushes(list, what)
    await pause(300, a)
  }
  if (list.at('[data-only="price"]').ariaPressed !== 'true') {
    works('is leaving out what costs more')
    await hand.pushes(list, '[data-only="price"]')
    await pause(420, a)
  }
  works('is opening the ones that are near')
  for (const id of ['mill', 'alta', 'vega'] as const) {
    if (browser.has(id)) continue
    await hand.reads(list, `[data-row="${id}"] [data-r="far"]`)
    await hand.pushes(list, `[data-row="${id}"] h3 a`)
    browser.notes(id, `${euros(STAYS[id].price)}, ${STAYS[id].walk}`)
    await pause(320, a)
  }
}
/** What it is like there at night, from the page of the place itself: what guests say goes before what the house does. */
const asksOf =
  (id: StayId): Part =>
  async (browser, a) => {
    const [hand, site] = [new Hand(browser, a), siteOf(id)]
    await hand.goes(site, `is asking ${STAYS[id].name} about the nights`)
    if (id === 'vega' && tale.person && !(await isPerson(browser, a))) return
    await hand.reads(site, '[data-r="night"]')
    browser.notes(id, READ[id].night)
    await pause(420, a)
    if (far.breakfast) await asksBreakfast(id, browser, a)
  }
async function asksBreakfast(id: StayId, browser: Browser, a: Going): Promise<void> {
  const [hand, site] = [new Hand(browser, a), siteOf(id)]
  await hand.goes(site, 'is looking for breakfast')
  await hand.reads(site, '[data-r="breakfast"]')
  browser.notes(id, READ[id].breakfast)
  await pause(320, a)
}
/** A page may want a person, and she isn't one: she says so, and it is theirs until it is done. */
async function isPerson(browser: Browser, a: Going): Promise<boolean> {
  tale.person = false
  const passes = wantsPerson('vega')
  browser.isYours(true)
  note('The page asked for a person: she stepped back')
  hers('wait', '', {
    name: 'This page wants a person.',
    short: 'Press it there, and Sophia goes on.',
    acts: [quietly('Leave this one out', passes.leave)],
  })
  const was = { person: false }
  await until(a, (go) => {
    void passes.done.then((is) => {
      was.person = is
      go()
    })
  })
  browser.isYours(false)
  if (!was.person) browser.shuts('vega')
  works(`is asking ${STAYS.vega.name} about the nights`)
  return was.person
}
/** She is at the page of the one up the steps as something more is asked for. */
const withBreakfast: Part = async (browser, a) => {
  if (now().talks && !far.breakfast) {
    const at = now().her?.at ?? null
    const heard = hearsMore(a)
    await pause(60, a)
    hers('listen', 'is listening', { at })
    await heard
  }
  if (far.breakfast) await leavesOut(browser, a)
}
async function hearsMore(a: Going): Promise<void> {
  await hears('y21', a)
  far.breakfast = true
}
/** What she has read already is answered from that, and the page of the one that has none is closed. */
async function leavesOut(browser: Browser, a: Going): Promise<void> {
  if (browser.has('vega') && far.part > 2) browser.notes('vega', READ.vega.breakfast)
  if (!browser.has('alta')) return
  await asksBreakfast('alta', browser, a)
  await tells('z42', a, { alta: () => works('is speaking', siteOf('alta').at('[data-r="breakfast"]')) })
  browser.shuts('alta')
  note('Closed Casa Alta: they don’t serve breakfast')
  await pause(420, a)
}
/** The pages themselves side by side, each where she read what counts; and she says which she would take. */
const compares: Part = async (browser, a) => {
  await waits(browser, a)
  const ids = (['mill', 'alta', 'vega'] as const).filter((id) => browser.has(id))
  works('is putting them side by side', browser.piece('view'))
  browser.stands(ids)
  await pause(760, a)
  const hand = new Hand(browser, a)
  await Promise.all(ids.map((id) => hand.rolls(siteOf(id), '[data-r="night"]')))
  const at = (what: string) => () => {
    void hand.rolls(siteOf('mill'), what)
    works('is speaking', siteOf('mill').at(what))
  }
  await tells(far.breakfast ? 'z43' : 'z46', a, {
    mill: at('h1'),
    river: at('[data-r="night"]'),
    breakfast: at('[data-r="breakfast"]'),
  })
  note('Looked at four pages for where to stay')
}
const PARTS: readonly Part[] = [
  looksAtList,
  async (_browser, a) => {
    await tells('z41', a)
  },
  asksOf('vega'),
  asksOf('alta'),
  withBreakfast,
  asksOf('mill'),
  compares,
]
/** From where she is to the end; what else is asked for meanwhile is done, and she goes on by herself. */
async function goesOnLooking(a: Going): Promise<void> {
  const browser = opensBrowser()
  talk.left = { what: 'looking for a place', goesOn: goesOnLooking }
  for (let part = PARTS[far.part]; part; part = PARTS[far.part]) {
    await part(browser, a)
    far.part += 1
  }
  talk.left = null
  if (now().talks || far.isBooked) return
  asks([
    { label: 'Book the Mill House', run: follows('y22', (b) => booksStay(b)) },
    quietly(
      'I’ll look myself',
      follows('y20', () => Promise.resolve()),
    ),
  ])
}
export async function findsStay(a: Going): Promise<void> {
  if (far.part >= PARTS.length) {
    opensBrowser()
    return writes('The pages are all here, as I left them.', a)
  }
  if (far.part === 0) await tells('z40', a)
  await goesOnLooking(a)
}

/* ── One of them is taken ── */
/** How it is booked: she fills it in, and the press that books is the person's. */
export async function booksStay(a: Going, id: StayId = 'mill'): Promise<void> {
  const browser = opensBrowser()
  const [site, hand] = [siteOf(id), new Hand(browser, a)]
  if (far.isBooked) return writes('It’s booked already. I’d leave it as it is.', a)
  talk.left = null
  far.part = PARTS.length
  await hand.goes(site, `is filling in what ${STAYS[id].name} asks`)
  await hand.rolls(site, '.book form')
  for (const [name, text] of [
    ['from', 'Friday 15'],
    ['to', 'Sunday 17'],
    ['name', 'Mara'],
    ['mail', 'mara@sophia.test'],
  ] as const)
    await hand.writes(site, name, text)
  const pressed = new Promise<void>((done) => site.at('.books').addEventListener('click', () => done(), { once: true }))
  await tells('z44', a, { nothing: () => nudge(site.at('.books')) })
  browser.isYours(true)
  hers('wait', '', {
    name: 'The last press is yours.',
    short: `${String(NIGHTS)} nights, ${euros(STAYS[id].price * NIGHTS)}. You pay there.`,
    acts: [
      quietly(
        'Not now',
        follows('y22', () => Promise.resolve(leavesIt(browser))),
      ),
    ],
  })
  await until(a, (go) => void pressed.then(go))
  browser.isYours(false)
  far.isBooked = true
  saysBooked(id)
  browser.notes(id, `Booked, ${STAYS[id].number}`)
  note(`You booked ${STAYS[id].name}. Simulated: nothing left this page`)
  glad()
  await tells('z45', a)
}
function leavesIt(browser: Browser): void {
  browser.isYours(false)
  note('You left it unbooked')
}

/* ── What is asked of it ── */
const BREAKFASTS = /\bbreakfast\b/u
const BOOKS = /\b(?:book|take)\b.*\b(?:it|that one|mill|alta|vega)\b/u
const NAMED = /\b(mill|alta|vega)\b/u
const WHERE = /\bwhere did (?:you|it)\b|\bhow do you know\b|\bshow me where\b/u
const BESIDE = /\bside by side\b|\bcompare\b/u
const OPENS = /\bopen (?:the |a |your )?(?:browser|page|web)\b/u
const PAGES = /\b(?:pages?|tabs?|browser)\b/u
/** While they are seen, or are named as what they are. */
function pagesAsked(text: string): Heard | null {
  const browser = browserNow()
  return browser && (browser.isSeen || PAGES.test(text)) ? browser.hears(text) : null
}
/** It is about the pages themselves: she goes to the one that is meant, does it, and says what was done. */
async function doesIt({ at, does }: Heard, a: Going): Promise<void> {
  const tab = at === null ? null : browserNow()?.tabOf(at)
  if (tab) {
    works('is going back to it', tab)
    await pause(460, a)
  }
  const says = does()
  if (says !== '') await writes(says, a)
}
const isStay = (id: string | undefined): id is StayId => id !== undefined && id in STAYS
/** Breakfast is asked for once she has been at it. */
function breakfastToo(browser: Browser): (a: Going) => Promise<void> {
  return async (a) => {
    far.breakfast = true
    opensBrowser()
    if (far.part <= PARTS.indexOf(withBreakfast)) return
    await leavesOut(browser, a)
    await asksBreakfast('mill', browser, a)
    await writes('The Mill House has it in the price, and so has Hotel Vega.', a)
  }
}
/** Where she read it is shown. */
const readAt =
  (id: StayId) =>
  async (a: Going): Promise<void> => {
    const hand = new Hand(opensBrowser(), a)
    siteOf(id).at('[data-r="night"]').removeAttribute('data-lit')
    await hand.goes(siteOf(id), 'read it here')
    await hand.reads(siteOf(id), '[data-r="night"]')
  }
/** Of what she found: more to look for, one of them taken, all of them side by side, or where she read it. */
function placesAsked(text: string, browser: Browser): ((a: Going) => Promise<void>) | null {
  const named = NAMED.exec(text)?.[1]
  const id = isStay(named) ? named : 'mill'
  if (BREAKFASTS.test(text) && !far.breakfast) return breakfastToo(browser)
  if (BOOKS.test(text)) return (a) => booksStay(a, id)
  if (BESIDE.test(text)) return (a) => compares(browser, a)
  return WHERE.test(text) ? readAt(id) : null
}
/** What is asked of the browser, of its pages, or of what is on them; null where it is none of that. */
export function stayAsked(text: string): ((a: Going) => Promise<void>) | null {
  if (OPENS.test(text)) return () => Promise.resolve(browses(null)())
  const heard = pagesAsked(text)
  if (heard) return (a) => doesIt(heard, a)
  const browser = browserNow()
  // From when she begins to look, and not only once she has something.
  const isAtIt = far.part > 0 || talk.left?.goesOn === goesOnLooking
  return browser && isAtIt ? placesAsked(text, browser) : null
}
