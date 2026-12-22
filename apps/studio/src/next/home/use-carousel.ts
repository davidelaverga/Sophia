// The phone's row applied (carousel.ts): the card nearest the middle is marked as the one in front, so the stylesheet
// can set the others a step back, and the dots under the row say where the person is. It marks and counts only; the
// scrolling and the snapping are the browser's own. Without it the row still scrolls, with every card at full size.
import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import { frontOf } from './carousel.ts'

/** Every stop of the row: a card, or the plain card one fell back to. */
const CARDS = '.vs-stays > .vs-card, .vs-cards > .vs-fallback'

export interface Row {
  readonly count: number
  readonly front: number
}

const NO_ROW: Row = { count: 0, front: -1 }

function mark(field: HTMLElement, worded: boolean): Row {
  const row = field.querySelector<HTMLElement>('.vs-cards')
  if (!row) return NO_ROW
  const cards = [...row.querySelectorAll<HTMLElement>(CARDS)]
  const front = frontOf(
    cards.map((card) => card.getBoundingClientRect()),
    row.getBoundingClientRect(),
  )
  row.dataset.row = ''
  cards.forEach((card, place) => card.toggleAttribute('data-front', place === front))
  // Over the room each of them is said in words, as the one that stands on a desk is (stand.css).
  if (worded) for (const card of cards) card.closest('.vs-slot')?.toggleAttribute('data-stands', true)
  return { count: cards.length, front }
}

/** Which card of the field stands in front, kept as the row scrolls and as cards come and go. */
export function useCarousel(field: RefObject<HTMLElement | null>, worded = false): Row {
  const [row, setRow] = useState<Row>(NO_ROW)
  useLayoutEffect(() => {
    const el = field.current
    if (!el) return undefined
    let queued = 0
    const run = () => {
      cancelAnimationFrame(queued)
      queued = requestAnimationFrame(() => {
        const now = mark(el, worded)
        setRow((was) => (was.count === now.count && was.front === now.front ? was : now))
      })
    }
    const changes = new MutationObserver(run)
    changes.observe(el, { childList: true, subtree: true })
    el.addEventListener('scroll', run, { capture: true, passive: true })
    window.addEventListener('resize', run)
    run()
    return () => {
      cancelAnimationFrame(queued)
      changes.disconnect()
      el.removeEventListener('scroll', run, { capture: true })
      window.removeEventListener('resize', run)
    }
  }, [field, worded])
  return row
}
