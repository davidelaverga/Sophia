// The screens shared in the call and which of them this person looks at (two-screens.md): the newest, unless they chose another that is
// still shared. It is one choice wherever they look from (the board, the tiles, the foot of a section), so it is kept here, outside React.
import { useSyncExternalStore } from 'react'

interface Feed {
  identity: string
  source: 'camera' | 'screen'
}

interface Kept {
  /** Whose there are, the newest last. */
  order: readonly string[]
  chosen: string | null
}
let kept: Kept = { order: [], chosen: null }
const told = new Set<() => void>()

/** `now` are shared: who was sharing keeps their place before whoever begins. */
export const inOrder = (before: readonly string[], now: readonly string[]): readonly string[] => [
  ...before.filter((id) => now.includes(id)),
  ...now.filter((id) => !before.includes(id)),
]

export function choose(identity: string): void {
  kept = { ...kept, chosen: identity }
  for (const tell of told) tell()
}
const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}

export interface Screens<F> {
  screen: F | undefined
  others: readonly F[]
}

export function useScreens<F extends Feed>(feeds: readonly F[]): Screens<F> {
  const chosen = useSyncExternalStore(listen, () => kept.chosen)
  const screens = feeds.filter((f) => f.source === 'screen')
  const ids = screens.map((s) => s.identity)
  const order = inOrder(kept.order, ids)
  // Stamped in the render that sees the change, as the tiles' order is (VideoStage.tsx): the same for whoever reads it next.
  if (order.join(' ') !== kept.order.join(' '))
    kept = { order, chosen: chosen !== null && ids.includes(chosen) ? chosen : null }
  const shownId = chosen !== null && ids.includes(chosen) ? chosen : order.at(-1)
  const screen = screens.find((s) => s.identity === shownId)
  return { screen, others: screens.filter((s) => s !== screen) }
}
