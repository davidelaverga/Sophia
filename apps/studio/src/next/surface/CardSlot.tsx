// One card on the surface: its spec rendered by json-render, its press state, its focus view. Everything a press does
// goes through use-card-actions: the target is the card's own candidate, never a field of the spec. While the focus
// view is open the card keeps its place in the field, unseen and inert, so nothing around it moves.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PlainCard } from './PlainList.tsx'
import { NO_FOCUS, sourceOf } from './host-view.ts'
import { byAction } from './perform.ts'
import { SpecView } from './registry.tsx'
import { RuntimeContext, ToolsContext } from './runtime-context.ts'
import { useCardActions } from './use-card-actions.ts'
import type { ReactNode, RefObject } from 'react'
import type { ActionHandlers } from './perform.ts'
import type { CardEntry, SurfaceCandidate } from './host-view.ts'
import type { ActionName } from './actions.ts'

interface Props<C extends SurfaceCandidate> {
  entry: CardEntry
  candidate: C
  candidates: readonly C[]
  handlers: ActionHandlers<C>
  /** A test seam: called while the card renders, so a test can make one card throw. */
  beforeCard?: ((candidateId: string) => void) | undefined
  /** The caller's own controls for this card, drawn on it (never by a spec). */
  tools?: ReactNode
}

/**
 * A card can leave while its focus view is open (someone else answered it). The focus would fall to the page's body, so
 * it goes to the surface the card stood on instead.
 */
function useLeftOpen(open: boolean, root: RefObject<HTMLDivElement | null>) {
  const surface = useRef<HTMLElement | null>(null)
  const isOpen = useRef(open)
  useEffect(() => {
    isOpen.current = open
    if (open) surface.current = root.current?.closest<HTMLElement>('[data-surface]') ?? null
  }, [open, root])
  useEffect(
    () => () => {
      if (isOpen.current && surface.current?.isConnected) surface.current.focus()
    },
    [],
  )
}

/** Whether a focus view is open, and the focus going back to the card's opener when it closes. */
function useFocusState(hasFocus: boolean) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const restore = useRef(false)
  const [origin, setOrigin] = useState<DOMRect | null>(null)
  useEffect(() => {
    if (!open && restore.current) {
      restore.current = false
      root.current?.querySelector<HTMLElement>('[data-opener]')?.focus()
    }
  }, [open])
  if (open && !hasFocus) setOpen(false)
  useLeftOpen(open && hasFocus, root)
  const local = useCallback(
    (action: ActionName): string | null => {
      if (action === 'closeFocus') {
        restore.current = true
        setOpen(false)
        return null
      }
      if (!hasFocus) return NO_FOCUS
      setOrigin(root.current?.querySelector('.vs-card')?.getBoundingClientRect() ?? null)
      setOpen(true)
      return null
    },
    [hasFocus],
  )
  return { open: open && hasFocus, root, local, origin }
}

export function CardSlot<C extends SurfaceCandidate>(props: Props<C>) {
  const { entry, candidate, candidates, handlers, beforeCard, tools } = props
  beforeCard?.(entry.candidateId)
  const [failed, setFailed] = useState(false)
  const { open, root, local, origin } = useFocusState(entry.focus !== null)
  const { state, begin, run } = useCardActions(entry.candidateId, candidates, handlers, local)
  const source = sourceOf(entry.card)
  const runtime = useMemo(
    () => ({ state, source, begin, fail: () => setFailed(true), close: () => void run('closeFocus'), origin }),
    [state, source, begin, run, origin],
  )
  const forSpec = useMemo(() => byAction((action) => () => run(action)), [run])
  if (failed) return <PlainCard candidate={candidate} candidates={candidates} handlers={handlers} />
  return (
    <div ref={root} className="vs-slot" data-slot={entry.candidateId} data-open={open || undefined}>
      <RuntimeContext value={runtime}>
        <div className="vs-stays" inert={open}>
          <ToolsContext value={tools ?? null}>
            <SpecView spec={entry.card} handlers={forSpec} />
          </ToolsContext>
        </div>
        {open && entry.focus && <SpecView spec={entry.focus} handlers={forSpec} />}
      </RuntimeContext>
    </div>
  )
}
