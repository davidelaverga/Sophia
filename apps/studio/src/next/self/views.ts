// Where everything in the person's own space stands (docs/plans/personal-face-to-face.md): face to face, which is now; and everything that
// was said and made, as one page. The same pieces are in both, each with a place of its own. It reads how large they are, and moves
// nothing (stage.ts does).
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
  /** Where what rolls ends; null where nothing does. */
  roll: { floor: number; now: number; least: number; most: number; to: number } | null
}
export interface Asked {
  w: number
  h: number
  phone: boolean
  items: readonly Item[]
  open: Item | null
  /** The ways something is shown, to choose from; none where nothing is asked. */
  picks: readonly Item[]
  /** The one the pointer is over comes up. */
  up: string | null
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
/** Of the way down to the field, where what is on its way is seen: out of it, and not with her. */
const WAY_UP = 0.6
/** The way to everything: how high over the field, and how much of its width it takes. */
const OVER = 44
const WAY = 176
const clamp = (x: number, least: number, most: number) => Math.max(least, Math.min(most, x))
const isOpen = (c: Asked, item: Item) => c.open?.key === item.key
/** It is what is shown now in more than one way: it isn't put away meanwhile. */
const isAsked = (c: Asked, item: Item) => c.picks.some(({ thing }) => thing?.name === item.thing?.name)

/** As high as it is, so wide and in letters of that size. */
function measure(el: HTMLElement, w: number, size?: Size): number {
  el.style.width = `${String(w)}px`
  if (size) el.dataset['size'] = size
  return el.offsetHeight
}
/** What is by her name is as it will be seen before it is measured. */
function sets(her: HTMLElement, align: Laid['align'], width: string): void {
  her.dataset['align'] = align
  her.style.width = width
}
const shows = (el: HTMLElement) => el.childElementCount > 0
const natural = (thing: Thing, c: Asked) => (c.phone ? c.w - 28 : thing.wide)

/** What is put away stands behind the field, each by its name. */
function papers(c: Asked, at: Map<Item, Place>, foot: Laid['foot']): number {
  const away = c.items.filter((item) => item.thing && !item.sample && !isOpen(c, item) && !isAsked(c, item))
  if (away.length === 0) return 0
  // Beside the way to everything, where there is room for both; on a phone that stands over them.
  const room = foot.w - 40 - (c.more && !c.phone ? WAY : 0)
  const wide = Math.min(124, (room - (away.length - 1) * 10) / away.length)
  for (const [i, item] of away.entries()) {
    if (!item.thing) continue
    const w = natural(item.thing, c)
    const [s, up] = [wide / w, c.up === item.key]
    item.el.style.width = `${String(w)}px`
    item.el.style.maxHeight = up ? '' : `${String((PAPERS + 48) / s)}px`
    const rises = up ? Math.min(112, item.el.offsetHeight * s - 8) : PAPERS
    at.set(item, { x: foot.x + 24 + i * (wide + 10), y: foot.y - rises, s, o: 1, mini: true })
  }
  return PAPERS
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

/** Face to face: she, and one thing at a time. */
export function face(c: Asked): Laid {
  const [at, foot] = [new Map<Item, Place>(), footOf(c)]
  const shelf = c.phone && c.open ? 0 : papers(c, at, foot)
  const over = c.phone && c.more && shelf > 0 ? shelf + OVER - 6 : OVER
  const floor = foot.y - shelf - c.hints - 18 - (over > OVER ? 30 : 0)
  c.her.style.maxWidth = ''
  const now = c.items.filter((item) => item.now && !item.thing)
  if (c.picks.length > 0) return apart(c, { at, foot, shelf, over, floor, now })
  if (c.open) {
    const laid = (c.phone ? under : beside)(c, { at, foot, shelf, over, floor, now })
    onto(c, at)
    return laid
  }
  return alone(c, { at, foot, shelf, over, floor, now })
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
function alone(c: Asked, { at, foot, shelf, over, floor, now }: Standing): Laid {
  const w = Math.min(c.w - (c.phone ? 44 : 120), 760)
  const long = now.some((item) => item.long)
  const sizeOf = (item: Item): Size => (item.who === 'sophia' ? (long ? 'read' : 'big') : 'said')
  const heights = now.map((item) => measure(item.el, w, sizeOf(item)))
  sets(c.her, 'center', '')
  c.choices.style.width = `${String(w)}px`
  const choices = shows(c.choices) ? c.choices.offsetHeight + 24 : 0
  const words = heights.reduce((n, h) => n + h + 14, 0) + choices
  const [room, card] = [floor - 20, c.her.offsetHeight + 22]
  const r = clamp((room - words - card - 40) / 2, c.phone ? 34 : 46, c.phone ? 66 : 96)
  const top = Math.max(10, (room - words - card - 2 * r - 24) * 0.46)
  let y = top + 2 * r + 20
  const her = { x: c.w / 2 - c.her.offsetWidth / 2, y }
  y += card
  for (const [i, item] of now.entries()) {
    at.set(item, { x: (c.w - w) / 2, y, o: 1 })
    // What isn't with her yet is between the two, half the way up.
    if (item.way)
      at.set(item, { x: (c.w - w) / 2, y: Math.max(y, y + (foot.y - y - (heights[i] ?? 0)) * WAY_UP), o: 1 })
    y += (heights[i] ?? 0) + 14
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

/** Two ways to have one thing, one beside the other, as large as there is room for: she asks over them, and is answered under them. */
function apart(c: Asked, { at, foot, shelf, over, floor, now }: Standing): Laid {
  const [r, pad, gap] = c.phone ? [24, 16, 12] : [32, 60, 40]
  const w = Math.min(c.w - 2 * pad, 760)
  sets(c.her, 'center', '')
  c.choices.style.width = `${String(w)}px`
  let y = 12 + 2 * r + 12
  const her = { x: c.w / 2 - c.her.offsetWidth / 2, y }
  y += c.her.offsetHeight + 4
  const says = now.findLast((item) => item.who === 'sophia')
  if (says) {
    const h = measure(says.el, w, 'middle')
    at.set(says, { x: (c.w - w) / 2, y, o: 1 })
    y += h + 18
  }
  const low = floor - (shows(c.choices) ? c.choices.offsetHeight + 12 : 60)
  const wide = c.picks.map(({ thing }) => (thing ? natural(thing, c) : 0))
  for (const [i, { el }] of c.picks.entries()) {
    el.style.width = `${String(wide[i] ?? 0)}px`
    el.style.maxHeight = ''
  }
  const tall = Math.max(...c.picks.map(({ el }) => el.offsetHeight))
  const all = wide.reduce((n, one) => n + one, 0)
  const s = Math.min((c.w - 2 * pad - gap * (c.picks.length - 1)) / all, (low - y) / tall, 1)
  let x = (c.w - all * s - gap * (c.picks.length - 1)) / 2
  for (const [i, item] of c.picks.entries()) {
    const up = c.up === item.key ? 1.025 : 1
    const own = (wide[i] ?? 0) * s
    at.set(item, { x: x - (own * (up - 1)) / 2, y: y - (tall * s * (up - 1)) / 2, s: s * up, o: 1 })
    x += own + gap
  }
  return {
    orb: { x: c.w / 2, y: 12 + r, r },
    her,
    at,
    foot,
    over,
    papers: shelf,
    align: 'center',
    margin: null,
    roll: null,
    choices: { x: (c.w - w) / 2, y: y + tall * s + 16, w, scrolls: false },
  }
}

/** Something is open: it has the middle, she and what is said stand at its left, and what one can do with it at its right. */
function beside(c: Asked, { at, foot, shelf, over, floor, now }: Standing): Laid {
  const { open } = c
  const [pad, col, mar] = [Math.max(24, c.w * 0.035), clamp(c.w * 0.22, 230, 310), 168]
  const sheet = Math.min(open?.thing?.wide ?? 600, c.w - 2 * pad - col - 40 - mar - 26)
  const x0 = (c.w - (col + 40 + sheet + 26 + mar)) / 2
  const room = floor - 16
  let y = 14
  if (open) {
    open.el.style.width = `${String(sheet)}px`
    open.el.style.maxHeight = `${String(room)}px`
    y += Math.max(0, (room - open.el.offsetHeight) * 0.4)
    at.set(open, { x: x0 + col + 40, y, s: 1, o: 1 })
  }
  const from = Math.min(y, 40 + room * 0.12)
  sets(c.her, 'left', `${String(col - 58)}px`)
  c.choices.style.width = `${String(col)}px`
  let down = from + Math.max(52, c.her.offsetHeight + 18)
  for (const item of now) {
    const h = measure(item.el, col, item.who === 'sophia' && !item.long ? 'middle' : 'small')
    at.set(item, { x: x0, y: down, o: 1 })
    down += h + 12
  }
  return {
    orb: { x: x0 + 22, y: from + 22, r: 20 },
    her: { x: x0 + 54, y: from + 4 },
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
/** On a phone it is over all of that, and only what she said last is under it. */
function under(c: Asked, { at, foot, over, floor, now }: Standing): Laid {
  const { open } = c
  const w = c.w - 32
  const last = now.findLast((item) => item.kind === 'said') ?? null
  sets(c.her, 'left', `${String(w - 40)}px`)
  c.choices.style.width = `${String(w)}px`
  const card = Math.max(34, c.her.offsetHeight)
  const words = last ? measure(last.el, w, 'small') : 0
  const choices = shows(c.choices) ? c.choices.offsetHeight + 12 : 0
  const row = shows(c.margin) ? 46 : 0
  const y = floor + 10 - (row + card + 8 + words + choices + 8)
  if (open) {
    open.el.style.width = `${String(c.w - 28)}px`
    open.el.style.maxHeight = `${String(Math.max(180, y - 16))}px`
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
    margin: { x: 12, y: y - 4, w: c.w - 24, row: true, scrolls: false, least: 0 },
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
