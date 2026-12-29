// What Sophia speaks of, on the board of the Studio's room (../hers.ts): what of the project it knows, where each line of it is seen, and the one she is at.
import { useEffect } from 'react'
import { havePlaces, usePieceOfHers, type Place } from '../hers.ts'
import { useFront } from '../use-hers.ts'
import { roomNow } from '../world/world.ts'
import { endsOf } from './pressing.ts'
import type { Stage } from './use-ink.ts'
import type { Knows, Project } from './use-knows.ts'

/** A line written on the board, as far as it goes over the page. */
function onTheBoard(key: string): DOMRect | null {
  const [from, to] = (endsOf(key) ?? []).map((at) => roomNow()?.scene.where(at))
  if (!from || !to) return null
  const tall = from.metre * LINE
  return new DOMRect(from.x, from.y - tall / 2, to.x - from.x, tall)
}
/** How tall one is there, in metres. */
const LINE = 0.09
/** The page's own of it, where there is no board to write on. */
function onThePage(stage: Stage, key: string): DOMRect | null {
  const el = stage.current?.querySelector(`.board-said li[data-key="${CSS.escape(key)}"]`)
  const rect = el?.checkVisibility({ visibilityProperty: true }) ? el.getBoundingClientRect() : null
  return rect && rect.width > LEAST ? rect : null
}
const LEAST = 40

/** The key of the line she is at; null for none of them. */
export function useHersHere(
  { projectId, identity, snapshot }: Project,
  { islands, board }: Knows,
  stage: Stage,
): string | null {
  useFront({
    projectId,
    identity,
    title: snapshot.title,
    view: 'studio',
    islands,
    fresh: null,
    whole: board !== undefined,
  })
  useEffect(
    () =>
      havePlaces((key): Place | null => {
        const rect = onTheBoard(key) ?? onThePage(stage, key)
        return rect && { rect, itself: true, bare: true }
      }),
    [stage],
  )
  return usePieceOfHers()
}
