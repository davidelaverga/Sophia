// Moves the eye in the Studio's room by hand (docs/plans/studio-room.md): a drag looks around, the wheel comes nearer, a
// press on someone goes to them, and Esc or «Back to your seat» goes back. The room is looked at by it (world.ts), and all
// that the page has in the room goes where that look has it: who sits there, with their name, and Sophia's own light.
import { lapse } from '../../../app/spring.ts'
import { useSyncExternalStore } from 'react'
import { lampAgain } from '../world/lamp.ts'
import { lastLook, lookOwn, ownsLook, roomNow } from '../world/world.ts'
import { USED } from '../make/laid.ts'
import {
  before,
  beforeBoard,
  glancing,
  glancingAtBoard,
  kept,
  leaning,
  nearer,
  sameEye,
  step as stepped,
  withThem,
  type AtBoard,
  type How,
} from './eye.ts'
import {
  BOARD,
  boardOn,
  HERS,
  SAID,
  lookOf,
  onSet,
  SEATED,
  seatOn,
  writtenAt,
  sitsAt,
  type Eye,
  type Lay,
  type Place3,
  type SetPlace,
} from './place.ts'

interface Looking {
  el: HTMLElement
  place: SetPlace
  lay: Lay
}

let on: Looking | null = null
let [is, to]: [Eye, Eye] = [SEATED.wide, SEATED.wide]
let how: How = 'goes'
/** The person moved it: it stays there until they go back. */
let mine = false
/** Who speaks, by their seat; and whether Sophia does. */
export interface Seat3 {
  side: -1 | 1
  seat: number
}
let heard: { at: Seat3 | null; she: boolean } = { at: null, she: false }
let [frame, last] = [0, 0]

/** What the board has one before it for: something that is made there (make/), as all of them see it, or opened to be used. */
export type Board = 'near' | 'open' | null
let board: Board = null
/** Two of them ask for it: what is shared with everyone goes before what is made, which has it again once that ends. */
export type Asks = 'shown' | 'made'
const FIRST = ['shown', 'made'] as const
const boards: Record<Asks, Board> = { shown: null, made: null }
const hers3: Record<Asks, Hers> = { shown: 'table', made: 'table' }
const whoAsks = (): Asks | undefined => FIRST.find((who) => boards[who] !== null)
/** Where on the board what is shared stands, in parts of it: opened, the eye is before the middle of that. */
let shows: { x: number; y: number; w: number; h: number } | null = null
/** How much of the stage the board takes across, and how far down that its middle is. */
const BOARDS = {
  wide: { near: { part: 0.66, down: 0.335, looks: 4.1 } },
  tall: { near: { part: 1.3, down: 0.33, looks: 5.5 }, open: { part: 1.5, down: 0.42, looks: 4 } },
}
/** Opened, a thing has as much of the window as leaves her room beside it, and its own name and presses under it. */
const OPENED = { top: 66, tall: 0.7, under: 162, wide: 1.6, sides: 190, looks: 1.6 }
function openedOn({ stage }: SetPlace) {
  const room = stage.h - OPENED.top - OPENED.under
  const tall = Math.min(stage.h * OPENED.tall, room, (stage.w - 2 * OPENED.sides) / OPENED.wide)
  return {
    tall,
    part: ((tall / USED) * BOARD.w) / BOARD.h / stage.w,
    down: (OPENED.top + tall / 2) / stage.h,
    looks: OPENED.looks,
  }
}
/** Before what is shared one is nearer, as far as Sophia's name has its own place at the right of the picture: so much of the page is hers,
 * and the picture ends so far from the middle of the board, in parts of that. */
const SHOWN = { most: 0.69, least: 0.5, hers: 242, ends: 0.482, down: 0.335, looks: 4.1 }
const beforeShown = ({ stage: { w } }: SetPlace): AtBoard => {
  const { most, least, hers: room, ends, down, looks } = SHOWN
  return { part: Math.min(most, Math.max(least, (0.5 - room / w) / ends)), down, looks }
}
/** A screen that is shared has all there is but the bar over it and the foot under it, and as much at each side as leaves Sophia
 * there, whole: `in` from the side of the window, and with her name between the picture and the foot. */
const SCREEN = { top: 62, under: 104, sides: 118, looks: 1.6, her: 0.5, up: { of: 0.063, more: 11 }, in: 95 }
function screenOpened({ stage, which }: SetPlace, { x, w, h }: NonNullable<typeof shows>) {
  const [wide, high] = [w * BOARD.w, h * BOARD.h]
  const sides = which === 'tall' ? 12 : SCREEN.sides
  const metre = Math.min((stage.h - SCREEN.top - SCREEN.under) / high, (stage.w - 2 * sides) / wide)
  const tall = metre * high
  const middle = which === 'tall' ? stage.h * 0.4 : SCREEN.top + (stage.h - SCREEN.top - SCREEN.under) / 2
  return {
    tall,
    top: middle - tall / 2,
    part: (metre * BOARD.w) / stage.w,
    down: middle / stage.h,
    looks: SCREEN.looks,
    across: (x + w / 2 - 0.5) * BOARD.w,
  }
}
/** Where Sophia is: over the table; or, at work on something, beside the board. She goes there as anyone would, in sight. */
const BESIDE: Record<SetPlace['which'], Record<'near' | 'open', Place3>> = {
  wide: { near: { x: 2.8, y: 4.7, z: 2.42 }, open: { x: 2.05, y: 4.9, z: 0.99 } },
  tall: { near: { x: 1.02, y: 4.7, z: 3.33 }, open: { x: 1.1, y: 4.9, z: 3.5 } },
}
/** So far from the window's side, and from the foot of what is opened, in the page's pixels; and her name, under her, has room over the foot
 * of the room. `r`: as large as her light is, in metres. */
const AT_FOOT = { side: 98, up: 26, name: 128, r: 0.3 }
/** Once it is opened she is at the foot of it, at its side: before nothing of it, and out of nobody's sight. */
function besideOpened(place: SetPlace): Place3 {
  const screen = whoAsks() === 'shown' && shows ? screenOpened(place, shows) : null
  const { part, down, tall, top, across } = screen ?? { ...openedOn(place), top: OPENED.top, across: 0 }
  const metre = (place.stage.w * part) / BOARD.w
  // Beside a screen her name is under that, and before nothing of it.
  const low = screen
    ? top + tall - (tall * SCREEN.up.of + SCREEN.up.more)
    : Math.min(top + tall - AT_FOOT.up, place.stage.h - AT_FOOT.name - AT_FOOT.r * metre)
  const [x, y] = [place.stage.w / 2 - (screen ? SCREEN.in : AT_FOOT.side), low - place.stage.h * down]
  return { x: across + x / metre, y: BESIDE.wide.open.y, z: BOARD.z - y / metre }
}
const WALKS = 380
let [hers, goes]: [Place3, Place3] = [HERS, HERS]
type Hers = 'near' | 'open' | 'table'
let herAt: Hers = 'table'
const between3 = (a: Place3, b: Place3, by: number): Place3 => ({
  x: a.x + (b.x - a.x) * by,
  y: a.y + (b.y - a.y) * by,
  z: a.z + (b.z - a.z) * by,
})
const isAt = (a: Place3, b: Place3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.004
const told = new Set<() => void>()

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** So far, and so many times larger, than where the page has it for someone at their own seat. */
function moves(el: HTMLElement, name: string, from: { x: number; y: number }, by: { x: number; y: number; k: number }) {
  el.style.setProperty(`--${name}-x`, `${(by.x - from.x * by.k).toFixed(2)}px`)
  el.style.setProperty(`--${name}-y`, `${(by.y - from.y * by.k).toFixed(2)}px`)
  el.style.setProperty(`--${name}-k`, by.k.toFixed(4))
}

const seatOf = ({ side, seat }: DOMStringMap): Seat3 | null =>
  seat === undefined ? null : { side: side === '-1' ? -1 : 1, seat: Number(seat) }

/** Everyone, where this eye has them. */
function showPeople({ el, place }: Looking) {
  for (const li of el.querySelectorAll<HTMLElement>('.gathered-seat[data-table]')) {
    const at = seatOf(li.dataset)
    const [sits, own] = [at && sitsAt(place.which, at.side, at.seat), at && seatOn(place, at.side, at.seat)]
    if (!at || !sits || !own) continue
    const seen = before(is, sits)
    li.toggleAttribute('data-away', !seen)
    const now = seen ? seatOn(place, at.side, at.seat, is) : null
    if (!now) continue
    const k = now.size / own.size
    moves(li, 'go', { x: own.x, y: own.foot }, { x: now.x, y: now.foot, k })
    // Their name is on the table, and goes with that.
    const name = writtenAt(place, at.side, at.seat, is)
    if (!name) continue
    li.style.setProperty('--went-x', `${((name.x - now.x) / k).toFixed(2)}px`)
    li.style.setProperty('--went-y', `${((name.y - now.foot) / k).toFixed(2)}px`)
  }
}

/** The room as this eye has it; or as the section's own camera does. */
function drawnBy({ place, lay }: Looking): void {
  // At its seat the section's own camera has it there, and brought it there (room-stage.tsx).
  // On the way here from another place of the room it is this eye's from the first: the way there is the room's own (lie.ts),
  // and a second camera on its own way would only bend it.
  const flies = comes !== 0 && roomNow()?.scene.swings() === true
  const seated = !flies && sameEye(is, SEATED[place.which])
  // The last of its way is drawn before it is given back: with no moves asked for, that is all of the way.
  if (!seated || ownsLook()) lookOwn(lookOf(place, is, lay, inWindow()), how === 'leans')
  if (seated) lookOwn(null)
}

function show() {
  if (!on) return
  const { el, place } = on
  drawnBy(on)
  const [own, her] = [onSet(place, HERS), onSet(place, hers, is)]
  const seen = before(is, hers)
  el.toggleAttribute('data-her-away', !seen)
  el.toggleAttribute('data-made', board !== null)
  el.toggleAttribute('data-used', board === 'open')
  // Beside a screen that is opened she is no larger than there is room for at its side.
  const large = her.metre / own.metre
  const k = board === 'open' && whoAsks() === 'shown' ? Math.min(large, SCREEN.her) : large
  if (seen) moves(el, 'her', own, { x: her.x, y: her.y, k })
  const [said, readable] = [onSet(place, SAID, is), readsBoard(is)]
  el.style.setProperty('--said-x', `${said.x.toFixed(1)}px`)
  el.style.setProperty('--said-y', `${said.y.toFixed(1)}px`)
  el.toggleAttribute('data-said-away', !readable)
  // What is over the board leans with it; once the person looks around it stays where a hand finds it.
  el.style.setProperty('--bar-x', `${(mine ? 0 : said.x - onSet(place, SAID).x).toFixed(1)}px`)
  // And it is on the board's head, wherever the stage has that.
  el.style.setProperty('--bar-y', `${Math.max(0, boardOn(place).y - ON_HEAD).toFixed(1)}px`)
  showPeople(on)
  lampAgain()
  for (const tell of seenBy) tell()
}
/** Told each time the eye has the room another way: what the page lays on its wall goes with that (map/call/OnTheWall.tsx). */
const seenBy = new Set<() => void>()
export function onSeen(tell: () => void): () => void {
  seenBy.add(tell)
  return () => {
    seenBy.delete(tell)
  }
}
/** So far from where the page has the bar to where it is on the board's edge. */
const ON_HEAD = 2

/** All of the board is before the eye, and it isn't seen along itself: there is something to read. */
const readsBoard = (eye: Eye) =>
  [-1, 0, 1].every((side) => before(eye, { x: (side * BOARD.w) / 2, y: BOARD.y, z: BOARD.z })) &&
  Math.abs(eye.turn) < 1.05

const inWindow = () => ({ w: window.innerWidth, h: window.innerHeight })

/** Whether the camera has come to one's seat, from wherever the section before left it: the eye moves only from there. */
function atSeat({ place, lay }: Looking): boolean {
  if (!sameEye(is, SEATED[place.which])) return true
  const [now, seat] = [lastLook(), lookOf(place, is, lay, inWindow())]
  return !!now && Math.abs(now.c.k / seat.c.k - 1) < 0.01 && Math.abs(now.view.pose?.turn ?? 1) < 0.01
}

/** Until the camera is there, nobody's name is before them (set.css): it is told once it is. */
let comes = 0
let setOut = 0
/** By then the room is on its way. */
const BEGINS = 160
function arrive() {
  comes = 0
  if (!on) return
  const now = performance.now()
  if (setOut === 0) setOut = now
  // Leaning to who speaks the eye has the look from the first: it is there once the room has come round to it.
  const there = calm() || (now - setOut > BEGINS && atSeat(on) && !roomNow()?.scene.swings())
  on.el.toggleAttribute('data-coming', !there)
  if (there) {
    setOut = 0
    show()
  } else comes = requestAnimationFrame(arrive)
}

/** By itself it goes slowly: it is drawn half as often, and nobody sees it. */
const LEANS_EACH = 30

function step(now: number) {
  if (how === 'leans' && now - last < LEANS_EACH) {
    frame = requestAnimationFrame(step)
    return
  }
  const dt = lapse(now, last, 60)
  if (on && atSeat(on)) is = stepped(is, to, dt, how)
  comesNear()
  hers = isAt(hers, goes) ? goes : between3(hers, goes, 1 - Math.exp(-dt / WALKS))
  roomNow()?.scene.her(hers)
  last = now
  show()
  const there = sameEye(is, to) && hers === goes
  if (there) for (const tell of told) tell()
  frame = there ? 0 : requestAnimationFrame(step)
}

function goOn() {
  if (frame !== 0) return
  last = performance.now()
  frame = requestAnimationFrame(step)
}

/** Whoever is in the room comes before its board, or goes back to their seat. */
export function seeBoard(next: Board, who: Asks = 'made', at: typeof shows = null): void {
  const was = `${whoAsks() ?? ''} ${String(board)} ${JSON.stringify(shows)}`
  boards[who] = next
  if (who === 'shown') shows = at
  const first = whoAsks()
  board = first ? boards[first] : null
  if (was === `${first ?? ''} ${String(board)} ${JSON.stringify(shows)}`) return
  if (mine) take(false)
  if (on) go(rest(), 'goes')
  sheGoes()
}
/** Sophia goes to the board, or comes back over the table. */
export function herTo(at: Hers, who: Asks = 'made'): void {
  hers3[who] = at
  sheGoes()
}
function sheGoes(): void {
  const at = hers3[whoAsks() ?? 'made']
  herAt = at
  const which = on?.place.which ?? 'wide'
  goes = at === 'table' ? HERS : on && which === 'wide' && at === 'open' ? besideOpened(on.place) : BESIDE[which][at]
  if (calm()) hers = goes
  roomNow()?.scene.her(hers)
  goOn()
}

export const herNow = (): Place3 => hers

export type Corners = readonly [Point2, Point2, Point2, Point2]
interface Point2 {
  x: number
  y: number
}
/** Where the four corners of a part of the board are on the stage once the eye is where it goes to, from its upper left round. */
export const cornersNow = (part: Point2 & { w: number; h: number }): Corners | null => onBoard(part, is)
function onBoard({ x, y, w, h }: Point2 & { w: number; h: number }, eye = to): Corners | null {
  if (!on) return null
  const { place } = on
  const at = (across: number, down: number): Point2 => {
    const seen = onSet(place, { x: (across - 0.5) * BOARD.w, y: BOARD.y, z: BOARD.z + (0.5 - down) * BOARD.h }, eye)
    return { x: seen.x, y: seen.y }
  }
  return [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)]
}
/** The box round a part of the board in the window, as it is seen this moment, at rest or on the way. */
export function boardBox({ x, y, w, h }: Point2 & { w: number; h: number }): DOMRect | null {
  if (!on) return null
  const { place } = on
  const at = (across: number, down: number) =>
    onSet(place, { x: (across - 0.5) * BOARD.w, y: BOARD.y, z: BOARD.z + (0.5 - down) * BOARD.h }, is)
  const [corner, end] = [at(x, y), at(x + w, y + h)]
  const { x: left, y: top } = place.stage
  return new DOMRect(left + corner.x, top + corner.y, end.x - corner.x, end.y - corner.y)
}
/** So near to where it goes that what is laid over the board there is where one sees it, but for less than a pixel or two. */
const NEARLY = { far: 0.012, turn: 0.002 }
const isNearly = () =>
  Math.hypot(is.x - to.x, is.y - to.y, is.z - to.z) < NEARLY.far &&
  Math.abs(is.turn - to.turn) + Math.abs(is.down - to.down) < NEARLY.turn
let nearly = false
/** Told as the eye comes to where it goes, and as it sets out from there. */
function comesNear() {
  if (nearly === isNearly()) return
  nearly = !nearly
  for (const tell of told) tell()
}
/** The same, with whether the eye is there: what is laid over it can be made ready on the way. */
export function useOnBoard(part: Point2 & { w: number; h: number }): { corners: Corners; there: boolean } | null {
  const said = useSyncExternalStore(
    (tell) => {
      told.add(tell)
      return () => told.delete(tell)
    },
    () => JSON.stringify({ corners: onBoard(part), there: isNearly() }),
    () => 'null',
  )
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- written just over this
  const at = JSON.parse(said) as { corners: Corners | null; there: boolean } | null
  return at?.corners ? { corners: at.corners, there: at.there } : null
}

function go(next: Eye, by: How) {
  // On its way to somewhere it isn't slowed by a glance: a hand that moves meanwhile would make it twice as long.
  how = by === 'leans' && how === 'goes' && !sameEye(is, to) ? 'goes' : by
  to = next
  if (calm()) is = to
  if (sameEye(is, to)) {
    show()
    comesNear()
    return
  }
  goOn()
}

function take(own: boolean) {
  on?.el.toggleAttribute('data-moved', own)
  if (mine === own) return
  mine = own
  for (const tell of told) tell()
}

/** What the eye goes before the board for, as it is asked for now. */
function before3(place: SetPlace, one: NonNullable<Board>): AtBoard {
  const [screen, opened, { which }] = [whoAsks() === 'shown', one === 'open', place]
  if (screen && opened && shows) return screenOpened(place, shows)
  if (which === 'tall') return BOARDS.tall[one]
  return opened ? openedOn(place) : screen ? beforeShown(place) : BOARDS.wide.near
}

/** Where the pointer is on the stage, from its middle, -1…1: the head goes a little with it. */
let glance = { x: 0, y: 0 }
function rest(): Eye {
  if (!on) return is
  const { which } = on.place
  if (board) {
    const opened = board === 'open'
    const eye = beforeBoard(on.place, before3(on.place, board))
    // Opened it is used: what is pressed stays under the hand.
    return calm() || opened ? eye : glancingAtBoard(eye, glance)
  }
  if (calm()) return SEATED[which]
  return glancing(leaning(which, heard.at && sitsAt(which, heard.at.side, heard.at.seat), heard.she), glance)
}

/** Back to one's own seat. */
export function sitBack(): void {
  take(false)
  go(rest(), 'goes')
}

export function goTo({ side, seat }: Seat3): void {
  const at = on && sitsAt(on.place.which, side, seat)
  if (!on || !at) return
  take(true)
  go(withThem(on.place.which, at), 'goes')
}

/** Who is heard: while nobody moved it, the eye leans to them. */
export function leanTo(at: Seat3 | null, she: boolean): void {
  clearTimeout(quiet)
  if (at || she || !(heard.at ?? heard.she)) turnTo(at, she)
  else quiet = setTimeout(() => turnTo(at, she), HUSH)
}

/** Between one who speaks and the next there is a moment: the eye doesn't go home for it. */
const HUSH = 2600
let quiet: ReturnType<typeof setTimeout> | undefined

function turnTo(at: Seat3 | null, she: boolean) {
  heard = { at, she }
  if (on && !mine) go(rest(), 'leans')
}

/** What of the stage is the room itself: not what one presses or reads on it. */
const PRESSED =
  'button, a, input, textarea, select, [role="dialog"], .dock, .stage-corner, .stage-top, .stage-body > *, .vt-root'
const isRoom = (target: EventTarget | null) => target instanceof Element && !target.closest(PRESSED)
/** A hand that moved less than this pressed; and how far one looks round for each of the page's pixels. */
const PRESS = 5
const ROUND = 0.0021

/** Who is under a place of the window, by their figure; the nearest of them. */
function whoAt(el: HTMLElement, x: number, y: number): Seat3 | null {
  const all = [...el.querySelectorAll<HTMLElement>('.gathered-seat[data-table]:not([data-away]) .gathered-body')]
  const under = all.filter((body) => {
    const r = body.getBoundingClientRect()
    return x > r.left + r.width * 0.2 && x < r.right - r.width * 0.2 && y > r.top && y < r.bottom
  })
  const li = under.at(-1)?.closest<HTMLElement>('.gathered-seat')
  return li ? seatOf(li.dataset) : null
}

/** Whom the hand is on: they come up a little to it, with their name (figure/gathered.css). */
let nearTo: Element | null = null
function near(el: HTMLElement, at: Seat3 | null): void {
  const li = at
    ? el.querySelector(`.gathered-seat[data-side="${String(at.side)}"][data-seat="${String(at.seat)}"]`)
    : null
  if (li === nearTo) return
  nearTo?.removeAttribute('data-near')
  li?.setAttribute('data-near', '')
  nearTo = li
  roomNow()?.scene.near(li?.getAttribute('data-actor') ?? null)
}

/** Her orb, as so much of the box her light is in (app/theme.css). */
const ORB = 0.29
function onHer(el: HTMLElement, x: number, y: number): boolean {
  const box = el.querySelector('.light')?.getBoundingClientRect()
  if (!box || !on) return false
  const [her, r] = [
    onSet(on.place, hers, is),
    parseFloat(getComputedStyle(el).getPropertyValue('--lr')) || box.width / 2,
  ]
  const { left, top } = el.getBoundingClientRect()
  return Math.hypot(x - left - her.x, y - top - her.y) < r * ORB
}

/** Whether a hand is on the room itself, and on nobody in it. */
export const onRoom = ({ target, clientX, clientY }: PointerEvent): boolean =>
  isRoom(target) && on !== null && !whoAt(on.el, clientX, clientY) && !onHer(on.el, clientX, clientY)

/** A press on someone goes to them; and she answers one as light does: a ring of it goes out over the room. */
function press(el: HTMLElement, x: number, y: number): void {
  const who = whoAt(el, x, y)
  if (who) goTo(who)
  else if (onHer(el, x, y)) roomNow()?.scene.rings()
}

function byHand(el: HTMLElement): () => void {
  let held: { id: number; x: number; y: number; from: Eye; far: boolean } | null = null
  const down = (e: PointerEvent) => {
    if (e.button === 0 && isRoom(e.target) && el.hasAttribute('data-live'))
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, from: to, far: false }
  }
  const look = (e: PointerEvent) => {
    if (!on || held || comes !== 0 || e.pointerType !== 'mouse') return
    near(el, isRoom(e.target) ? whoAt(el, e.clientX, e.clientY) : null)
    if (mine) return
    const { left, top, width, height } = el.getBoundingClientRect()
    glance = { x: ((e.clientX - left) / width) * 2 - 1, y: ((e.clientY - top) / height) * 2 - 1 }
    go(rest(), 'leans')
  }
  const move = (e: PointerEvent) => {
    if (!on || held?.id !== e.pointerId) return
    const [dx, dy] = [e.clientX - held.x, e.clientY - held.y]
    if (!held.far && Math.hypot(dx, dy) < PRESS) return
    if (!held.far) {
      held.far = true
      el.setPointerCapture(e.pointerId)
      el.setAttribute('data-turning', '')
    }
    take(true)
    // The room is taken by the hand: it goes with it, and the eye the other way.
    go(kept({ ...held.from, turn: held.from.turn - dx * ROUND, down: held.from.down + dy * ROUND }), 'hand')
  }
  const up = (e: PointerEvent) => {
    if (held?.id !== e.pointerId) return
    const pressed = !held.far && e.type === 'pointerup'
    held = null
    el.removeAttribute('data-turning')
    if (pressed) press(el, e.clientX, e.clientY)
  }
  const wheel = (e: WheelEvent) => {
    if (!on || !isRoom(e.target) || !el.hasAttribute('data-live')) return
    e.preventDefault()
    take(true)
    go(nearer(to, -e.deltaY * 0.0026), 'goes')
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && mine && !e.defaultPrevented) sitBack()
  }
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointermove', look, { passive: true })
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  el.addEventListener('wheel', wheel, { passive: false })
  window.addEventListener('keydown', key)
  return () => {
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointermove', look)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', up)
    el.removeEventListener('wheel', wheel)
    window.removeEventListener('keydown', key)
  }
}

/** Where the room is on this stage now, and how it lies: the eye is at its seat in it, unless it was moved. */
export function lookFrom(el: HTMLElement, place: SetPlace, lay: Lay): void {
  const other = on?.place.which !== place.which
  on = { el, place, lay }
  if (other) take(false)
  // Where she is by the board is another place on a phone: she may have been sent there before the stage was known.
  if ((other || herAt === 'open') && herAt !== 'table') sheGoes()
  if (!mine) to = rest()
  if (other) is = to
  if (other && comes === 0) arrive()
  go(to, how)
}

/** The page put someone on a seat anew: they are where the eye has them. */
export const seatedAgain = (): void => {
  if (on) showPeople(on)
}

const WRITES = ['her-x', 'her-y', 'her-k', 'said-x', 'said-y', 'bar-x', 'bar-y'].map((name) => `--${name}`)

/** The hand moves it until told to stop; then it is back at its seat, at once: the next stage begins there. */
export function looking(el: HTMLElement): () => void {
  const stop = byHand(el)
  return () => {
    stop()
    cancelAnimationFrame(frame)
    cancelAnimationFrame(comes)
    clearTimeout(quiet)
    near(el, null)
    frame = comes = setOut = 0
    glance = { x: 0, y: 0 }
    board = boards.shown = boards.made = shows = null
    hers3.shown = hers3.made = 'table'
    hers = goes = HERS
    herAt = 'table'
    roomNow()?.scene.her(HERS)
    take(false)
    el.removeAttribute('data-coming')
    for (const name of WRITES) el.style.removeProperty(name)
    el.removeAttribute('data-her-away')
    el.removeAttribute('data-made')
    el.removeAttribute('data-used')
    el.removeAttribute('data-said-away')
    on = null
    lookOwn(null)
  }
}

/** Whether the person has moved it, for the way back to be there. */
export const useAway = (): boolean =>
  useSyncExternalStore(
    (tell) => {
      told.add(tell)
      return () => told.delete(tell)
    },
    () => mine,
    () => false,
  )
