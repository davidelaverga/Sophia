// What stands beside the page and is read with it (docs/plans/panels-grow.md): the chat, who is in the call, the brief, a report. It is the same
// drop as a panel: it comes out of what was pressed, goes back into it, and the page goes aside for it. But the page goes on saying what it says,
// and one goes on in it. Its place is told by its styles. All of a section (features/studio/FullView.tsx) is that same drop over the page.
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { paperIn, Surface } from './surface.ts'
import { grows } from './worn.ts'

/** Until so long after the page is there, what is open was open as one came. */
const CAME = 400
const began = performance.now()

export function useBeside(
  panel: RefObject<HTMLElement | null>,
  open: boolean,
  opener: () => Element | null,
  kind: 'beside' | 'full' = 'beside',
): void {
  const by = useRef(opener)
  by.current = opener
  const first = useRef(true)
  useLayoutEffect(() => {
    const el = panel.current
    const still = first.current && performance.now() - began < CAME
    first.current = false
    if (!open || !el || !grows()) return undefined
    const paper = paperIn()
    paper.dataset[kind] = ''
    // Drawn against the same as it stands against.
    paper.style.position = getComputedStyle(el).position
    el.before(paper)
    const surface = new Surface(el, paper, by.current(), kind, { still })
    return () => {
      // The page has put it out of sight already: it is seen for as long as what it leaves is made of it.
      const { hidden } = el
      el.hidden = false
      surface.leave()
      el.hidden = hidden
      paper.remove()
    }
  }, [panel, open, kind])
}
