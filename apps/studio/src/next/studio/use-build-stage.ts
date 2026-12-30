// Where the Studio loop is drawn (VP-08). Today's room owns the lens: the loop is the room's `build` lens, so the pilot
// watches the room for it and draws on the stage while it is the lens shown. It reads the room's own marks (the lens
// panel names the tab that labels it) and writes nothing to the room.
import { useSyncExternalStore } from 'react'

const BUILD = '.studio[role="main"] #lens-stage[aria-labelledby="lens-build"]'

const stageNow = (): HTMLElement | null =>
  document.querySelector<HTMLElement>(BUILD)?.closest<HTMLElement>('.room-stage') ?? null

function watch(listen: () => void) {
  const seen = new MutationObserver(listen)
  seen.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-labelledby', 'role'],
  })
  return () => seen.disconnect()
}

/** The stage of the room on screen while its lens is Build; null otherwise. */
export const useBuildStage = (): HTMLElement | null => useSyncExternalStore(watch, stageNow, () => null)
