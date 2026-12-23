// Moves the eye in the set by hand (docs/plans/studio-room.md): a drag turns it, the wheel brings it nearer, a press on
// someone goes to them, and Esc or «Back to your seat» goes back. All that is of the room goes together: its picture and
// light (scene.eye), and who and what the page has in it (set.css), by the same three numbers.
import { useSyncExternalStore } from 'react'
import { lampAgain } from '../world/lamp.ts'
import { roomNow } from '../world/world.ts'
import { AT_SEAT, kept, leaning, nearer, sameEye, toward, withThem, type Eye, type How } from './eye.ts'
import type { SetPlace } from './place.ts'

interface Looking {
  el: HTMLElement
  place: SetPlace
}

let on: Looking | null = null
let [is, to]: [Eye, Eye] = [AT_SEAT, AT_SEAT]
let how: How = 'goes'
/** The person moved it: it stays there until they go back. */
let mine = false
/** Who speaks, by where they are from one's seat; and whether Sophia does. */
let heard: { at: { x: number } | null; she: boolean } = { at: null, she: false }
let [frame, last] = [0, 0]
const told = new Set<() => void>()

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function show() {
  if (!on) return
  const { el, place } = on
  el.style.setProperty('--eye-x', `${is.x.toFixed(2)}px`)
  el.style.setProperty('--eye-y', `${is.y.toFixed(2)}px`)
  el.style.setProperty('--eye-z', is.z.toFixed(4))
  roomNow()?.scene.eye({ ...is, at: { x: place.stage.x + place.stage.w / 2, y: place.stage.y + place.stage.h * 0.42 } })
  lampAgain()
}

function step(now: number) {
  is = toward(is, to, Math.min(60, now - last), how)
  last = now
  show()
  frame = sameEye(is, to) ? 0 : requestAnimationFrame(step)
}

function go(next: Eye, by: How) {
  to = next
  how = by
  if (calm()) is = to
  if (sameEye(is, to)) {
    show()
    return
  }
  if (frame !== 0) return
  last = performance.now()
  frame = requestAnimationFrame(step)
}

function take(own: boolean) {
  if (mine === own) return
  mine = own
  for (const tell of told) tell()
}

const rest = () => (on && !calm() ? leaning(heard.at, heard.she, on.place) : AT_SEAT)

/** Back to one's own seat. */
export function sitBack(): void {
  take(false)
  go(rest(), 'goes')
}

export function goTo(at: { x: number; y: number }): void {
  if (!on) return
  take(true)
  go(withThem(at, on.place), 'goes')
}

/** Who is heard: while nobody moved it, the eye leans to them. */
export function leanTo(at: { x: number } | null, she: boolean): void {
  heard = { at, she }
  if (!mine) go(rest(), 'leans')
}

/** What of the stage is the room itself: not what one presses or reads on it. */
const PRESSED =
  'button, a, input, textarea, select, [role="dialog"], .dock, .stage-corner, .stage-top, .stage-body > *, .vt-root'
const isRoom = (target: EventTarget | null) => target instanceof Element && !target.closest(PRESSED)
/** A hand that moved less than this pressed. */
const PRESS = 5

/** Who is under a place of the window, by their figure; the nearest of them. */
function whoAt(el: HTMLElement, x: number, y: number): HTMLElement | null {
  const all = [...el.querySelectorAll<HTMLElement>('.gathered-seat[data-table] .gathered-body')]
  const under = all.filter((body) => {
    const r = body.getBoundingClientRect()
    return x > r.left + r.width * 0.2 && x < r.right - r.width * 0.2 && y > r.top && y < r.bottom
  })
  return under.at(-1)?.closest<HTMLElement>('.gathered-seat') ?? null
}

/** Where someone is from one's seat: their place says it. */
const headOf = ({ style }: HTMLElement) => ({
  x: parseFloat(style.getPropertyValue('--x')),
  y: parseFloat(style.getPropertyValue('--foot')) - parseFloat(style.getPropertyValue('--size')) * 0.72,
})

function byHand(el: HTMLElement): () => void {
  let held: { id: number; x: number; y: number; from: Eye; far: boolean } | null = null
  const down = (e: PointerEvent) => {
    if (e.button === 0 && isRoom(e.target) && el.hasAttribute('data-live'))
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, from: to, far: false }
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
    go(kept({ ...held.from, x: held.from.x + dx, y: held.from.y + dy }, on.place), 'hand')
  }
  const up = (e: PointerEvent) => {
    if (held?.id !== e.pointerId) return
    const who = held.far || e.type !== 'pointerup' ? null : whoAt(el, e.clientX, e.clientY)
    held = null
    el.removeAttribute('data-turning')
    if (who) goTo(headOf(who))
  }
  const wheel = (e: WheelEvent) => {
    if (!on || !isRoom(e.target) || !el.hasAttribute('data-live')) return
    e.preventDefault()
    const { left, top } = el.getBoundingClientRect()
    const next = nearer(to, Math.exp(-e.deltaY * 0.0016), { x: e.clientX - left, y: e.clientY - top }, on.place)
    if (next.z <= 1.001 && e.deltaY > 0) {
      sitBack()
      return
    }
    take(true)
    go(next, 'goes')
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && mine && !e.defaultPrevented) sitBack()
  }
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  el.addEventListener('wheel', wheel, { passive: false })
  window.addEventListener('keydown', key)
  return () => {
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', up)
    el.removeEventListener('wheel', wheel)
    window.removeEventListener('keydown', key)
  }
}

/** The set is on this stage now, there; the eye keeps to it. */
export function lookFrom(el: HTMLElement, place: SetPlace): void {
  on = { el, place }
  to = mine ? kept(to, place) : rest()
  is = kept(is, place)
  go(to, how)
}

/** The hand moves it until told to stop; then it is back at its seat, at once: the next stage begins there. */
export function looking(el: HTMLElement): () => void {
  const stop = byHand(el)
  return () => {
    stop()
    cancelAnimationFrame(frame)
    frame = 0
    ;[is, to] = [AT_SEAT, AT_SEAT]
    show()
    take(false)
    for (const name of ['--eye-x', '--eye-y', '--eye-z']) el.style.removeProperty(name)
    on = null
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
