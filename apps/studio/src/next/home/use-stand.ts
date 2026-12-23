// Home over the project's model, on a desk where the room is drawn (docs/plans/project-map.md): one thing at a time stands
// in words, and the rest are tags on their own pieces (stand.ts). Pressing a tag, carrying it up to the words or going to
// it by the keyboard makes it the one that stands: the words that stood go down into their piece, the new ones come up
// from theirs, and the model moves under them (HomeTable.tsx). The tags are fixed to their pieces: whatever moves the
// camera moves them, in the same frame. All of it is on the springs the cards have (bodies.ts), so nothing waits.
// The order in the document, and so the keyboard's and a screen reader's, stays Sophia's. With reduced motion each is
// simply where it ends. Without the room, and on a phone, Home is use-float.ts's.
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { bodyOf, drawBody, restBody, stepBody } from './bodies.ts'
import type { Body, Heading } from './bodies.ts'
import { laid, still } from './float.ts'
import type { Lie } from './float.ts'
import { standsAfter, STEM, tagsAt } from './stand.ts'
import type { Put, Tag } from './stand.ts'
import { LEAVING } from './travel.ts'
import { DESK } from './use-float.ts'
import type { Hand, Origin } from './use-float.ts'
import './stand.css'
import './home-room.css'

export interface Stage {
  /** The one that stands. */
  stands: string | null
  onStand: (id: string) => void
  origin: RefObject<Origin | null>
  /** Given here: what stands under the words calls it with every look of its camera. */
  moved: RefObject<(() => void) | null>
}

const CARDS = '.vs-slot[data-slot] > .vs-stays > .vs-card, .vs-cards > .vs-fallback'
const WORLD = 'data-world'

interface Held {
  id: string
  from: { x: number; y: number }
  dx: number
  dy: number
}

interface World {
  field: HTMLElement
  bodies: Map<string, Body>
  /** Where each tag's piece was when it was last drawn. */
  hung: Map<string, { x: number; y: number }>
  stands: string | null
  /** The one a press began on, while the pointer is down: the focus that comes with a press chooses nothing. */
  pressed: boolean
  held: Held | null
  air: { left: number; top: number; w: number; stem: number }
  /** Where the words that stand end. */
  words: number
  pointer: { x: number; y: number }
  over: string | null
  frame: number
  last: number
  known: RefObject<Stage>
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const slotOf = (el: Element) => el.closest<HTMLElement>('.vs-slot[data-slot]')
const idOf = (el: Element, i: number) => slotOf(el)?.dataset['slot'] ?? `plain:${String(i)}`
const gridOf = ({ field }: World) => field.querySelector<HTMLElement>('.vs-cards')

/** As Home opens: the room first, then the words, then each tag. As another stands: at once, and what stood after it. */
const OPENS = { words: 360, tags: 760, each: 110 }
const TURNS = { words: 150, tag: 300 }
/** How long they wait for the model to be drawn before they come without it. */
const WAITS = 1100
/** Under her light, and what is said under it, the words begin. */
const HEAD = 104

/** On the wall of the study what else waits is a list, under what stands: how far one is from the next, and from the edge. */
const ROW = { most: 27, least: 19, side: 30, foot: 14, under: 10 }
function rowOf(world: World, body: Body, w: number): Omit<Tag, 'id' | 'w' | 'h'> | null {
  const page = world.field.closest<HTMLElement>('[data-next][data-room]')
  if (!page) return null
  const of = (name: string) => parseFloat(page.style.getPropertyValue(name)) || 0
  const on = page.querySelector('.vh-page')?.getBoundingClientRect()
  const rest = [...world.bodies.keys()].filter((id) => id !== world.stands)
  const left = of('--board-x') - of('--board-w') / 2
  const end = (on?.top ?? 0) - world.air.top + of('--board-y') + of('--board-h') - ROW.foot
  // From under what stands to the foot of the wall's board, as far apart as there is room for.
  const free = (end - world.words - ROW.under) / Math.max(1, rest.length)
  const each = Math.min(ROW.most, Math.max(ROW.least, free))
  return {
    x: (on?.left ?? 0) - world.air.left + left + ROW.side + w / 2,
    y: end - (rest.length - 1 - rest.indexOf(body.id)) * each,
    piece: false,
    row: true,
  }
}

/** Where a tag with no piece on the model stands: over the way into the room; what is private, beside her light. */
function placeOf(world: World, body: Body, w: number, h: number): Omit<Tag, 'id' | 'w' | 'h'> {
  const row = rowOf(world, body, w)
  if (row) return row
  const page = world.field.closest('.vh-page')
  const own = body.el.querySelector('[data-scope="private"]') !== null
  const box = page?.querySelector(own ? '.vh-say .vn-light' : '.vr-enter')?.getBoundingClientRect()
  const { left, top } = world.air
  if (!box) return { x: world.air.w / 2, y: world.words + 60, piece: false }
  if (own) return { x: box.right - left + 18 + w / 2, y: box.top - top + (box.height + h) / 2, piece: false }
  return { x: box.right - left - 14 - w / 2, y: box.top - top - 6, piece: false }
}

const lieOf = (world: World, id: string): Lie | null => world.known.current.origin.current?.(id) ?? null

/** Every tag, by what it hangs from now. */
function hangs(world: World): Tag[] {
  return [...world.bodies.values()].flatMap((body) => {
    if (body.id === world.stands) return []
    const { right: w, bottom: h } = body.place
    const lie = lieOf(world, body.id)
    const on = lie && {
      x: lie.x + (lie.along[0] + lie.down[0]) / 2 - world.air.left,
      y: lie.y + (lie.along[1] + lie.down[1]) / 2 - world.air.top,
      piece: true,
    }
    return [{ id: body.id, w, h, ...(on ?? placeOf(world, body, w, h)) }]
  })
}

/** Where one heads: the words where they stand, a little with the pointer; a tag to its place; what is carried, with the hand. */
function headingOf({ held, stands, pointer, over }: World, body: Body, put: Put | undefined): Heading {
  if (held?.id === body.id)
    return { x: held.from.x + held.dx, y: held.from.y + held.dy, size: 1.04, away: 0, held: true }
  const at = put ? { x: put.left, y: put.top } : { x: -pointer.x * 7, y: -pointer.y * 4 }
  return { ...at, size: over === body.id && body.id !== stands ? 1.05 : 1, away: 0, held: false }
}

/** A tag goes with its piece in the same frame, whatever its spring is doing. */
function carry(world: World, body: Body, tag: Tag | undefined) {
  const was = world.hung.get(body.id)
  if (!tag) return world.hung.delete(body.id)
  if (was && world.held?.id !== body.id) {
    body.x.at += tag.x - was.x
    body.y.at += tag.y - was.y
  }
  return world.hung.set(body.id, { x: tag.x, y: tag.y })
}

function lift(world: World, body: Body, now: number, put: Put | undefined) {
  if (body.waits === null || now < body.waits) return
  if (world.known.current.origin.current === null && now < body.waits + WAITS) return
  body.waits = null
  body.x = still(put?.left ?? 0)
  body.y = still(put ? put.top + 10 : 26)
  if (put) body.size = still(0.8)
}

/** Whether it is on its way out of its piece, or back into it. */
const flying = ({ going, leaves, waits, up }: Body) => going || leaves || waits !== null || Math.abs(up.at - 1) > 0.0005

/** The line from a tag to its piece: how long, and where along the tag it leaves. */
function hang({ el }: Body, { stem, at }: Pick<Put, 'stem' | 'at'> = { stem: 0, at: 0 }) {
  el.style.setProperty('--stem', `${String(stem)}px`)
  el.style.setProperty('--stem-at', `${String(at)}px`)
}

/** Each a step nearer to where it heads, or, where nothing is to move, there. */
function draw(world: World, now: number, rests = calm()): boolean {
  const dt = Math.max(0, (now - world.last) / 1000)
  world.last = now
  const tags = hangs(world)
  const puts = tagsAt(tags, { w: world.air.w, top: world.words + 18, stem: world.air.stem })
  let on = false
  for (const body of world.bodies.values()) {
    const put = puts.get(body.id)
    carry(
      world,
      body,
      tags.find((t) => t.id === body.id),
    )
    lift(world, body, now, put)
    const to = headingOf(world, body, put)
    if (rests) restBody(body, to)
    const moves = !rests && stepBody(body, to, dt)
    on = moves || on
    // In the room the words are on the board, and go with it: only a tag goes back into its piece.
    const onBoard = body.leaves && body.id === world.stands && world.air.stem === HIGH
    drawBody(body, to, flying(body) && !onBoard ? lieOf(world, body.id) : null, world.air, !moves)
    hang(body, put)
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

/** How long the words that stood take to go back down. */
const SINKS = 300

/** What stood is seen to go down into its piece: a copy of it, that no one can press and nothing reads. */
function sink(world: World, { el, id, place, x, y }: Body) {
  const slot = slotOf(el)
  if (!slot || calm() || document.hidden) return
  const [gone, kept] = [document.createElement('div'), document.createElement('div')]
  const [as, card] = [slot.cloneNode(false), el.cloneNode(true)]
  if (!(as instanceof HTMLElement) || !(card instanceof HTMLElement)) return
  gone.className = 'vh-gone'
  gone.inert = true
  gone.ariaHidden = 'true'
  kept.className = 'vs-stays'
  delete as.dataset['slot']
  for (const it of card.querySelectorAll('[id]')) it.removeAttribute('id')
  kept.append(card)
  as.append(kept)
  gone.append(as)
  gridOf(world)?.append(gone)
  const [w, h] = [place.right - place.left, place.bottom - place.top]
  const lie = lieOf(world, id)
  const { left, top } = world.air
  const to = lie ? laid(lie, w, h, left + place.left, top + place.top) : [1, 0, 0, 1, x.at, y.at + 26]
  const from = `matrix(1,0,0,1,${String(x.at)},${String(y.at)})`
  card
    .animate(
      [
        { transform: from, opacity: 1 },
        { opacity: 0, offset: 0.55 },
        { transform: `matrix(${to.join(',')})`, opacity: 0 },
      ],
      { duration: SINKS, easing: 'cubic-bezier(0.4, 0, 0.8, 0.5)', fill: 'forwards' },
    )
    .finished.then(
      () => gone.remove(),
      () => gone.remove(),
    )
}

/** When one that has just come, or become the other, is lifted. */
function turnOf(world: World, id: string, i: number, first: boolean): number | null {
  if (calm() || document.hidden) return null
  const now = performance.now()
  if (first) return now + (id === world.stands ? OPENS.words : OPENS.tags + i * OPENS.each)
  return now + (id === world.stands ? TURNS.words : TURNS.tag)
}

/** Which one stands is marked before anything is measured: it is another size. */
function mark(world: World, cards: readonly HTMLElement[], first: boolean) {
  const { stands } = world.known.current
  if (world.stands === stands) return
  const was = world.stands === null ? undefined : world.bodies.get(world.stands)
  if (was?.el.isConnected && !first && !was.going) sink(world, was)
  for (const id of [world.stands, stands]) if (id !== null) world.bodies.delete(id)
  world.stands = stands
  cards.forEach((el, i) => slotOf(el)?.toggleAttribute('data-stands', idOf(el, i) === stands))
}

/** In the room a tag is clear of what lies behind its piece on the table. */
const HIGH = 74
/** Where what stands begins: in the middle of the air; or, on the wall of the study, at its left under who one is. */
const ON_WALL = { side: 30, top: 74 }
function wordsAt({ field }: World, grid: { left: number; top: number; width: number }, w: number) {
  const page = field.closest<HTMLElement>('[data-next][data-room]')
  if (!page) return { left: Math.round((grid.width - w) / 2), top: HEAD }
  const said = (name: string) => parseFloat(page.style.getPropertyValue(name)) || 0
  const on = page.querySelector('.vh-page')?.getBoundingClientRect().left ?? 0
  return {
    left: Math.round(on - grid.left + said('--board-x') - said('--board-w') / 2 + ON_WALL.side),
    top: Math.round(said('--board-top') - grid.top + ON_WALL.top),
  }
}

function placeAll(world: World) {
  const { field, bodies } = world
  const grid = gridOf(world)
  if (!grid) return
  const cards = [...field.querySelectorAll<HTMLElement>(CARDS)]
  const first = bodies.size === 0
  field.dataset['staged'] = ''
  mark(world, cards, first)
  const { left, top, width } = grid.getBoundingClientRect()
  world.air = { left, top, w: width, stem: field.closest('[data-next][data-room]') ? HIGH : STEM }
  const ids = cards.map(idOf)
  cards.forEach((el, i) => {
    const id = ids[i] ?? ''
    const [w, h] = [el.offsetWidth, el.offsetHeight]
    const stands = id === world.stands
    const at = stands ? wordsAt(world, { left, top, width }, w) : { left: 0, top: 0 }
    const place = { ...at, right: at.left + w, bottom: at.top + h }
    if (stands) world.words = place.bottom
    el.style.left = `${String(at.left)}px`
    el.style.top = `${String(at.top)}px`
    slotOf(el)?.toggleAttribute('data-stands', stands)
    const was = bodies.get(id)
    if (was?.el === el) was.place = place
    else bodies.set(id, was ? { ...was, el, place } : bodyOf(id, el, place, turnOf(world, id, i, first)))
  })
  for (const id of bodies.keys()) if (!ids.includes(id)) bodies.delete(id)
  wake(world)
}

/** The least there is over an opened card, on a page that was scrolled. */
const AIRY = 24

/** What the page says of each: opened, or settled and going. */
function read(world: World) {
  const { field, bodies } = world
  const page = field.closest<HTMLElement>('[data-next]')
  const open = field.querySelector('.vs-slot[data-open]') !== null
  page?.toggleAttribute('data-opened', open)
  if (open)
    field.style.setProperty('--vo-top', `${String(Math.round(Math.max(AIRY, field.getBoundingClientRect().top)))}px`)
  for (const body of bodies.values()) {
    body.going = slotOf(body.el)?.dataset['going'] !== undefined
    body.leaves = page?.hasAttribute(LEAVING) ?? false
  }
  wake(world)
}

const slotAt = (target: EventTarget | null) =>
  target instanceof Element ? (slotOf(target)?.dataset['slot'] ?? null) : null

/** A press on a tag, or the keyboard coming to it, makes it stand; only what stands is opened by a press. */
function listen(world: World, field: HTMLElement) {
  const stand = (id: string) => world.known.current.onStand(id)
  const down = () => {
    world.pressed = true
  }
  const up = () => {
    world.pressed = false
  }
  const click = (e: MouseEvent) => {
    const id = slotAt(e.target)
    if (id === null || id === world.stands || world.held) return
    e.preventDefault()
    e.stopPropagation()
    stand(id)
  }
  const focus = (e: FocusEvent) => {
    const id = slotAt(e.target)
    if (!world.pressed && id !== null && id !== world.stands) stand(id)
  }
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    world.pointer = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 }
    world.over = slotAt(e.target)
    wake(world)
  }
  const stops = new AbortController()
  const { signal } = stops
  field.addEventListener('pointerdown', down, { capture: true, signal })
  window.addEventListener('pointerup', up, { signal })
  window.addEventListener('pointercancel', up, { signal })
  field.addEventListener('click', click, { capture: true, signal })
  field.addEventListener('focusin', focus, { signal })
  window.addEventListener('pointermove', move, { signal })
  return () => stops.abort()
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
    for (const el of [field.parentElement, ...field.querySelectorAll(CARDS)]) if (el) sizes.observe(el)
  }
  const changes = new MutationObserver((all) => {
    if (all.some((m) => m.type === 'childList')) {
      observe()
      again()
    } else read(world)
  })
  const page = field.closest('[data-next]')
  changes.observe(field, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-open', 'data-going'],
  })
  if (page) changes.observe(page, { attributes: true, attributeFilter: [LEAVING] })
  // The room comes, or is another size: the words stand elsewhere (features/map/use-home-room.ts).
  const room = new MutationObserver(again)
  if (page) room.observe(page, { attributes: true, attributeFilter: ['data-room', 'style'] })
  observe()
  return () => {
    cancelAnimationFrame(queued)
    sizes.disconnect()
    changes.disconnect()
    room.disconnect()
  }
}

/** A page whose frames don't run (it is behind another) still has everything where it ends. */
const FRAMES = 2600

function standing(world: World): () => void {
  const { field } = world
  placeAll(world)
  read(world)
  const stops = [listen(world, field), watch(world, field)]
  const late = setTimeout(() => {
    const waiting = [...world.bodies.values()].filter((body) => body.waits !== null)
    if (waiting.length === 0) return
    for (const body of waiting) body.waits = null
    draw(world, performance.now(), true)
  }, FRAMES)
  return () => {
    clearTimeout(late)
    cancelAnimationFrame(world.frame)
    for (const stop of stops) stop()
    delete field.dataset['staged']
    field.closest('[data-next]')?.removeAttribute('data-opened')
    for (const { el } of world.bodies.values()) {
      slotOf(el)?.removeAttribute('data-stands')
      for (const name of ['transform', 'opacity', 'left', 'top', '--seen', '--stem', '--stem-at'])
        el.style.removeProperty(name)
    }
  }
}

const worldOn = (field: HTMLElement, known: RefObject<Stage>): World => ({
  field,
  bodies: new Map(),
  hung: new Map(),
  stands: null,
  pressed: false,
  held: null,
  air: { left: 0, top: 0, w: 1, stem: STEM },
  words: 0,
  pointer: { x: 0, y: 0 },
  over: null,
  frame: 0,
  last: 0,
  known,
})

/** The hand on them: what is let go flies back to its piece with the speed it had, unless it was brought to stand. */
function handOn(world: RefObject<World | null>): Hand {
  return {
    take: (id) => {
      const body = world.current?.bodies.get(id)
      if (world.current && body) world.current.held = { id, from: { x: body.x.at, y: body.y.at }, dx: 0, dy: 0 }
    },
    carry: (dx, dy) => {
      const w = world.current
      if (!w?.held) return
      w.held = { ...w.held, dx, dy }
      wake(w)
    },
    leave: (kept) => {
      const w = world.current
      const body = w?.held && w.bodies.get(w.held.id)
      if (!w?.held || !body) return null
      const { id, dx, dy } = w.held
      w.held = null
      const middle = body.place.top + body.y.at + (body.place.bottom - body.place.top) / 2
      const order = [...w.field.querySelectorAll<HTMLElement>(CARDS)].map(idOf)
      const next = standsAfter({ id, stands: w.stands, order }, { far: Math.hypot(dx, dy), middle }, w.words)
      if (kept && next !== null && next !== w.stands) w.known.current.onStand(next)
      wake(w)
      return null
    },
  }
}

const listenTo = (tell: () => void) => {
  const root = new MutationObserver(tell)
  root.observe(document.documentElement, { attributes: true, attributeFilter: [WORLD] })
  const wide = window.matchMedia(DESK)
  wide.addEventListener('change', tell)
  return () => {
    root.disconnect()
    wide.removeEventListener('change', tell)
  }
}
const isRoom = () => document.documentElement.hasAttribute(WORLD)
const isStaged = () => isRoom() && window.matchMedia(DESK).matches

/** Whether there is a room to stand in: what needs the person is said in words there, on a phone too. */
export const useRoom = (): boolean => useSyncExternalStore(listenTo, isRoom, () => false)

/** Whether there is one, and room for it. */
export const useStaged = (): boolean => useSyncExternalStore(listenTo, isStaged, () => false)

/** While `on`, the cards in `field` stand one at a time; and the hand on them. */
export function useStand(field: RefObject<HTMLElement | null>, stage: Stage, on: boolean): RefObject<Hand> {
  const known = useRef(stage)
  const world = useRef<World | null>(null)
  const hand = useRef<Hand>(null)
  hand.current ??= handOn(world)
  useLayoutEffect(() => {
    known.current = stage
    if (world.current) placeAll(world.current)
  }, [stage])
  const { moved } = stage
  useLayoutEffect(() => {
    if (!on || !field.current) return undefined
    const here = worldOn(field.current, known)
    world.current = here
    moved.current = () => wake(here)
    const stop = standing(here)
    return () => {
      stop()
      moved.current = null
      world.current = null
    }
  }, [on, field, moved])
  return hand as RefObject<Hand> // oxlint-disable-line typescript/no-unsafe-type-assertion
}
