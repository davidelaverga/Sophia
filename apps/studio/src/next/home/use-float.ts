// The air over the project's model, where the things that need a person are held up (docs/plans/project-map.md). On a desk
// each has a place of its own there (scatter.ts), comes up to it off the piece it is about, and goes back to that piece once
// a press settled it. They answer the hand: they drift a little with the pointer, make room for the one it is over, for
// the one it carries, and leave when one is opened. All of it is on springs (float.ts), so nothing waits for a move to end.
// It moves what is drawn and nothing else: the order in the document, and so the keyboard's and a screen reader's, is
// Sophia's. On a phone the things are a row the finger scrolls, and none of this runs. With reduced motion each is
// simply where it ends.
import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { bodyOf, drawBody, restBody, stepBody } from './bodies.ts'
import type { Body, Heading } from './bodies.ts'
import { giveWay } from './float.ts'
import type { Lie } from './float.ts'
import { scatter } from './scatter.ts'
import type { Box, Sized, Spot } from './scatter.ts'
import { LEAVING } from './travel.ts'

export const DESK = '(min-width: 761px)'
const CARDS = '.vs-stays > .vs-card, .vs-cards > .vs-fallback'

/** Where a thing comes from and goes back to, on the screen as it is now. */
export type Origin = (id: string) => Lie | null

export interface Air {
  /** Given by what stands under the cards once it is drawn; null until then. */
  origin: RefObject<Origin | null>
  /** Whether anything will give it. */
  awaits: boolean
  /** Where the person left each, by its id. */
  spots: Readonly<Record<string, Spot>>
}

/** What a hand does with one of them (use-card-drag.ts). */
export interface Hand {
  take: (id: string) => void
  /** How far it was carried from where it was taken. */
  carry: (dx: number, dy: number) => void
  /** Lets it go: where it was left, as a part of the air. Not kept, it goes back to where it stood. */
  leave: (kept: boolean) => Spot | null
}

interface Held {
  id: string
  /** Where all of them stood when it was taken: they come back there once it has passed. */
  stood: ReadonlyMap<string, Box>
  /** Where its corner was when it was taken, and how far it was carried since. */
  from: { left: number; top: number }
  dx: number
  dy: number
}

interface World {
  field: HTMLElement
  bodies: Map<string, Body>
  /** The air on the page: its corner on the window, and its size. */
  air: { left: number; top: number; w: number; h: number }
  /** What it was laid out for: the same width, the same first thing and the same wishes keep everything where it is. */
  laid: { w: number; lead: string; spots: Air['spots'] } | null
  over: string | null
  open: string | null
  held: Held | null
  /** Where all of them stood, while what was carried is let go without being left anywhere. */
  back: ReadonlyMap<string, Box> | null
  pointer: { x: number; y: number }
  frame: number
  last: number
  known: RefObject<Air>
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const slotOf = (el: Element) => el.closest<HTMLElement>('[data-slot]')

/** How long things wait for the model to be drawn before they come up without it. */
const WAITS = 1100
/** Between the first thing that comes up and the next. */
const EACH = 95

/** Where something with no piece on the model comes from: the way into the room, or for what is private her own light. */
function doorOf(world: World, body: Body): Lie | null {
  const page = world.field.closest('.vh-page')
  const own = body.el.querySelector('[data-scope="private"]') !== null
  const box = page?.querySelector(own ? '.vh-say .vn-light' : '.vr-enter')?.getBoundingClientRect()
  return box ? { x: box.left, y: box.top, along: [box.width, 0], down: [0, box.height] } : null
}

const lieFor = (world: World, body: Body): Lie | null =>
  world.known.current.origin.current?.(body.id) ?? doorOf(world, body)

const middleOf = ({ left, top, right, bottom }: Box) => ({ x: (left + right) / 2, y: (top + bottom) / 2 })

/** How far one drifts with the pointer: the further from the middle of the document's order, the nearer it hangs. */
const DRIFT = [5, 11, 8, 13, 10]

/** Out of the way of the one that was opened, by the side it is on. */
function awayFrom(world: World, body: Body): Heading {
  const at = middleOf(body.place)
  const [dx, dy] = [at.x - world.air.w / 2, at.y - world.air.h / 2]
  const far = Math.max(1, Math.hypot(dx, dy))
  return { x: (dx / far) * 420, y: (dy / far) * 260, size: 0.94, away: 1, held: false }
}

/** What it gives way to the one the pointer is over. */
function roomFor({ held, over, bodies }: World, body: Body) {
  const other = held === null && over !== null && over !== body.id ? bodies.get(over) : undefined
  return other ? giveWay(middleOf(other.place), middleOf(body.place), 12, 620) : { x: 0, y: 0 }
}

function headingOf(world: World, body: Body, turn: number): Heading {
  const { held, open, over, pointer } = world
  if (held?.id === body.id) {
    const [x, y] = [held.from.left + held.dx - body.place.left, held.from.top + held.dy - body.place.top]
    return { x, y, size: 1.035, away: 0, held: true }
  }
  if (open !== null && open !== body.id) return awayFrom(world, body)
  if (calm()) return { x: 0, y: 0, size: 1, away: 0, held: false }
  const drift = DRIFT[turn % DRIFT.length] ?? 8
  const room = roomFor(world, body)
  return {
    x: -pointer.x * drift + room.x,
    y: -pointer.y * drift * 0.6 + room.y,
    size: over === body.id && held === null ? 1.018 : 1,
    away: 0,
    held: false,
  }
}

/** Lifts what may be lifted now. */
function lift(world: World, body: Body, now: number) {
  if (body.waits === null || now < body.waits) return
  const { origin, awaits } = world.known.current
  if (awaits && origin.current === null && now < body.waits + WAITS) return
  body.waits = null
}

function draw(world: World, now: number): boolean {
  const dt = Math.max(0, (now - world.last) / 1000)
  world.last = now
  const still = calm()
  let on = false
  let turn = 0
  for (const body of world.bodies.values()) {
    const to = headingOf(world, body, turn)
    turn += 1
    lift(world, body, now)
    if (still) restBody(body, to)
    const moves = !still && stepBody(body, to, dt)
    on = moves || on
    const flies = body.going || body.leaves || body.waits !== null || Math.abs(body.up.at - 1) > 0.0005
    drawBody(body, to, flies ? lieFor(world, body) : null, world.air, !moves)
  }
  return on
}

function wake(world: World) {
  if (world.frame !== 0) return
  world.last = performance.now()
  const step = (now: number) => {
    world.frame = draw(world, now) ? requestAnimationFrame(step) : 0
  }
  world.frame = requestAnimationFrame(step)
}

/** The line under what she says, kept for her news: it comes and goes and moves nothing. */
const LINE = 34

/** What already stands in the air: her light, what she says, and under it her news and the rest that waits. */
function standing({ field }: World, air: DOMRect): Box[] {
  const all = field.closest('.vh-page')?.querySelectorAll('.vh-say, .vh-news, .vh-beside') ?? []
  return [...all]
    .map((el) => ({ it: el.getBoundingClientRect(), under: el.matches('.vh-say') ? LINE : 0 }))
    .filter(({ it }) => it.bottom > air.top && it.width > 0)
    .map(({ it, under }) => ({
      left: it.left - air.left,
      top: 0,
      right: it.right - air.left,
      bottom: it.bottom + under - air.top,
    }))
}

/** The hand's own place for what it carries, as a part of the air. */
const spotIn = ({ from, dx, dy }: Held, { place }: Body, air: { w: number; h: number }): Spot => ({
  x: (from.left + dx + (place.right - place.left) / 2) / Math.max(1, air.w),
  y: (from.top + dy + (place.bottom - place.top) / 2) / Math.max(1, air.h),
})

function clearAll(world: World, cards: readonly HTMLElement[]) {
  world.bodies.clear()
  world.laid = null
  delete world.field.dataset['floating']
  world.field.querySelector<HTMLElement>('.vs-cards')?.style.removeProperty('height')
  for (const card of cards) {
    for (const name of ['transform', 'opacity', 'left', 'top', '--seen']) card.style.removeProperty(name)
  }
}

const idOf = (el: HTMLElement, i: number) => slotOf(el)?.dataset['slot'] ?? `plain:${String(i)}`

/** Whether what stands may stay: the window, the first thing and the person's own wishes are what they were. */
function stays({ laid, held, known }: World, w: number, lead: string): boolean {
  const { spots } = known.current
  const wished = laid !== null && Object.keys(laid.spots).every((id) => spots[id] !== undefined)
  return laid !== null && (held !== null || (laid.w === w && laid.lead === lead && wished))
}

/** Each card and what the layout made of it, in the document's order. */
function measured(world: World, cards: readonly HTMLElement[], keep: boolean): (Sized & { el: HTMLElement })[] {
  const { held, bodies } = world
  const { spots } = world.known.current
  const stood = held?.stood ?? world.back
  return cards.map((el, i) => {
    const id = idOf(el, i)
    const body = bodies.get(id)
    const at = held?.id === id && body ? spotIn(held, body, world.air) : spots[id]
    const was = keep ? (stood?.get(id) ?? body?.place) : undefined
    return { id, el, w: el.offsetWidth, h: el.offsetHeight, at, was }
  })
}

/** Finds every card its place in the air there is, which is as tall as the page leaves it or as they need. */
function laidOut(world: World, grid: HTMLElement, cards: readonly HTMLElement[]) {
  if (!world.held) grid.style.height = '0px'
  const w = grid.clientWidth
  const lead = cards[0] ? idOf(cards[0], 0) : ''
  const keep = stays(world, w, lead)
  const h = world.held ? world.air.h : world.field.clientHeight
  const box = grid.getBoundingClientRect()
  world.air = { left: box.left, top: box.top, w, h }
  const things = measured(world, cards, keep)
  const { places, h: tall } = scatter(things, { w, h }, standing(world, box), world.held?.id ?? null)
  world.air.h = tall
  world.laid = { w, lead, spots: world.known.current.spots }
  grid.style.height = `${String(tall)}px`
  return { things, places }
}

/** Gives every card its place; one that stood elsewhere is on its way from there, and a new one comes up. */
function placeAll(world: World) {
  const { field, bodies } = world
  const grid = field.querySelector<HTMLElement>('.vs-cards')
  const cards = [...field.querySelectorAll<HTMLElement>(CARDS)]
  if (!grid || !window.matchMedia(DESK).matches) return clearAll(world, cards)
  field.dataset['floating'] = ''
  const { things, places } = laidOut(world, grid, cards)
  const now = performance.now()
  const comes = calm() || document.hidden ? null : now + 60
  things.forEach(({ id, el }, i) => {
    const at = places.get(id)
    if (!at) return
    const was = bodies.get(id)
    el.style.left = `${String(at.left)}px`
    el.style.top = `${String(at.top)}px`
    if (was?.el !== el) {
      bodies.set(id, was ? { ...was, el, place: at } : bodyOf(id, el, at, comes === null ? null : comes + i * EACH))
      return
    }
    was.x.at += was.place.left - at.left
    was.y.at += was.place.top - at.top
    was.place = at
  })
  for (const id of bodies.keys()) if (!places.has(id)) bodies.delete(id)
  wake(world)
  return undefined
}

/** The least there is over an opened card, on a page that was scrolled. */
const AIRY = 24

/** What the page says of each: opened, or settled and going. */
function read(world: World) {
  const { field, bodies } = world
  world.open = field.querySelector<HTMLElement>('.vs-slot[data-open]')?.dataset['slot'] ?? null
  field.closest<HTMLElement>('[data-next]')?.toggleAttribute('data-opened', world.open !== null)
  // The opened one stands at the top of the air, under the bar.
  if (world.open !== null)
    field.style.setProperty('--vo-top', `${String(Math.round(Math.max(AIRY, field.getBoundingClientRect().top)))}px`)
  const leaves = field.closest('[data-next]')?.hasAttribute(LEAVING) ?? false
  for (const body of bodies.values()) {
    body.going = slotOf(body.el)?.dataset['going'] !== undefined
    body.leaves = leaves
  }
  wake(world)
}

/** How much a hand that passes over one turns it. */
const PUSH = 1.5

function listen(world: World, field: HTMLElement) {
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    world.pointer = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 }
    const body = world.over !== null && !world.held && !calm() ? world.bodies.get(world.over) : undefined
    if (body) {
      body.tilt.v = Math.max(-60, Math.min(60, body.tilt.v + e.movementX * PUSH))
      body.lean.v = Math.max(-60, Math.min(60, body.lean.v - e.movementY * PUSH))
    }
    wake(world)
  }
  const over = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const id = e.target instanceof Element ? (slotOf(e.target)?.dataset['slot'] ?? null) : null
    if (id === world.over) return
    world.over = id
    wake(world)
  }
  const out = () => {
    world.over = null
    wake(world)
  }
  window.addEventListener('pointermove', move)
  field.addEventListener('pointerover', over)
  field.addEventListener('pointerleave', out)
  return () => {
    window.removeEventListener('pointermove', move)
    field.removeEventListener('pointerover', over)
    field.removeEventListener('pointerleave', out)
  }
}

/** Watches the cards come, go, change size, open and settle. */
function watch(world: World, field: HTMLElement) {
  let queued = 0
  const again = () => {
    cancelAnimationFrame(queued)
    queued = requestAnimationFrame(() => {
      placeAll(world)
      read(world)
    })
  }
  const sizes = new ResizeObserver(again)
  const observe = () => {
    sizes.disconnect()
    const beside = field.parentElement?.querySelector('.vh-beside') ?? null
    for (const el of [field.parentElement, beside, ...field.querySelectorAll(CARDS)]) if (el) sizes.observe(el)
  }
  const changes = new MutationObserver((all) => {
    if (all.some((m) => m.type === 'childList')) {
      observe()
      again()
    } else read(world)
  })
  changes.observe(field, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-open', 'data-going'],
  })
  const page = field.closest('[data-next]')
  if (page) changes.observe(page, { attributes: true, attributeFilter: [LEAVING] })
  observe()
  return () => {
    cancelAnimationFrame(queued)
    sizes.disconnect()
    changes.disconnect()
  }
}

/** A page whose frames don't run (it is behind another) still has everything where it ends. */
const FRAMES = 2400

function floating(world: World) {
  const { field } = world
  placeAll(world)
  read(world)
  const stops = [listen(world, field), watch(world, field)]
  const late = setTimeout(() => {
    for (const body of world.bodies.values()) if (body.waits !== null) body.waits = null
    draw(world, performance.now())
  }, FRAMES)
  return () => {
    clearTimeout(late)
    cancelAnimationFrame(world.frame)
    world.frame = 0
    for (const stop of stops) stop()
    field.closest('[data-next]')?.removeAttribute('data-opened')
  }
}

const worldOn = (field: HTMLElement, known: RefObject<Air>): World => ({
  field,
  bodies: new Map(),
  air: { left: 0, top: 0, w: 1, h: 1 },
  laid: null,
  over: null,
  open: null,
  held: null,
  back: null,
  pointer: { x: 0, y: 0 },
  frame: 0,
  last: 0,
  known,
})

function handOn(world: RefObject<World | null>): Hand {
  return {
    take: (id) => {
      const body = world.current?.bodies.get(id)
      if (!world.current || !body) return
      const { left, top } = body.place
      const stood = new Map([...world.current.bodies.values()].map((b) => [b.id, b.place]))
      world.current.held = { id, stood, from: { left: left + body.x.at, top: top + body.y.at }, dx: 0, dy: 0 }
    },
    carry: (dx, dy) => {
      const w = world.current
      if (!w?.held) return
      w.held = { ...w.held, dx, dy }
      placeAll(w)
    },
    leave: (kept) => {
      const w = world.current
      const body = w?.held && w.bodies.get(w.held.id)
      if (!w?.held || !body) return null
      const at = middleOf(body.place)
      if (!kept) w.back = w.held.stood
      w.held = null
      if (!kept) placeAll(w)
      w.back = null
      wake(w)
      return kept ? { x: at.x / w.air.w, y: at.y / w.air.h } : null
    },
  }
}

/** While `on`, the cards in Home's field float; and the hand on them. */
export function useFloat(field: RefObject<HTMLElement | null>, air: Air, on = true): RefObject<Hand> {
  const known = useRef(air)
  const world = useRef<World | null>(null)
  const hand = useRef<Hand>(null)
  hand.current ??= handOn(world)
  useLayoutEffect(() => {
    known.current = air
    if (world.current) placeAll(world.current)
  }, [air])
  useLayoutEffect(() => {
    if (!on || !field.current || typeof ResizeObserver === 'undefined') return undefined
    const here = worldOn(field.current, known)
    world.current = here
    const stop = floating(here)
    return () => {
      stop()
      clearAll(here, [...here.field.querySelectorAll<HTMLElement>(CARDS)])
      world.current = null
    }
  }, [on, field])
  return hand as RefObject<Hand> // oxlint-disable-line typescript/no-unsafe-type-assertion
}
