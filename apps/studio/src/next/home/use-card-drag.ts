// Dragging a card on Home's desk: a press that travels is a drag, and a card let go over another changes places with
// it (desk.ts). Every step is shown. Under way: the card leaves the desk and follows the pointer, and the card it is
// over makes room. Done: the two glide into each other's place (use-arrange.ts). Let go over nothing, or Escape: the
// card comes back to where it stood. A press that does not travel is still a press: the card opens as before. Only on
// the desk-wide field and with a fine pointer; on a phone the cards are a row the finger scrolls. The keyboard moves a
// card too, at any width (NextHome.tsx: Alt and an arrow), and settles the cards the same way first (`settle`).
import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { flushSync } from 'react-dom'
import { DRAG_STARTS_PX, dropOn } from './desk.ts'
import type { Box } from './desk.ts'
import { droppedAt } from './use-arrange.ts'

const DESK = '(min-width: 1041px)'
const SLOT = '[data-slot]'
const CARD = '.vs-stays > .vs-card'
/** What has a press of its own on a card: a drag never starts there. The opener is the card itself. */
const OWN_PRESS = 'button:not(.vs-open), a, input, textarea, select, summary'

interface Drag {
  readonly card: HTMLElement
  readonly id: string
  readonly x: number
  readonly y: number
  dx: number
  dy: number
  on: boolean
  over: string | null
}

type Swap = (a: string, b: string) => void

const cardOf = (slot: HTMLElement): HTMLElement | null => slot.querySelector<HTMLElement>(CARD)

/** A drag is for the desk-wide field and a fine pointer's main button. */
const mayDrag = (e: PointerEvent): boolean =>
  e.button === 0 && e.pointerType !== 'touch' && window.matchMedia(DESK).matches

/** The card under a press and whose it is, when the press is on the card as it stands on the desk. */
function cardUnder(field: HTMLElement, target: Element): { card: HTMLElement; id: string } | null {
  const slot = target.closest<HTMLElement>(SLOT)
  const card = slot ? cardOf(slot) : null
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
  return under ? { ...under, x: e.clientX, y: e.clientY, dx: 0, dy: 0, on: false, over: null } : null
}

function boxesOf(field: HTMLElement): Box[] {
  return [...field.querySelectorAll<HTMLElement>(SLOT)].flatMap((slot) => {
    const card = cardOf(slot)
    const id = slot.dataset['slot']
    if (!card || !id) return []
    const { left, top, right, bottom } = card.getBoundingClientRect()
    return [{ id, left, top, right, bottom }]
  })
}

/** Says which card the dragged one would change places with; none takes the word away. */
function offer(field: HTMLElement, id: string | null) {
  for (const slot of field.querySelectorAll<HTMLElement>(SLOT)) {
    const card = cardOf(slot)
    if (card) card.toggleAttribute('data-drop', id !== null && slot.dataset['slot'] === id)
  }
}

/** Once a card has been on the desk its entrance is over: moved in the document, it must not come in again. */
export function settle(field: HTMLElement): void {
  for (const card of field.querySelectorAll(CARD)) card.setAttribute('data-settled', '')
}

function follow(drag: Drag, field: HTMLElement, e: PointerEvent) {
  drag.dx = e.clientX - drag.x
  drag.dy = e.clientY - drag.y
  if (!drag.on) {
    if (Math.hypot(drag.dx, drag.dy) < DRAG_STARTS_PX) return
    drag.on = true
    drag.card.setAttribute('data-dragging', '')
    field.setAttribute('data-arranging', '')
    settle(field)
  }
  drag.card.style.setProperty('transform', `translate(${String(drag.dx)}px, ${String(drag.dy)}px)`)
  const over = dropOn(boxesOf(field), drag.id, e.clientX, e.clientY)
  if (over === drag.over) return
  drag.over = over
  offer(field, over)
}

/** The card goes back to where it stood, seen to travel unless motion is reduced. */
function comeBack({ card, dx, dy }: Drag) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof card.animate !== 'function') return
  card.animate([{ transform: `translate(${String(dx)}px, ${String(dy)}px)` }, { transform: 'none' }], {
    duration: Number.parseFloat(getComputedStyle(card).getPropertyValue('--vn-motion-duration-enter')) || 0,
    easing: getComputedStyle(card).getPropertyValue('--vn-motion-easing-settle').trim() || 'ease',
  })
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

function letGo(drag: Drag, field: HTMLElement, swap: Swap | null) {
  field.removeAttribute('data-arranging')
  drag.card.removeAttribute('data-dragging')
  offer(field, null)
  const onto = swap ? drag.over : null
  if (onto !== null && swap) {
    // Where the card was let go is where its glide starts, not the place it was lifted from.
    droppedAt(field, drag.id, drag.dx, drag.dy)
    flushSync(() => {
      swap(drag.id, onto)
    })
    drag.card.style.removeProperty('transform')
  } else {
    drag.card.style.removeProperty('transform')
    comeBack(drag)
  }
  swallowClick()
}

/** While the field is mounted, its cards can be dragged onto one another; `swap` is told which two change places. */
export function useCardDrag(field: RefObject<HTMLElement | null>, swap: Swap): void {
  const latest = useRef(swap)
  useEffect(() => {
    latest.current = swap
  }, [swap])
  useEffect(() => {
    const el = field.current
    if (!el) return undefined
    let drag: Drag | null = null
    const end = (how: Swap | null) => {
      if (drag?.on) letGo(drag, el, how)
      drag = null
    }
    const down = (e: PointerEvent) => {
      drag = pressed(el, e)
    }
    const move = (e: PointerEvent) => {
      if (drag) follow(drag, el, e)
    }
    const up = () => {
      end(latest.current)
    }
    const cancel = () => {
      end(null)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && drag?.on) end(null)
    }
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key)
    return () => {
      end(null)
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key)
    }
  }, [field])
}
