// Where her light is on what the live space makes: the trip, their week, a list, options, the weather. Each of them only draws itself; she is where
// something of it has just come, and it is uncovered as she gets there; as she speaks she is at what she names (src/next/self/says-name.ts). What the board makes tells
// by itself where she is (live-board-card.ts), and so does the letter. Nothing here is known of any one of them.
import { calm } from '../src/features/home/moves.ts'
import { glad, thingOf } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import type { Named, Point, Thing } from '../src/next/self/types.ts'
import { isBoards } from './live-board.ts'
import { alive } from './live-board-hand.ts'
import { named } from '../src/next/self/says-name.ts'
import { isWorking } from './live-draft.ts'

/** What a sheet is made of, as it comes: a line, a picture, a map. What is in another of them comes with it. */
const PIECES = 'li, p, h2, h3, figure, section, tr, .live-ground, .self-block'
const LEAST = 14
/** So many of them she goes to one by one; of more than that, only to the first. */
const MANY = 14
const visible = (el: Element): boolean => {
  const r = el.getBoundingClientRect()
  return r.width > LEAST && r.height > LEAST && r.top < window.innerHeight && r.bottom > 0
}
/** As it is laid out: while a sheet is born, and still small, all of it is there already. */
const isThere = (el: HTMLElement): boolean => el.offsetWidth > LEAST && el.offsetHeight > LEAST
function piecesOf(el: HTMLElement): readonly HTMLElement[] {
  const all = [...el.querySelectorAll<HTMLElement>(PIECES)].filter(isThere)
  return all.filter((one) => !all.some((other) => other !== one && other.contains(one)))
}
const keyOf = (el: HTMLElement): string => `${el.className} ${el.textContent.slice(0, 90)}`

/* ── What has just come ── */
/** From one to the next, and altogether no longer than that; and so long she stays at the last. */
const [EACH, ALL, STAYS] = [300, 2400, 1100]
const FLIES = 260
interface Stop {
  el: HTMLElement
  /** When she is there. */
  at: number
}
let stops: readonly Stop[] = []
const known = new WeakMap<Thing, Set<string>>()
const COMES = [
  { opacity: 0, transform: 'translateY(16px)' },
  { opacity: 1, transform: 'none' },
]
/** They are uncovered one after another, each as she gets there. */
function goesTo(fresh: readonly HTMLElement[]): void {
  const began = Math.max(performance.now() + FLIES, (stops.at(-1)?.at ?? 0) + 120)
  const each = Math.min(EACH, ALL / fresh.length)
  const added = fresh.map((el, i) => ({ el, at: began + i * each }))
  stops = [...stops.filter(({ el }) => el.isConnected), ...added]
  if (calm()) return
  for (const { el, at } of added)
    el.animate(COMES, {
      duration: 520,
      delay: at - performance.now(),
      easing: 'cubic-bezier(0.2, 1.1, 0.4, 1)',
      fill: 'backwards',
    })
}
let worked = 0
/** Since when she has been at it, and whether something of it has come: once all of it is there she is glad of it, if it took her a while. */
let since: number | null = null
let came = false
const A_WHILE = 4000
const ENDS_BADLY: ReadonlySet<string> = new Set(['stopped', 'stuck', 'offline', 'yours'])
function isGladOf(): void {
  if (isWorking()) {
    since ??= performance.now()
    worked = performance.now()
    return
  }
  // Between one part of it and the next nothing goes on for a moment.
  if (since === null || performance.now() - worked < 700) return
  if (stops.some(({ at }) => performance.now() < at + STAYS)) return
  if (came && worked - since > A_WHILE && !ENDS_BADLY.has(now().her?.is ?? '')) glad()
  since = null
  came = false
}
/** What of it wasn't there before; whatever one opens or moves by hand is no work of hers. */
function looks(thing: Thing): void {
  const all = piecesOf(thing.el)
  const before = known.get(thing)
  known.set(thing, new Set([...(before ?? []), ...all.map(keyOf)]))
  if (!before && thing.versions.length > 0) return
  const fresh = all.filter((el) => before?.has(keyOf(el)) !== true)
  if (fresh.length === 0 || performance.now() - worked > 600 || now().her?.at || thing.herAt) return
  // What is still to come is none of it.
  if (thing.own !== true) came = true
  goesTo(fresh.slice(0, MANY))
}
/** Beside the beginning of it, and over a map as the way is laid. */
function besides(el: HTMLElement): Point | null {
  if (!el.isConnected || !visible(el)) return null
  const r = el.getBoundingClientRect()
  if (el.classList.contains('live-ground')) return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.45 }
  // Beside it, so that no letter of it is under her.
  return { x: r.left - 17, y: r.top + Math.min(15, r.height / 2) }
}
/** On her way through what has come; at the last of it while she goes on with it. */
function comesTo(): Point | null {
  const t = performance.now()
  const next = stops.findLast(({ at }) => t >= at - FLIES) ?? stops[0]
  if (!next) return null
  const isOver = stops.every(({ at }) => t > at + STAYS)
  if (isOver && !isWorking()) {
    stops = []
    return null
  }
  return (t > next.at + STAYS ? gapOf(next.el) : null) ?? besides(next.el)
}
/** What is still to come has its place kept free on the sheet: it is there she thinks, until it comes. */
const GAP = '.live-trip-steps:empty, .live-draft-gap'
function gapOf(el: HTMLElement): Point | null {
  const sheet = el.closest('.self-thing')?.getBoundingClientRect()
  const gap = el.closest('.self-thing')?.querySelector(GAP)?.getBoundingClientRect()
  if (!sheet || !gap || gap.width < 120) return null
  const t = calm() ? 0 : performance.now() / 1000
  // What is laid out by the rest of its sheet has no height of its own until it comes.
  const [top, tall] = gap.height > 80 ? [gap.top, gap.height] : [sheet.top + sheet.height * 0.3, sheet.height * 0.42]
  return {
    x: gap.left + gap.width * (0.5 + Math.sin(t * 0.8) * 0.28),
    y: top + tall * (0.5 + Math.sin(t * 1.5) * 0.3),
  }
}

/* ── What she names ── */
const NAMES = 'h2, h3, h4, strong, b, dt, th'
/** What of it can be named, and where each is: what it says itself, or what stands on it in letters of its own. */
const namedOf = (thing: Thing): readonly Named[] =>
  thing.canName?.() ??
  [...thing.el.querySelectorAll(NAMES)].filter(visible).map((el) => ({ says: el.textContent, at: () => beside(el) }))
function beside(el: Element): Point | null {
  const r = el.getBoundingClientRect()
  return r.width === 0 ? null : { x: r.left - 14, y: r.top + r.height / 2 }
}
/** So long after it was named she is still there. */
const NAMED = 1500
let told: { at: Named['at']; until: number } | null = null
let heardAs = ''
function names(thing: Thing): void {
  const line = now().live.at(-1)
  if (line?.who !== 'sophia' || line.shown === 0) return
  // What was said to its end a while ago isn't said now.
  if (line.shown >= line.words.length && heardAs === `${line.key} ${String(line.shown)}`) return
  heardAs = `${line.key} ${String(line.shown)}`
  const all = namedOf(thing)
  const nth = named(
    line.words.slice(0, line.shown).join(' '),
    all.map(({ says }) => says),
  )
  const is = nth === null ? null : all[nth]
  if (is) told = { at: is.at, until: performance.now() + NAMED }
}
function toldAt(): Point | null {
  if (!told || performance.now() > told.until) return null
  return told.at()
}
/** What she made, or changed, just now is what she speaks of next: she goes on being there, by the beginning of it, while she names nothing of it. */
const JUST = 9000
/** She takes a moment before she speaks of it. */
const SOON = 2600
let wasAt = -Infinity
/** Her line comes after that, and soon. */
function isNext(thing: Thing): boolean {
  const { her, live } = now()
  const [last, line] = [thing.versions.at(-1), live.at(-1)]
  if (her?.is !== 'speak' || line?.who !== 'sophia' || !last) return false
  const after = line.at.getTime() - last.when.getTime()
  return after > 0 && after < JUST
}
function speaksOf(thing: Thing): Point | null {
  if (thing.own === true || thing.versions.at(-1)?.by !== 'sophia') return null
  if (!isNext(thing) && performance.now() - wasAt > SOON) return null
  const el = thing.el.querySelector('h1, h2, h3')
  return el && visible(el) ? beside(el) : (thing.canName?.()[0]?.at() ?? null)
}

/** Between one thing she is at and the next she doesn't go back to her place. */
const BETWEEN = 600
let held: { is: Point; at: number; on: string | null } | null = null
/** Where she is, whoever speaks; null for her own place. */
function hand(): Point | null {
  const [is, on] = [placeNow(), now().open]
  if (is) held = { is, at: performance.now(), on }
  else if (held && (held.on !== on || performance.now() - held.at > BETWEEN)) held = null
  return held?.is ?? null
}
/** What she names comes first, and then what she is at. */
function placeNow(): Point | null {
  const thing = thingOf(now().open)
  if (!thing) return null
  const speaks = now().her?.is === 'speak' ? toldAt() : null
  if (speaks) return alive(speaks, 3)
  const { herAt } = thing
  if (herAt) return herAt
  return alive(isBoards(thing.id) ? toldAt() : (comesTo() ?? toldAt() ?? speaksOf(thing)), 4)
}
const LOOKS = 90
/** It is looked at as often as one sees it, and nothing has to tell of itself. */
export function startHand(): void {
  let last: Thing | null = null
  window.setInterval(() => {
    const { open } = now()
    if (now().hand !== hand) set({ hand })
    isGladOf()
    const thing = open === null ? undefined : thingOf(open)
    if (!thing) return
    if (thing !== last) {
      last = thing
      stops = []
      told = null
    }
    // On Home it is asked where she is before this is: when she was at it last is known here.
    if (thing.herAt || now().her?.at?.()) wasAt = performance.now()
    if (!isBoards(thing.id)) looks(thing)
    names(thing)
  }, LOOKS)
}
