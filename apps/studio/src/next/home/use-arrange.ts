// The arrangement applied (arrange.ts): on a desk-wide field each lower card rises to stand under its own neighbour, and
// the field gives back the room that leaves. It only moves what the stylesheet already drew (a `translate`), so the
// order in the document, the focus order and what a screen reader meets are untouched; without it Home is whole, only
// less tidy. Re-run when a card changes size or the cards change. When the cards themselves change (one left, one
// arrived), those that stay glide from where they stood to where they now stand, so nothing jumps under the eye; under
// reduced motion they are simply there.
import { useLayoutEffect, useRef } from 'react'
import { arrange, glidesOf } from './arrange.ts'
import type { Places } from './arrange.ts'

const DESK = '(min-width: 1041px)'
const CARDS = '.vs-stays > .vs-card'

/** Where the layout put an element's top, down the page: a scale, a rise or a running entrance does not move it. */
function laidTop(el: HTMLElement): number {
  let top = 0
  for (let at: Element | null = el; at instanceof HTMLElement; at = at.offsetParent) top += at.offsetTop
  return top
}

const slotOf = (card: HTMLElement): string => card.closest<HTMLElement>('[data-slot]')?.dataset['slot'] ?? ''
const tokenMs = (el: HTMLElement, name: string): number =>
  Number.parseFloat(getComputedStyle(el).getPropertyValue(name))

/** Where the layout put an element's left edge, across the page, as `laidTop` reads its top. */
function laidLeft(el: HTMLElement): number {
  let left = 0
  for (let at: Element | null = el; at instanceof HTMLElement; at = at.offsetParent) left += at.offsetLeft
  return left
}

/**
 * Where each card stands once arranged: where the layout put it, and the rise the arrangement gave it. Read from the
 * layout, not from the screen, so a card still on its way in (or lifted under the pointer) is where it will rest.
 */
function standing(cards: readonly HTMLElement[]): Places {
  const now = new Map<string, { left: number; top: number }>()
  for (const card of cards) {
    const rise = Number.parseFloat(card.style.getPropertyValue('translate').split(' ')[1] ?? '') || 0
    now.set(slotOf(card), { left: laidLeft(card), top: laidTop(card) + rise })
  }
  return now
}

/** The cards that stayed glide from where they stood to where they stand now (arrange.ts, glidesOf), in the enter duration. */
function glide(cards: readonly HTMLElement[], before: Places, now: Places) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const byId = new Map(cards.map((card) => [slotOf(card), card]))
  for (const { id, dx, dy } of glidesOf(before, now)) {
    const card = byId.get(id)
    if (!card || typeof card.animate !== 'function') continue
    card.animate([{ transform: `translate(${String(dx)}px, ${String(dy)}px)` }, { transform: 'none' }], {
      duration: tokenMs(card, '--vn-motion-duration-enter') || 0,
      easing: getComputedStyle(card).getPropertyValue('--vn-motion-easing-settle').trim() || 'ease',
    })
  }
}

function apply(field: HTMLElement, before: Places): Places {
  const cards = [...field.querySelectorAll<HTMLElement>(CARDS)]
  arrangeCards(field, cards)
  const now = standing(cards)
  glide(cards, before, now)
  return now
}

function arrangeCards(field: HTMLElement, cards: readonly HTMLElement[]) {
  const grid = field.querySelector<HTMLElement>('.vs-cards')
  for (const card of cards) card.style.removeProperty('translate')
  field.style.removeProperty('margin-bottom')
  if (!grid || !window.matchMedia(DESK).matches) return
  const gap = Number.parseFloat(getComputedStyle(grid).rowGap) || 0
  const stood = cards.map((card) => {
    const top = laidTop(card)
    return { top, bottom: top + card.offsetHeight }
  })
  const { rises, slack } = arrange(stood, gap, laidTop(grid) + grid.offsetHeight)
  cards.forEach((card, place) => {
    const rise = rises[place] ?? 0
    if (rise < 0) card.style.setProperty('translate', `0 ${rise}px`)
  })
  if (slack > 0) field.style.setProperty('margin-bottom', `${-slack}px`)
}

/** By field, the way to tell its arrangement that a card was let go away from where it stood. */
const nudges = new WeakMap<HTMLElement, (id: string, dx: number, dy: number) => void>()

/**
 * A dragged card was let go `dx`, `dy` from its place (use-card-drag.ts): its next glide starts there, so it is seen to
 * travel from the pointer and not from the place it was lifted from.
 */
export function droppedAt(field: HTMLElement, id: string, dx: number, dy: number): void {
  nudges.get(field)?.(id, dx, dy)
}

/** A ref for Home's field of cards: while it is mounted, the cards in it are kept arranged. */
export function useArrange<T extends HTMLElement>() {
  const field = useRef<T>(null)
  useLayoutEffect(() => {
    const el = field.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    let queued = 0
    let stood: Places = new Map()
    const run = () => {
      cancelAnimationFrame(queued)
      queued = requestAnimationFrame(() => {
        stood = apply(el, stood)
      })
    }
    nudges.set(el, (id, dx, dy) => {
      const was = stood.get(id)
      if (was) stood = new Map(stood).set(id, { left: was.left + dx, top: was.top + dy })
    })
    const sizes = new ResizeObserver(run)
    const watch = () => {
      sizes.disconnect()
      sizes.observe(el)
      for (const card of el.querySelectorAll(CARDS)) sizes.observe(card)
      run()
    }
    const changes = new MutationObserver(watch)
    changes.observe(el, { childList: true, subtree: true })
    watch()
    return () => {
      nudges.delete(el)
      cancelAnimationFrame(queued)
      sizes.disconnect()
      changes.disconnect()
    }
  }, [])
  return field
}
