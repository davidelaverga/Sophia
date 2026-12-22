// Carrying a thing on Home's desk: a press that travels is a drag, and what is let go stays where it was left. Every step
// is shown. Under way: it leaves the air it was in, follows the hand and leans into the way it is carried, and the others
// make room where it is (use-float.ts). Done: it settles there. Escape, or the browser taking the pointer away: it goes back
// to where it stood. A press that does not travel is still a press: the card opens as before. Only on the desk-wide field
// and with a fine pointer; on a phone the cards are a row the finger scrolls. The keyboard moves a card too, at any width
// (NextHome.tsx: Alt and an arrow).
import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { DRAG_STARTS_PX } from './desk.ts'
import type { Spot } from './scatter.ts'
import { DESK } from './use-float.ts'
import type { Hand } from './use-float.ts'

const SLOT = '[data-slot]'
const CARD = '.vs-stays > .vs-card'
/** What has a press of its own on a card: a drag never starts there. The opener is the card itself. */
const OWN_PRESS = 'button:not(.vs-open), a, input, textarea, select, summary'

interface Drag {
  readonly card: HTMLElement
  readonly id: string
  readonly x: number
  readonly y: number
  on: boolean
}

/** Told where one was left. */
type Leave = (id: string, at: Spot) => void

/** A drag is for the desk-wide field and a fine pointer's main button. */
const mayDrag = (e: PointerEvent): boolean =>
  e.button === 0 && e.pointerType !== 'touch' && window.matchMedia(DESK).matches

/** The card under a press and whose it is, when the press is on the card as it stands on the desk. */
function cardUnder(field: HTMLElement, target: Element): { card: HTMLElement; id: string } | null {
  const slot = target.closest<HTMLElement>(SLOT)
  const card = slot?.querySelector<HTMLElement>(CARD) ?? null
  const id = slot?.dataset['slot']
  if (!slot || !card || !id || !field.contains(slot)) return null
  if (!card.contains(target) || slot.dataset['open'] !== undefined) return null
  return { card, id }
}

/** The card a press began on, when a drag may start there. */
function pressed(field: HTMLElement, e: PointerEvent): Drag | null {
  const target = e.target instanceof Element ? e.target : null
  if (!target || !mayDrag(e) || target.closest(OWN_PRESS)) return null
  const under = cardUnder(field, target)
  return under ? { ...under, x: e.clientX, y: e.clientY, on: false } : null
}

/** Once a card has been in the row its entrance is over: moved in the document, it must not come in again. */
export function settle(field: HTMLElement): void {
  for (const card of field.querySelectorAll(CARD)) card.setAttribute('data-settled', '')
}

const stop = (e: Event) => {
  e.stopPropagation()
  e.preventDefault()
}

/** The click that follows a drag's release is not a press on the card. */
function swallowClick() {
  window.addEventListener('click', stop, { capture: true, once: true })
  window.setTimeout(() => {
    window.removeEventListener('click', stop, { capture: true })
  }, 0)
}

function follow(drag: Drag, field: HTMLElement, hand: Hand, e: PointerEvent) {
  const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y]
  if (!drag.on) {
    if (Math.hypot(dx, dy) < DRAG_STARTS_PX) return
    drag.on = true
    drag.card.setAttribute('data-dragging', '')
    field.setAttribute('data-arranging', '')
    hand.take(drag.id)
  }
  hand.carry(dx, dy)
}

function letGo(drag: Drag, field: HTMLElement, hand: Hand, keep: Leave | null) {
  field.removeAttribute('data-arranging')
  drag.card.removeAttribute('data-dragging')
  const at = hand.leave(keep !== null)
  if (at && keep) keep(drag.id, at)
  swallowClick()
}

/** While the field is mounted, its cards can be carried; `leave` is told where each was left. */
export function useCardDrag(field: RefObject<HTMLElement | null>, hand: RefObject<Hand>, leave: Leave): void {
  const latest = useRef(leave)
  useEffect(() => {
    latest.current = leave
  }, [leave])
  useEffect(() => {
    const el = field.current
    if (!el) return undefined
    let drag: Drag | null = null
    const end = (keep: Leave | null) => {
      if (drag?.on) letGo(drag, el, hand.current, keep)
      drag = null
    }
    const down = (e: PointerEvent) => {
      drag = pressed(el, e)
    }
    const move = (e: PointerEvent) => {
      if (drag) follow(drag, el, hand.current, e)
    }
    const up = () => end((id, at) => latest.current(id, at))
    const cancel = () => end(null)
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !drag?.on) return
      stop(e)
      cancel()
    }
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key, true)
    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key, true)
    }
  }, [field, hand])
}
