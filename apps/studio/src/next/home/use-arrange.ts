// The arrangement applied (arrange.ts): on a desk-wide field each lower card rises to stand under its own neighbour, and
// the field gives back the room that leaves. It only moves what the stylesheet already drew (a `translate`), so the
// order in the document, the focus order and what a screen reader meets are untouched; without it Home is whole, only
// less tidy. Re-run when a card changes size or the cards change.
import { useLayoutEffect, useRef } from 'react'
import { arrange } from './arrange.ts'

const DESK = '(min-width: 1041px)'
const CARDS = '.vs-stays > .vs-card'

/** Where the layout put an element's top, down the page: a scale, a rise or a running entrance does not move it. */
function laidTop(el: HTMLElement): number {
  let top = 0
  for (let at: Element | null = el; at instanceof HTMLElement; at = at.offsetParent) top += at.offsetTop
  return top
}

function apply(field: HTMLElement) {
  const grid = field.querySelector<HTMLElement>('.vs-cards')
  const cards = [...field.querySelectorAll<HTMLElement>(CARDS)]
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

/** A ref for Home's field of cards: while it is mounted, the cards in it are kept arranged. */
export function useArrange<T extends HTMLElement>() {
  const field = useRef<T>(null)
  useLayoutEffect(() => {
    const el = field.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    let queued = 0
    const run = () => {
      cancelAnimationFrame(queued)
      queued = requestAnimationFrame(() => apply(el))
    }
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
      cancelAnimationFrame(queued)
      sizes.disconnect()
      changes.disconnect()
    }
  }, [])
  return field
}
