// A sheet's surface, where the pilot's look is on (docs/plans/panels-grow.md): `paper` is what grows; `back`, where it took over from another
// panel that is come back to. And a menu's, which is the first page of what its rows open: it hangs where its control says.
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { paperIn, Surface } from './surface.ts'
import { goesBack, taken, wayBack } from './way-back.ts'
import { grows } from './worn.ts'

const EDGE = 8

export interface Panel {
  grows: boolean
  paper: RefObject<SVGSVGElement | null>
  back: (() => void) | undefined
}

/** What it opened from: what has the focus, or, asked for by a key alone, where the focus will go as it closes. */
function openerOf(returnTo: (() => HTMLElement | null) | undefined): Element | null {
  const at = document.activeElement
  return at === document.body ? (returnTo?.() ?? null) : at
}

/** `from`: what it comes out of, wherever one is, and it stands in the middle of the window. */
export function usePanel(
  panel: RefObject<HTMLElement | null>,
  onClose: () => void,
  returnTo?: () => HTMLElement | null,
  from?: () => Element | null,
): Panel {
  const [on] = useState(grows)
  const [before] = useState(() => (on ? wayBack() : null))
  const paper = useRef<SVGSVGElement>(null)
  const home = useRef(returnTo)
  const out = useRef(from)
  useLayoutEffect(() => {
    if (!on || !panel.current || !paper.current) return undefined
    taken()
    const by = out.current ? out.current() : openerOf(home.current)
    const surface = new Surface(panel.current, paper.current, by, 'page', { middle: out.current !== undefined })
    panel.current.dataset['way'] = surface.way
    return () => surface.leave()
  }, [on, panel])
  const back = before
    ? () => {
        goesBack()
        onClose()
        before()
      }
    : undefined
  return { grows: on, paper, back }
}

/** Put in a `Menu`: it grows out of its control, gives way to what a row of it opens, and goes back into the control. */
export function useMenuPanel(mark: RefObject<HTMLElement | null>, opener: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const menu = mark.current?.closest<HTMLElement>('.menu')
    if (!menu || !grows()) return undefined
    // Beside a name near the window's edge, it moves in as far as it has to.
    const over = menu.getBoundingClientRect().right - (window.innerWidth - EDGE)
    if (over > 0) menu.style.marginLeft = `${-over}px`
    const paper = paperIn()
    menu.before(paper)
    const surface = new Surface(menu, paper, opener.current, 'menu')
    menu.dataset['way'] = surface.way
    return () => {
      surface.leave()
      paper.remove()
    }
  }, [mark, opener])
}
