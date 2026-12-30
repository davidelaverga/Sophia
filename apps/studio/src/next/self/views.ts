// Where everything in the person's own space stands (docs/plans/personal-face-to-face.md): face to face, which is now; and everything that
// was said and made, as one page. The same pieces are in both, each with a place of its own. It reads how large they are, and moves
// nothing (stage.ts does).
import { TWO } from './acts.ts'
import type { Thing, Who } from './types.ts'

export type Size = 'said' | 'big' | 'middle' | 'small' | 'read'
/** One piece of what there is, in the order it came: what was said, a day's name, what goes with it, or something she made. */
export interface Item {
  key: string
  el: HTMLElement
  kind: 'said' | 'day' | 'more' | 'thing'
  who: Who | null
  /** It is of now, and not of what was before. */
  now: boolean
  /** Too long to be said large: it is read. */
  long: boolean
  thing: Thing | null
  /** It is on its way to her, and not with her yet. */
  way?: boolean
  /** One of the ways something is shown, to choose from. */
  sample?: boolean
  /** Nothing of the talk: it has no place among what was said. */
  apart?: boolean
}
export interface Place {
  x: number
  y: number
  s?: number
  o: number
  /** It goes with the page as that rolls. */
  scrolls?: boolean
  /** Put away behind the field, by its name. */
  mini?: boolean
}
export interface Beside {
  x: number
  y: number
  w: number
  /** In a line, on a phone. */
  row: boolean
  scrolls: boolean
  /** As high as it goes as the page rolls. */
  least: number
}
export interface Laid {
  orb: { x: number; y: number; r: number }
  her: { x: number; y: number }
  align: 'center' | 'left'
  at: ReadonlyMap<Item, Place>
  foot: { x: number; y: number; w: number }
  choices: { x: number; y: number; w: number; scrolls: boolean }
  margin: Beside | null
  /** How much of what is put away is seen over the field. */
  papers: number
  /** How far over the field the way to everything stands. */
  over: number
  /** Those that are put away and there is no room for: how many, and where that is said. */
  rest?: Rest | null
  /** Where what rolls ends; null where nothing does. */
  roll: { floor: number; now: number; least: number; most: number; to: number } | null
}
interface Rest {
  many: number
  x: number
  y: number
  w: number
}
export interface Asked {
  w: number
  h: number
  phone: boolean
  items: readonly Item[]
  open: Item | null
  /** Another one that is looked at with it. */
  also: Item | null
  /** Of the ways something is shown, the one that is spoken of. */
  leads: string | null
  /** The ways something is shown, to choose from; none where nothing is asked. */
  picks: readonly Item[]
  /** The one the pointer is over comes up. */
  up: string | null
  /** Those that are another by what was changed just now. */
  fresh: readonly string[]
  /** Those that are spoken of, by their keys. */
  calls: readonly string[]
  /** One that goes onto the one that is open. */
  lands: string | null
  her: HTMLElement
  choices: HTMLElement
  margin: HTMLElement
  /** How high the field is, and what is offered over it. */
  field: number
  hints: number
  /** There is more than what is now, and a way there. */
  more: boolean
  voice: boolean
  /** All that is put away is seen at once. */
  spreads: boolean
  /** The page is turned back, so far; null while it goes with the talk. */
  held: number | null
  /** Turned back to one piece of it. */
  back: string | null
  /** What is open is looked at, or worked on, and not what is said of it. */
  looks: boolean
  /** Where she works, on the page, for what is taller than the window. */
  works: { y: number } | null
}

const PAPERS = 46
/** In a low window, only their names. */
const NAMES = 32
/** Spoken of, it is seen a little more than the others, where nothing stands over them. */
const CALLED = 16
const risesOf = (c: Asked, item: Item) =>
  !c.calls.includes(item.key) || c.hints > 0 ? 0 : c.phone || isLow(c) ? CALLED / 2 : CALLED
/** Of the way down to the field, where what is on its way is seen: out of it, and not with her. */
const WAY_UP = 0.6
/** The way to everything: how high over the field, and how much of its width it takes. */
const OVER = 44
const WAY = 176
const clamp = (x: number, least: number, most: number) => Math.max(least, Math.min(most, x))
const isOpen = (c: Asked, item: Item) => c.open?.key === item.key
/** It is what is shown now in more than one way: it isn't put away meanwhile. */
const isAsked = (c: Asked, item: Item) => c.picks.some(({ thing }) => thing?.name === item.thing?.name)

/** Lower than this, a window has less of all that isn't what is said: a phone on its side, or a page seen twice as large. */
const LOW = 560
const isLow = (c: Asked) => c.h < LOW
/** A phone on its side. */
const LOWEST = 400
const GAP = 14
/** In a low window what is answered to isn't said again over its answer. */
const saysOf = (c: Asked, now: readonly Item[]) => (isLow(c) ? now.slice(-1) : now)
/** Higher than its room, it rolls in it. */
function rolls(el: HTMLElement, room: number | null): void {
  el.style.maxHeight = room === null ? '' : `${String(room)}px`
  el.toggleAttribute('data-rolls', room !== null)
}
/** At least so much of what she says is seen at once. */
const SEEN = 48
/** Where one was in something that rolls by itself: it is measured whole each time, and goes back there. */
const wasAt = new WeakMap<HTMLElement, number>()

/** As high as it is, so wide and in letters of that size. */
function measure(el: HTMLElement, w: number, size?: Size): number {
  if (el.hasAttribute('data-rolls')) wasAt.set(el, el.scrollTop)
  for (const name of ['data-cut', 'data-rolls']) el.removeAttribute(name)
  el.style.maxHeight = ''
  el.style.width = `${String(w)}px`
  // Called so and not `size`: the app’s sheets look at that all through the page, and each change of it had all of it reckoned anew.
  if (size) el.dataset['told'] = size
  return el.offsetHeight
}
/**
 * What is said has the room there is. What one said oneself is cut first, for one knows it, and all of it is a press away; and what she says
 * is rolled where it is, from its beginning. Nothing of either goes under what is at the foot.
 */
function fitted(items: readonly Item[], heights: readonly number[], room: number): readonly number[] {
  const all = [...heights]
  const more = () => all.reduce((n, h) => n + h + GAP, 0) - room
  if (more() <= 0) return all
  for (const [i, { who, el }] of items.entries()) {
    if (who !== 'you') continue
    el.toggleAttribute('data-cut', true)
    all[i] = el.offsetHeight
  }
  const hers = items.findLastIndex(({ who }) => who === 'sophia')
  const [el, h = 0] = [items[hers]?.el, all[hers]]
  if (!el || more() <= 0) return all
  // No line of it is cut through: it is rolled by whole ones.
  const line = Number.parseFloat(getComputedStyle(el.querySelector('p') ?? el).lineHeight) || 1
  all[hers] = Math.min(h, Math.max(1, Math.floor(Math.max(SEEN, h - more()) / line)) * line)
  el.style.maxHeight = `${String(all[hers])}px`
  el.toggleAttribute('data-rolls', true)
  el.scrollTop = wasAt.get(el) ?? 0
  return all
}
/** Nobody’s words: what there is to begin with. */
const isBegin = (item: Item): boolean => item.who === null
/** Rather said smaller than cut; and where there is no room even so, what there is to begin with is out of the way: one has begun. */
function wholeIn(
  now: readonly Item[],
  room: number,
  tall: (item: Item, isSmall: boolean) => number,
): readonly number[] {
  const isOver = (all: readonly number[]) => all.reduce((n, h) => n + h + GAP, 0) > room
  for (const item of now) if (isBegin(item)) item.el.removeAttribute('data-away')
  const whole = now.map((item) => tall(item, false))
  if (!isOver(whole)) return whole
  const small = now.map((item) => tall(item, true))
  if (!isOver(small)) return small
  for (const item of now) if (isBegin(item)) item.el.toggleAttribute('data-away', true)
  return small.map((h, i) => (now[i] && isBegin(now[i]) ? -GAP : h))
}
/** What is by her name is as it will be seen before it is measured. */
function sets(her: HTMLElement, align: Laid['align'], width: string): void {
  her.dataset['align'] = align
  her.style.width = width
}
const shows = (el: HTMLElement) => el.childElementCount > 0
const natural = (thing: Thing, c: Asked) => (c.phone ? c.w - 28 : thing.wide)

/** As wide as that, or as its height leaves it: what is seen whole keeps its shape, and is smaller where there is less room. */
function widthOf({ thing, el }: Item, wide: number, tall: number): number {
  el.style.width = `${String(wide)}px`
  if (!thing?.keepsShape) return wide
  el.style.maxHeight = ''
  let w = wide
  // What is under it is as high however wide it is: twice is near enough.
  for (let i = 0; i < 2 && el.offsetHeight > tall; i++) {
    w *= tall / el.offsetHeight
    el.style.width = `${String(w)}px`
  }
  return w
}
const isAway = (c: Asked, item: Item) =>
  item.thing !== null &&
  !item.sample &&
  !isOpen(c, item) &&
  !(c.w >= TWO && c.also?.key === item.key) &&
  !isAsked(c, item)
/** Put away, so wide and so high, with its name over it. */
function away(c: Asked, item: Item, wide: number, tall: number): number {
  const w = item.thing ? natural(item.thing, c) : wide
  const s = wide / w
  item.el.style.width = `${String(w)}px`
  item.el.style.maxHeight = `${String(tall / s)}px`
  item.el.style.removeProperty('--least')
  return s
}

interface Shelf {
  /** How much of what is put away is seen over the field. */
  shown: number
  rest: Rest | null
}
/** One's notes, what is spoken of, and then the last there is; each where it was among the others. */
function firstOf(all: readonly Item[], most: number, calls: readonly string[]): readonly Item[] {
  const [notes, ...others] = all
  const last = others.toReversed()
  const first = [...last.filter(({ key }) => calls.includes(key)), ...last.filter(({ key }) => !calls.includes(key))]
  const seen = new Set([notes, ...first.slice(0, most - 1)])
  return all.filter((item) => seen.has(item))
}
/** Those that are read there, how many aren't, and how wide each is. */
function roomFor(all: readonly Item[], c: Asked, w: number) {
  // Beside the way to everything, where there is room for both; on a phone that stands over them.
  const room = w - 40 - (c.more && !c.phone ? WAY : 0)
  const fits = Math.max(2, Math.floor((room + 10) / ((c.phone ? 78 : 92) + 10)))
  const many = all.length > fits ? all.length - (fits - 1) : 0
  const seen = many > 0 ? firstOf(all, all.length - many, [...c.fresh, ...c.calls]) : all
  const slots = seen.length + (many > 0 ? 1 : 0)
  return { seen, many, slots, wide: Math.min(124, (room - (slots - 1) * 10) / slots) }
}
/**
 * What is put away stands behind the field, each by its name. Where they are more than can be read there, one's notes and the last of them do,
 * and the rest is one press away, all together.
 */
function papers(c: Asked, at: Map<Item, Place>, foot: Laid['foot']): Shelf {
  const all = c.items.filter((item) => isAway(c, item))
  if (all.length === 0) return { shown: 0, rest: null }
  const shown = isLow(c) ? NAMES : PAPERS
  const { seen, many, slots, wide } = roomFor(all, c, foot.w)
  const isUp = ({ key }: Item) => c.up === key || c.fresh.includes(key)
  const xOf = (i: number) => foot.x + 24 + i * (wide + 10)
  const rest = many > 0 ? { many, x: xOf(slots - 1), y: foot.y - shown, w: wide } : null
  for (const item of all) {
    const [i, up] = [seen.indexOf(item), isUp(item)]
    const s = away(c, item, wide, up ? 400 : shown + CALLED + Math.min(48 - CALLED, c.field - 10 - CALLED))
    const rises = up ? Math.min(112, item.el.offsetHeight * s - 8) : shown + risesOf(c, item)
    // As long as that, whatever is on it: its foot is behind the field.
    item.el.style.setProperty('--least', `${String((rises + 8) / s)}px`)
    // One there is no room for is with the rest, and comes out from there.
    if (i < 0) at.set(item, { x: rest?.x ?? 0, y: foot.y, s, o: 0 })
    else at.set(item, { x: xOf(i), y: foot.y - rises, s, o: 1, mini: true })
  }
  return { shown, rest }
}

/** The widest they can be for all of them to be seen, and how many a line has. */
function gridOf(many: number, w: number, h: number): { wide: number; tall: number; cols: number; fits: number } {
  const gap = 14
  for (let wide = 168; ; wide -= 8) {
    const [tall, cols] = [Math.round(wide * 0.74), Math.floor((w + gap) / (wide + gap))]
    const fits = cols * Math.floor((h + gap) / (tall + gap))
    if (fits >= many || wide <= 80) return { wide, tall, cols: Math.min(cols, many), fits: Math.max(1, fits) }
  }
}
/** How narrow and how wide one is there, for how high it is; and the highest a line of them is, and the lowest. */
const SHAPE = { least: 0.78, most: 2.5 }
const LINE = { most: 196, least: 92, step: 8 }
interface Line {
  /** Each with its width. */
  all: readonly (readonly [Item, number])[]
  w: number
}
/** Each as it is, a letter narrow and a week wide, in lines as high as lets all of them be seen. */
function linesOf(c: Asked, all: readonly Item[], w: number, h: number): { tall: number; lines: readonly Line[] } {
  const shapes = all.map((item) => {
    const wide = item.thing ? natural(item.thing, c) : LINE.most
    item.el.style.width = `${String(wide)}px`
    item.el.style.maxHeight = ''
    return clamp(wide / Math.max(1, item.el.offsetHeight), SHAPE.least, SHAPE.most)
  })
  for (let tall = LINE.most; ; tall -= LINE.step) {
    const lines: { all: [Item, number][]; w: number }[] = []
    for (const [i, item] of all.entries()) {
      const wide = tall * (shapes[i] ?? 1)
      const last = lines.at(-1)
      if (last && last.w + GRID + wide <= w) {
        last.all.push([item, wide])
        last.w += GRID + wide
      } else lines.push({ all: [[item, wide]], w: wide })
    }
    if (lines.length * (tall + GRID) <= h + GRID || tall <= LINE.least) return { tall, lines }
  }
}
const GRID = 18
const CALLS = 1.1
/** Its name is over it, and what is on it begins under that. */
const NAME = 30
/** All that is put away, each in its own shape, where all of it can be seen so. */
function spreadAsIs(c: Asked, standing: Standing, room: { top: number; floor: number; w: number }): boolean {
  const all = c.items.filter((item) => isAway(c, item))
  const { tall, lines } = linesOf(c, all, room.w, room.floor - room.top)
  if (lines.length * (tall + GRID) - GRID > room.floor - room.top) return false
  let y = room.top + (room.floor - room.top - lines.length * (tall + GRID) + GRID) * 0.36
  for (const line of lines) {
    let x = (c.w - line.w) / 2
    for (const [item, wide] of line.all) {
      // The one that is spoken of is a little nearer than the others.
      const k = c.calls.includes(item.key) ? CALLS : 1
      const s = away(c, item, wide * k, tall * k)
      item.el.style.setProperty('--least', `${String((tall * k) / s)}px`)
      item.el.style.setProperty('--head', `${String(NAME / s)}px`)
      standing.at.set(item, { x: x - (wide * (k - 1)) / 2, y: y - (tall * (k - 1)) / 2, s, o: 1, mini: true })
      x += wide + GRID
    }
    y += tall + GRID
  }
  return true
}

/** She is over all of it, and so is what she says of one that was asked for by its name; where what is under that begins. */
function overAll(c: Asked, { at, now }: Standing, pad: number) {
  const r = isLow(c) ? 14 : 26
  sets(c.her, 'center', '')
  const y = 12 + 2 * r + 12
  const below = y + c.her.offsetHeight + 6
  const says = c.calls.length > 0 ? now.findLast((item) => item.who === 'sophia') : undefined
  const w = Math.min(c.w - 2 * pad, 760)
  const top = below + 8 + (says ? measure(says.el, w, 'said') + 8 : 0)
  if (says) at.set(says, { x: (c.w - w) / 2, y: below, o: 1 })
  return { top, orb: { x: c.w / 2, y: 12 + r, r }, her: { x: (c.w - c.her.offsetWidth) / 2, y } }
}
/** All that is put away, out over the canvas: she is over it, and what is pressed is opened. */
function spread(c: Asked, standing: Standing): Laid {
  const { at, foot } = standing
  // The way back to now is under them.
  const floor = foot.y - OVER - c.hints - 12
  const pad = c.phone ? 18 : 60
  const w = Math.min(c.w - 2 * pad, 1240)
  const { top, orb, her } = overAll(c, standing, pad)
  const isAsIs = !c.phone && spreadAsIs(c, standing, { top, floor, w })
  return {
    orb,
    her,
    at,
    foot,
    over: OVER,
    papers: 0,
    rest: isAsIs ? null : spreadAlike(c, standing, { top, floor, w }),
    align: 'center',
    margin: null,
    roll: null,
    choices: { x: pad, y: floor, w, scrolls: false },
  }
}
/** All alike, as large as lets them be seen: those there is no room for even so are counted, where the next would be. */
function spreadAlike(
  c: Asked,
  { at, foot }: Standing,
  { top, floor, w }: { top: number; floor: number; w: number },
): Rest | null {
  const all = c.items.filter((item) => isAway(c, item))
  const { wide, tall, cols, fits } = gridOf(all.length, w, floor - top)
  // The last of them are seen first; what doesn't fit even so is where it was made, in everything that was said.
  const seen = all.length > fits ? all.slice(-(fits - 1)) : all
  const cells = seen.length < all.length ? fits : seen.length
  const lines = Math.ceil(cells / cols)
  const y0 = top + Math.max(0, (floor - top - lines * (tall + 14) + 14) * 0.4)
  const cell = (i: number) => {
    const line = Math.floor(i / cols)
    const inIt = Math.min(cols, cells - line * cols)
    const x0 = (c.w - inIt * (wide + 14) + 14) / 2
    return { x: x0 + (i % cols) * (wide + 14), y: y0 + line * (tall + 14) }
  }
  for (const item of all) {
    const i = seen.indexOf(item)
    const s = away(c, item, wide, tall)
    if (i < 0) at.set(item, { x: foot.x, y: foot.y, s, o: 0 })
    else at.set(item, { ...cell(i), s, o: 1, mini: true })
  }
  return seen.length < all.length ? { many: all.length - seen.length, ...cell(cells - 1), w: wide } : null
}

const footOf = (c: Asked): Laid['foot'] => {
  const w = Math.min(c.w - (c.phone ? 16 : 40), 640)
  // Under it is that she is an AI, and where help is.
  return { x: (c.w - w) / 2, y: c.h - 28 - c.field, w }
}

/** It is as large as the one it goes onto, and over it. */
function onto(c: Asked, at: Map<Item, Place>): void {
  const item = c.items.find(({ key }) => key === c.lands)
  const to = c.open && at.get(c.open)
  if (!item || !to || !c.open) return
  const s = c.open.el.offsetWidth / item.el.offsetWidth
  item.el.style.maxHeight = `${String(c.open.el.offsetHeight / s)}px`
  at.set(item, { x: to.x, y: to.y, s, o: 1 })
}

/** On a phone, or a phone on its side, there is room for what is open, or asked, or for what is put away. */
function hasPapers(c: Asked): boolean {
  if (c.spreads && c.open === null) return false
  if (c.h < LOWEST && shows(c.choices)) return false
  return c.open === null || !(c.phone || c.h < LOWEST)
}
/** Face to face: she, and one thing at a time. */
export function face(c: Asked): Laid {
  const [at, foot] = [new Map<Item, Place>(), footOf(c)]
  const { shown: shelf, rest } = hasPapers(c) ? papers(c, at, foot) : { shown: 0, rest: null }
  const over = c.phone && c.more && shelf + c.hints > 0 ? shelf + c.hints + OVER : OVER
  const floor = foot.y - shelf - c.hints - 18 - (over > OVER ? 30 : 0)
  c.her.style.maxWidth = ''
  const now = c.items.filter((item) => item.now && !item.thing)
  const laid = viewOf(c)(c, { at, foot, shelf, over, floor, now })
  if (c.open) onto(c, at)
  return { ...laid, rest: laid.rest ?? rest }
}
const isPlace = (item: Item | null): boolean => item?.thing?.isPlace === true
function ofOpen(c: Asked, open: Item) {
  if (c.phone) return c.h < LOWEST && !shows(c.choices) ? lowest : under
  return isPlace(open) ? within : beside
}
function viewOf(c: Asked): (c: Asked, standing: Standing) => Laid {
  if (c.picks.length > 0) return c.leads === null ? apart : led
  if (c.open && c.also && c.w >= TWO) return both
  if (c.open) return ofOpen(c, c.open)
  return c.spreads ? spread : alone
}

interface Standing {
  at: Map<Item, Place>
  foot: Laid['foot']
  shelf: number
  over: number
  floor: number
  now: readonly Item[]
}
/** Only what is said: she is in the middle, as large as that leaves her, and it under her. */
function alone(c: Asked, { at, foot, shelf, over, floor, now: all }: Standing): Laid {
  const now = saysOf(c, all)
  const w = Math.min(c.w - (c.phone ? 44 : 120), 760)
  const long = now.some((item) => item.long)
  const sizeOf = (item: Item, isSmall: boolean): Size =>
    item.who === 'sophia' ? (long || isSmall ? 'read' : 'big') : 'said'
  sets(c.her, 'center', '')
  c.choices.style.width = `${String(w)}px`
  const [room, card] = [floor - 20, c.her.offsetHeight + 22]
  const [least, most] = [isLow(c) ? 20 : c.phone ? 34 : 46, c.phone ? 66 : 96]
  // What she asks is answered there: it is never out of the way, however little room there is.
  const choices = shows(c.choices) ? c.choices.offsetHeight + 24 : 0
  const has = room - card - choices - 2 * least - 34
  const heights = fitted(
    now,
    wholeIn(now, has, (item, isSmall) => measure(item.el, w, sizeOf(item, isSmall))),
    has,
  )
  const words = heights.reduce((n, h) => n + h + GAP, 0) + choices
  const r = clamp((room - words - card - 40) / 2, least, most)
  const top = Math.max(10, (room - words - card - 2 * r - 24) * 0.46)
  let y = top + 2 * r + 20
  const her = { x: c.w / 2 - c.her.offsetWidth / 2, y }
  y += card
  for (const [i, item] of now.entries()) {
    at.set(item, { x: (c.w - w) / 2, y, o: 1 })
    // What isn't with her yet is between the two, half the way up.
    if (item.way)
      at.set(item, { x: (c.w - w) / 2, y: Math.max(y, y + (foot.y - y - (heights[i] ?? 0)) * WAY_UP), o: 1 })
    y += (heights[i] ?? 0) + GAP
  }
  return {
    orb: { x: c.w / 2, y: top + r, r },
    her,
    at,
    foot,
    align: 'center',
    margin: null,
    papers: shelf,
    over,
    roll: null,
    choices: { x: (c.w - w) / 2, y: y + 10, w, scrolls: false },
  }
}

/** What is spent around the two, so that they are as large as they can be: less where there is less. */
function sparesOf(c: Asked) {
  if (isLow(c)) return { r: 15, pad: 16, gap: 16, top: 2, size: 'small', says: 8, over: 8 } as const
  const of = { top: 12, size: 'middle', says: 18, over: 16 } as const
  return c.phone ? { ...of, r: 24, pad: 16, gap: 12 } : { ...of, r: 32, pad: 60, gap: 40 }
}
/** The two, side by side in that room and as large as it lets them be; how high they are there. */
function pairs(
  c: Asked,
  at: Map<Item, Place>,
  room: { x: number; y: number; w: number; h: number; gap: number },
): number {
  const wide = c.picks.map(({ thing }) => (thing ? natural(thing, c) : 0))
  for (const [i, { el }] of c.picks.entries()) {
    el.style.width = `${String(wide[i] ?? 0)}px`
    el.style.maxHeight = ''
  }
  const tall = Math.max(...c.picks.map(({ el }) => el.offsetHeight))
  const all = wide.reduce((n, one) => n + one, 0)
  const gaps = room.gap * (c.picks.length - 1)
  const s = Math.min((room.w - gaps) / all, room.h / tall, 1)
  let x = room.x + (room.w - all * s - gaps) / 2
  for (const [i, item] of c.picks.entries()) {
    const up = c.up === item.key ? 1.025 : 1
    const own = (wide[i] ?? 0) * s
    at.set(item, { x: x - (own * (up - 1)) / 2, y: room.y - (tall * s * (up - 1)) / 2, s: s * up, o: 1 })
    x += own + room.gap
  }
  return tall * s
}
/** Two ways to have one thing, one beside the other, as large as there is room for: she asks over them, and is answered under them. */
function apart(c: Asked, standing: Standing): Laid {
  if (c.h < LOWEST && c.w > c.h) return aside(c, standing)
  const { at, foot, shelf, over, floor, now } = standing
  const { r, pad, gap, top, size, says: after, over: before } = sparesOf(c)
  const w = Math.min(c.w - 2 * pad, 760)
  sets(c.her, 'center', '')
  c.choices.style.width = `${String(w)}px`
  let y = top + 2 * r + top
  const her = { x: c.w / 2 - c.her.offsetWidth / 2, y }
  y += c.her.offsetHeight + 4
  const says = now.findLast((item) => item.who === 'sophia')
  if (says) {
    const h = measure(says.el, w, size)
    at.set(says, { x: (c.w - w) / 2, y, o: 1 })
    y += h + after
  }
  // With nothing put away, the way to all that was said is under them alone.
  const said = c.more && shelf === 0 ? OVER - 18 : 0
  const low = floor - said - (shows(c.choices) ? c.choices.offsetHeight + before : 60)
  const tall = pairs(c, at, { x: pad, y, w: c.w - 2 * pad, h: low - y, gap })
  return {
    orb: { x: c.w / 2, y: top + r, r },
    her,
    at,
    foot,
    over,
    papers: shelf,
    align: 'center',
    margin: null,
    roll: null,
    choices: { x: (c.w - w) / 2, y: y + tall + before, w, scrolls: false },
  }
}
/** On a phone on its side there is no room over them: she asks at their left. */
function aside(c: Asked, { at, foot, shelf, over, floor, now }: Standing): Laid {
  const [pad, gap, col] = [20, 14, clamp(c.w * 0.34, 200, 300)]
  sets(c.her, 'left', `${String(col - 44)}px`)
  const x = pad + col + 20
  const w = c.w - x - pad
  c.choices.style.width = `${String(w)}px`
  const y = 6 + Math.max(36, c.her.offsetHeight + 8)
  const says = now.findLast((item) => item.who === 'sophia')
  if (says) {
    fitted([says], [measure(says.el, col, 'small')], floor - y)
    at.set(says, { x: pad, y, o: 1 })
  }
  const tall = pairs(c, at, { x, y: 8, w, h: floor - 10 - c.choices.offsetHeight, gap })
  return {
    orb: { x: pad + 15, y: 21, r: 15 },
    her: { x: pad + 40, y: 8 },
    at,
    foot,
    over,
    papers: shelf,
    align: 'left',
    margin: null,
    roll: null,
    choices: { x, y: 8 + tall + 12, w, scrolls: false },
  }
}

/** The way to everything stands over the field: where nothing is put away, it would be on the sheet. */
const overField = ({ more }: Asked, shelf: number) => (more && shelf === 0 ? OVER - 18 : 0)
/** How large it is said at the side of a sheet. */
const sideSize = ({ who, long }: Item, isSmall: boolean): Size =>
  who === 'sophia' && !long && !isSmall ? 'middle' : 'small'
/** What is said begins under her light, with some room for its glow. */
const UNDER_HER = 62
/** Something is open: it has the middle, she and what is said stand at its left, and what one can do with it at its right. */
function beside(c: Asked, { at, foot, shelf, over, floor, now }: Standing): Laid {
  const { open } = c
  const [pad, col, mar] = [Math.max(24, c.w * 0.035), clamp(c.w * 0.22, 230, 310), 168]
  const most = Math.min(open?.thing?.wide ?? 600, c.w - 2 * pad - col - 40 - mar - 26)
  const room = floor - 16 - overField(c, shelf)
  const sheet = open ? widthOf(open, most, room - 18) : most
  const x0 = (c.w - (col + 40 + sheet + 26 + mar)) / 2
  let y = 14
  if (open) {
    open.el.style.maxHeight = `${String(room)}px`
    y += Math.max(0, (room - open.el.offsetHeight) * 0.4)
    at.set(open, { x: x0 + col + 40, y, s: 1, o: 1 })
  }
  const from = isLow(c) ? 2 : Math.min(y, 40 + room * 0.12)
  rolls(c.margin, isLow(c) ? floor - y : null)
  sets(c.her, 'left', `${String(col - 74)}px`)
  c.choices.style.width = `${String(col)}px`
  let down = from + Math.max(UNDER_HER, c.her.offsetHeight + 18)
  const says = saysOf(c, now)
  const asks = shows(c.choices) ? c.choices.offsetHeight + 16 : 0
  const has = room - down - asks
  const whole = wholeIn(says, has, (item, isSmall) => measure(item.el, col, sideSize(item, isSmall)))
  const heights = fitted(says, whole, has)
  for (const [i, item] of says.entries()) {
    at.set(item, { x: x0, y: down, o: 1 })
    down += (heights[i] ?? 0) + GAP
  }
  return {
    orb: { x: x0 + 26, y: from + 24, r: 22 },
    her: { x: x0 + 70, y: from + 6 },
    at,
    foot,
    papers: shelf,
    over,
    roll: null,
    align: 'left',
    choices: { x: x0, y: down + 8, w: col, scrolls: false },
    margin: { x: x0 + col + 40 + sheet + 26, y: y + 4, w: mar, row: false, scrolls: false, least: 0 },
  }
}
/** A place is open: it has all there is beside her, from the top to the field. */
function within(c: Asked, standing: Standing): Laid {
  const { at, foot, shelf, over, floor } = standing
  const { pad, w: col } = leftOf(c)
  const [x, y] = [pad + col + 28, 8]
  if (c.open) {
    c.open.el.style.width = `${String(c.w - x - pad)}px`
    fills(c.open.el, floor - y - overField(c, shelf))
    at.set(c.open, { x, y, s: 1, o: 1 })
  }
  const left = atLeft(c, standing, { x: pad, w: col, y: 34 })
  for (const [item, place] of left.at) at.set(item, place)
  return { ...left, at, foot, over, papers: shelf, align: 'left', margin: null, roll: null }
}
/** No higher than that; and a place is as high as that. */
function holds(item: Item, tall: number): void {
  if (isPlace(item)) fills(item.el, tall)
  else item.el.style.maxHeight = `${String(tall)}px`
}
/** It is as high as that, whatever is on it. */
function fills(el: HTMLElement, tall: number): void {
  el.style.maxHeight = ''
  el.style.setProperty('--tall', `${String(Math.round(tall))}px`)
}
interface AtLeft {
  x: number
  w: number
  y: number
  /** What is asked is under what is said; or it has a place of its own. */
  asks?: boolean
}
/** She and what is said at the left, as beside something open: how wide that is, and where what is said ends. */
function atLeft(c: Asked, { floor, now }: Standing, { x, w, y, asks: isUnder = true }: AtLeft) {
  const at = new Map<Item, Place>()
  sets(c.her, 'left', `${String(w - 74)}px`)
  c.choices.style.width = `${String(w)}px`
  let down = y + Math.max(UNDER_HER, c.her.offsetHeight + 18)
  const says = saysOf(c, now)
  const whole = says.map((item) => measure(item.el, w, item.who === 'sophia' && !item.long ? 'middle' : 'small'))
  const asks = isUnder && shows(c.choices) ? c.choices.offsetHeight + 16 : 0
  const heights = fitted(says, whole, floor - down - asks)
  for (const [i, item] of says.entries()) {
    at.set(item, { x, y: down, o: 1 })
    down += (heights[i] ?? 0) + GAP
  }
  const [orb, her] = [
    { x: x + 26, y: y + 24, r: 22 },
    { x: x + 70, y: y + 6 },
  ]
  return { at, orb, her, choices: { x, y: down + 8, w, scrolls: false } }
}
const leftOf = (c: Asked) => ({ pad: Math.max(24, c.w * 0.035), w: clamp(c.w * 0.2, 210, 290) })

/** What is laid there is as wide as that, and as large; how high it is. */
function fitsIn(item: Item, own: number, wide: number): number {
  item.el.style.width = `${String(own)}px`
  item.el.style.maxHeight = ''
  return (item.el.offsetHeight * wide) / own
}
/** The ways something could look: the one that is spoken of is large, and the others by it, one under the other; on a phone, in a line. */
function led(c: Asked, standing: Standing): Laid {
  const { at, foot, shelf, over, floor } = standing
  const first = c.picks.find(({ key }) => key === (c.up ?? c.leads)) ?? c.picks[0]
  const others = c.picks.filter((item) => item !== first)
  if (c.phone) return ledInLine(c, standing, first, others)
  const { pad, w: col } = leftOf(c)
  const x = pad + col + 40
  // What is asked is under the one that is spoken of, where nothing that is said comes and goes.
  const room = { w: Math.min(c.w - x - pad, 1000), h: floor - 30 - ASKED }
  const small = room.w * 0.36
  // As large as leaves room for the others by it.
  let large = room.w - small - 32
  if (first?.thing) large *= Math.min(1, room.h / fitsIn(first, first.thing.wide, large))
  const x0 = x + Math.max(0, (c.w - x - pad - large - 32 - small) / 2)
  const put = (item: Item, wide: number, left: number, top: number) => {
    if (!item.thing) return 0
    const h = fitsIn(item, item.thing.wide, wide)
    at.set(item, { x: left, y: top, s: wide / item.thing.wide, o: 1 })
    return h
  }
  const tall = first?.thing ? fitsIn(first, first.thing.wide, large) : 0
  const top = Math.max(14, (room.h - tall) * 0.3)
  if (first) put(first, large, x0, top)
  let y = top
  for (const item of others) y += put(item, small, x0 + large + 32, y) + 22
  const left = atLeft(c, standing, { x: pad, w: col, y: Math.min(top, 60), asks: false })
  for (const [item, place] of left.at) at.set(item, place)
  c.choices.style.width = `${String(large)}px`
  const choices = { x: x0, y: top + tall + 14, w: large, scrolls: false }
  return { ...left, choices, at, foot, over, papers: shelf, align: 'left', margin: null, roll: null }
}
const ASKED = 60
/** Half as wide, what is on it is a little smaller, and is still read. */
const SMALLER = 0.72
/** She says it over them, the one that is spoken of is across, and the others are under it. */
function ledInLine(c: Asked, standing: Standing, first: Item | undefined, others: readonly Item[]): Laid {
  const { at, foot, over, floor, now, shelf } = standing
  const w = c.w - 32
  sets(c.her, 'left', `${String(w - 44)}px`)
  c.choices.style.width = `${String(w)}px`
  const says = now.findLast((item) => item.who === 'sophia')
  let y = 12 + Math.max(34, c.her.offsetHeight + 8)
  if (says) {
    const h = measure(says.el, w, 'small')
    at.set(says, { x: 16, y, o: 1 })
    y += h + 12
  }
  const asks = shows(c.choices) ? c.choices.offsetHeight + 12 : 0
  const half = (w - 12) / 2
  const rest = Math.max(0, ...others.map((item) => (item.thing ? fitsIn(item, half / SMALLER, half) : 0)))
  const whole = first?.thing ? fitsIn(first, first.thing.wide, w) : 0
  const k = Math.min(1, Math.max(0.5, (floor - y - asks - 12) / (whole + rest + 12)))
  if (first?.thing) at.set(first, { x: 16 + (w - w * k) / 2, y, s: (w * k) / first.thing.wide, o: 1 })
  y += whole * k + 12
  for (const [i, item] of others.entries())
    if (item.thing)
      at.set(item, {
        x: 16 + (w - w * k) / 2 + i * (half + 12) * k,
        y,
        s: SMALLER * k,
        o: 1,
      })
  y += rest * k + 10
  return {
    orb: { x: 32, y: 30, r: 14 },
    her: { x: 56, y: 14 },
    at,
    foot,
    over,
    papers: shelf,
    align: 'left',
    margin: null,
    roll: null,
    choices: { x: 16, y, w, scrolls: false },
  }
}

/** Two of them together: each is read as it is, and one goes from the one to the other without putting either away. */
function both(c: Asked, standing: Standing): Laid {
  const { at, foot, shelf, over, floor } = standing
  const { pad, w: col } = leftOf(c)
  const [x, gap] = [pad + col + 36, 28]
  // In the order they came, whichever is at hand.
  const two = [c.open, c.also].flatMap((item) => (item?.thing ? [{ item, thing: item.thing }] : []))
  two.sort((a, b) => a.thing.made.getTime() - b.thing.made.getTime())
  const wide = two.reduce((n, { thing }) => n + thing.wide, 0)
  const all = Math.min(c.w - x - pad, wide + gap)
  const room = floor - 16
  let left = x + (c.w - x - pad - all) / 2
  for (const { item, thing } of two) {
    const w = widthOf(item, ((all - gap) * thing.wide) / wide, room - 14)
    item.el.style.maxHeight = `${String(room - 14)}px`
    at.set(item, { x: left, y: 14 + Math.max(0, (room - item.el.offsetHeight) * 0.24), s: 1, o: 1 })
    left += w + gap
  }
  const said = atLeft(c, standing, { x: pad, w: col, y: 40 })
  for (const [item, place] of said.at) at.set(item, place)
  return { ...said, at, foot, over, papers: shelf, align: 'left', margin: null, roll: null }
}
/** On a phone on its side what one can do with it comes once she is answered. */
const rowOf = (c: Asked) => (shows(c.margin) && !(c.h < LOWEST && shows(c.choices)) ? 46 : 0)
/** So low that the sheet needs all there is: a phone on its side, or a page seen twice as large. She stands by what one can do with it, on one line. */
function lowest(c: Asked, { at, foot, over, floor, now }: Standing): Laid {
  const { open } = c
  const row = rowOf(c)
  const last = now.findLast((item) => item.kind === 'said') ?? null
  const her = Math.min(190, c.w * 0.3)
  sets(c.her, 'left', `${String(her)}px`)
  // Two lines of what she says are seen, and all of it rolls there.
  const [words = 0] = fitted(last ? [last] : [], last ? [measure(last.el, c.w - 32, 'small')] : [], SEEN + GAP)
  const y = floor + 10 - Math.max(row, 40) - words
  if (last) at.set(last, { x: 16, y: y + Math.max(row, 40) - 2, o: 1 })
  if (open) {
    open.el.style.width = `${String(c.w - 28)}px`
    holds(open, y - 10)
    at.set(open, { x: 14, y: 4, s: 1, o: 1 })
  }
  return {
    orb: { x: c.w - her - 30, y: y + 16, r: 12 },
    her: { x: c.w - her - 10, y },
    at,
    foot,
    papers: 0,
    over,
    roll: null,
    align: 'left',
    choices: { x: 16, y: floor, w: c.w - 32, scrolls: false },
    margin: row > 0 ? { x: 12, y: y - 2, w: c.w - her - 66, row: true, scrolls: false, least: 0 } : null,
  }
}
/** On a phone it is over all of that, and only what she said last is under it. */
function under(c: Asked, { at, foot, over, floor, now }: Standing): Laid {
  const { open } = c
  const w = c.w - 32
  const last = now.findLast((item) => item.kind === 'said') ?? null
  sets(c.her, 'left', `${String(w - 40)}px`)
  c.choices.style.width = `${String(w)}px`
  const card = Math.max(34, c.her.offsetHeight)
  const whole = last ? [measure(last.el, w, 'small')] : []
  // The sheet keeps enough of itself to be read; what is said rolls in what is left.
  const sheet = isLow(c) ? 84 : isPlace(open) ? floor * 0.62 : 180
  const choices = shows(c.choices) ? c.choices.offsetHeight + 12 : 0
  const row = rowOf(c)
  const [words = 0] = fitted(last ? [last] : [], whole, floor - 22 - sheet - row - card - choices)
  const y = floor + 10 - (row + card + 8 + words + choices + 8)
  if (open) {
    open.el.style.width = `${String(c.w - 28)}px`
    holds(open, Math.max(sheet, y - 16))
    at.set(open, { x: 14, y: 6, s: 1, o: 1 })
  }
  if (last) at.set(last, { x: 16, y: y + row + card + 6, o: 1 })
  return {
    orb: { x: 32, y: y + row + 17, r: 14 },
    her: { x: 56, y: y + row },
    at,
    foot,
    papers: 0,
    over,
    roll: null,
    align: 'left',
    choices: { x: 16, y: y + row + card + 16 + words, w, scrolls: false },
    margin: row > 0 ? { x: 12, y: y - 4, w: c.w - 24, row: true, scrolls: false, least: 0 } : null,
  }
}

/** No further than this is anything kept from where it would be. */
const KEPT = 110
/**
 * One is about to press something by her name: it stays under the hand, and what goes with it stays by it, until the hand has gone. In
 * a talk aloud she stays where she is all along, for as long as there is room for what is said under her.
 */
export function keeps(laid: Laid, was: Laid | null, held: boolean): Laid {
  const by = was ? was.her.y - laid.her.y : 0
  if (laid.align !== 'center' || was?.align !== 'center' || by === 0 || Math.abs(by) > KEPT) return laid
  const room = laid.foot.y - laid.papers - 30
  if (!held && laid.choices.y + by > room) return laid
  const at = new Map([...laid.at].map(([item, place]) => [item, item.thing ? place : { ...place, y: place.y + by }]))
  return {
    ...laid,
    at,
    orb: { ...laid.orb, y: laid.orb.y + by },
    her: { ...laid.her, y: laid.her.y + by },
    choices: { ...laid.choices, y: laid.choices.y + by },
  }
}

/** Everything, one after another as it came; she stands over the field, whatever part of it one is at. */
export function page(c: Asked): Laid {
  const [at, foot] = [new Map<Item, Place>(), footOf(c)]
  const col = c.phone ? c.w - 32 : Math.min(680, c.w - 380)
  const x = c.phone ? 16 : (c.w - col) / 2
  const back = c.held !== null ? 124 : 170
  sets(c.her, 'left', '')
  c.her.style.maxWidth = `${String(c.phone ? col - 34 - back : col - back)}px`
  const hy = foot.y - c.hints - c.her.offsetHeight - 10
  const r = c.phone ? 13 : c.voice ? 27 : 19
  const flows = flow(c, at, { x, col })
  c.choices.style.width = `${String(col)}px`
  const choices = { x, y: flows.end - 10, w: col, scrolls: true }
  const end = flows.end + (shows(c.choices) ? c.choices.offsetHeight + 16 : 0)
  return {
    orb: { x: c.phone ? x + 13 : x - r - 17, y: hy + 18, r },
    her: { x: c.phone ? x + 34 : x, y: hy },
    at,
    foot,
    choices,
    margin: flows.margin,
    align: 'left',
    papers: 0,
    over: OVER,
    roll: rolled(c, at, { end, floor: hy - 10, open: flows.open }),
  }
}

interface Open {
  y: number
  h: number
}
function flow(c: Asked, at: Map<Item, Place>, { x, col }: { x: number; col: number }) {
  let [y, first] = [0, true]
  let margin: Beside | null = null
  let open: Open | null = null
  for (const item of c.items) {
    if (item.apart) continue
    if (item.kind === 'day' && !first) y += 26
    first = false
    if (!item.thing) {
      const h = measure(item.el, col, item.kind === 'day' ? undefined : 'read')
      at.set(item, { x, y, o: 1, scrolls: true })
      y += h + (item.kind === 'day' ? 18 : item.who === 'you' ? 12 : 30)
      continue
    }
    const w = Math.min(item.thing.wide, col)
    item.el.style.width = `${String(w)}px`
    item.el.style.maxHeight = ''
    const h = item.el.offsetHeight
    at.set(item, { x, y, s: 1, o: 1, scrolls: true })
    if (isOpen(c, item)) {
      open = { y, h }
      margin = c.phone
        ? { x: 12, y: y + h + 6, w: c.w - 24, row: true, scrolls: true, least: -Infinity }
        : { x: x + col + 22, y: y + 4, w: Math.min(168, c.w - x - col - 36), row: false, scrolls: true, least: 18 }
      if (c.phone) y += 48
    }
    y += h + 34
  }
  return { end: y, margin, open }
}

/** The last of it stands over the field, until one turns back; and what is open is looked at while it is what goes on. */
function rolled(
  c: Asked,
  at: ReadonlyMap<Item, Place>,
  { end, floor, open }: { end: number; floor: number; open: Open | null },
) {
  const least = -24
  const now = Math.max(end - floor, least)
  const most = now
  const roll = (to: number) => ({ floor, now, least, most, to: clamp(to, least, most) })
  if (c.back !== null) {
    const to = [...at].find(([item]) => item.key === c.back)?.[1]
    if (to) return roll(to.y - floor * 0.35)
  }
  if (c.held !== null) return roll(c.held)
  if (!open || !c.looks || shows(c.choices)) return roll(now)
  if (open.h <= floor - 40) return roll(open.y - (floor - open.h) / 2)
  // Taller than the window, it is followed to where she is in it.
  const down = c.works ? Math.min(open.h - floor + 40, c.works.y - floor * 0.6) : 0
  return roll(open.y + Math.max(0, down) - 24)
}
