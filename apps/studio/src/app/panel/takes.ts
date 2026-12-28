// The room a panel takes on the page, told to whatever is under it so that it makes way (docs/plans/panels-grow.md): where the panel will be, and
// what it came out of. Outside React.
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Box } from './place.ts'

export interface Taken {
  to: Box
  from: Box | null
  /** A menu, which takes little, or a page of its own; what stands beside the page and is read with it (useBeside.ts); or all of a section,
   * which one stays in and opens the others from (features/studio/FullView.tsx). */
  kind: 'menu' | 'page' | 'beside' | 'full'
  /** It stands in the middle of the window: there is no side to go to. */
  middle?: boolean
}

/** The root's mark while there is one: what has only words to quiet asks no more than this. */
const MARK = 'panel'
/** And how much of the window it takes, from the side it is at: what is laid out beside it asks for that. */
const SIDES = { left: '--panel-left', right: '--panel-right' } as const
const AIR = 14
/** Past the middle of the window by its own middle, it is at that side; nearly as wide as the window, at none. */
const [WIDE, MENU] = [0.72, 'menu']
/** What is read instead of the page, and what is read beside it: the page makes room for either, and says nothing only for the first. */
let now: Taken | null = null
let beside: Taken | null = null
let full: Taken | null = null
const told = new Set<(taken: Taken | null) => void>()

export const taken = (): Taken | null => now ?? full

export function takes(next: Taken | null, kind: Taken['kind'] = next?.kind ?? 'page'): void {
  const root = document.documentElement
  if (kind === 'beside') {
    beside = next
    sidesTo(root)
    return
  }
  if (kind === 'full') {
    full = next
    root.toggleAttribute('data-full', next !== null)
    for (const tell of told) tell(taken())
    return
  }
  if (next === now) return
  now = next
  if (next) root.dataset[MARK] = next.kind
  else delete root.dataset[MARK]
  sidesTo(root)
  for (const tell of told) tell(taken())
}

const atASide = (one: Taken | null): Box | null =>
  one && one.kind !== MENU && !one.middle && one.to.w < window.innerWidth * WIDE ? one.to : null
function sidesTo(root: HTMLElement): void {
  const w = window.innerWidth
  const is = atASide(now) ?? atASide(beside)
  const at = is && (is.x + is.w / 2 > w / 2 ? 'right' : 'left')
  if (at) root.dataset['panelAt'] = at
  else delete root.dataset['panelAt']
  for (const side of ['left', 'right'] as const)
    if (is && side === at)
      root.style.setProperty(SIDES[side], `${Math.round((side === 'right' ? w - is.x : is.x + is.w) + AIR)}px`)
    else root.style.removeProperty(SIDES[side])
}

export const onTaken = (tell: (taken: Taken | null) => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
/** It is a page's own way back that is waited for, and then what is written on it comes. */
const COMES_BACK = 420
/** Whether what is written on the page says nothing: while there is a panel, and until the page is back where it was. */
export function useQuiet(): boolean {
  const is = useSyncExternalStore(onTaken, () => taken() !== null)
  const [quiet, setQuiet] = useState(is)
  if (is && !quiet) setQuiet(true)
  useEffect(() => {
    if (is) return undefined
    const back = setTimeout(() => setQuiet(false), COMES_BACK)
    return () => clearTimeout(back)
  }, [is])
  return quiet
}
