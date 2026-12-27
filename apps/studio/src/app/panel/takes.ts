// The room a panel takes on the page, told to whatever is under it so that it makes way (docs/plans/panels-grow.md): where the panel will be, and
// what it came out of. Outside React.
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Box } from './place.ts'

export interface Taken {
  to: Box
  from: Box | null
  /** A menu, which takes little, or a page of its own. */
  kind: 'menu' | 'page'
}

/** The root's mark while there is one: what has only words to quiet asks no more than this. */
const MARK = 'panel'
/** And how much of the window it takes, from the side it is at: what is laid out beside it asks for that. */
const SIDES = { left: '--panel-left', right: '--panel-right' } as const
const AIR = 14
/** Past the middle of the window by its own middle, it is at that side; nearly as wide as the window, at none. */
const [WIDE, MENU] = [0.72, 'menu']
let now: Taken | null = null
const told = new Set<(taken: Taken | null) => void>()

export const taken = (): Taken | null => now

export function takes(next: Taken | null): void {
  if (next === now) return
  now = next
  const root = document.documentElement
  if (next) root.dataset[MARK] = next.kind
  else delete root.dataset[MARK]
  sidesTo(root, next)
  for (const tell of told) tell(next)
}

function sidesTo(root: HTMLElement, next: Taken | null): void {
  const w = window.innerWidth
  const beside = next && next.kind !== MENU && next.to.w < w * WIDE ? next.to : null
  const at = beside && (beside.x + beside.w / 2 > w / 2 ? 'right' : 'left')
  if (at) root.dataset['panelAt'] = at
  else delete root.dataset['panelAt']
  for (const side of ['left', 'right'] as const)
    if (beside && side === at)
      root.style.setProperty(
        SIDES[side],
        `${Math.round((side === 'right' ? w - beside.x : beside.x + beside.w) + AIR)}px`,
      )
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
  const is = useSyncExternalStore(onTaken, () => now !== null)
  const [quiet, setQuiet] = useState(is)
  if (is && !quiet) setQuiet(true)
  useEffect(() => {
    if (is) return undefined
    const back = setTimeout(() => setQuiet(false), COMES_BACK)
    return () => clearTimeout(back)
  }, [is])
  return quiet
}
