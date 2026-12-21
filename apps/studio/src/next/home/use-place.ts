// Home's place (place.ts) joined to the page: restored once as the cards first stand, kept as the person scrolls.
// The row of a phone is put back with its card in the middle; a desk has no row to move.
import { useEffect, useLayoutEffect, useState } from 'react'
import { keepPlace, middleOf, placeOf } from './place.ts'
import type { Place } from './place.ts'

/** Puts the phone's row back with `candidateId`'s card in the middle, where the cards stand in a row that scrolls. */
function showCard(candidateId: string) {
  const card = [...document.querySelectorAll<HTMLElement>('[data-next] [data-field] [data-slot]')]
    .find((slot) => slot.dataset['slot'] === candidateId)
    ?.querySelector<HTMLElement>('.vs-stays > .vs-card')
  const row = card?.closest<HTMLElement>('.vs-cards')
  if (!card || !row || row.scrollWidth <= row.clientWidth) return
  row.scrollLeft = middleOf({ left: card.offsetLeft, width: card.offsetWidth }, { width: row.clientWidth })
}

/** The place Home starts from (as it was left), and the page kept in step with it from then on. */
export function usePlace(account: string): Place {
  const [start] = useState(() => placeOf(account))
  useLayoutEffect(() => {
    // After the cards have been arranged (use-arrange.ts runs in the next frame), so the page is as tall as it will be.
    const frame = requestAnimationFrame(() => {
      if (start.front !== null) showCard(start.front)
      if (start.scrollY > 0) window.scrollTo(0, start.scrollY)
    })
    return () => cancelAnimationFrame(frame)
  }, [start])
  useEffect(() => {
    let queued = 0
    const onScroll = () => {
      cancelAnimationFrame(queued)
      queued = requestAnimationFrame(() => keepPlace(account, { scrollY: window.scrollY }))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(queued)
      window.removeEventListener('scroll', onScroll)
    }
  }, [account])
  return start
}
