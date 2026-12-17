// One card on the surface: its spec rendered by json-render, its press state, its focus view. Everything a press does
// goes through use-card-actions: the target is the card's own candidate, never a field of the spec.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PlainCard } from './PlainList.tsx'
import { NO_FOCUS, sourceOf } from './host-view.ts'
import { byAction } from './perform.ts'
import { SpecView } from './registry.tsx'
import { RuntimeContext } from './runtime-context.ts'
import { useCardActions } from './use-card-actions.ts'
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
}

/** Whether a focus view is open, and the focus going back to the card's opener when it closes. */
function useFocusState(hasFocus: boolean) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const restore = useRef(false)
  useEffect(() => {
    if (!open && restore.current) {
      restore.current = false
      root.current?.querySelector<HTMLElement>('[data-opener]')?.focus()
    }
  }, [open])
  const local = useCallback(
    (action: ActionName): string | null => {
      if (action === 'closeFocus') {
        restore.current = true
        setOpen(false)
        return null
      }
      if (!hasFocus) return NO_FOCUS
      setOpen(true)
      return null
    },
    [hasFocus],
  )
  return { open: open && hasFocus, root, local }
}

export function CardSlot<C extends SurfaceCandidate>({ entry, candidate, candidates, handlers, beforeCard }: Props<C>) {
  beforeCard?.(entry.candidateId)
  const [failed, setFailed] = useState(false)
  const { open, root, local } = useFocusState(entry.focus !== null)
  const { state, begin, run } = useCardActions(entry.candidateId, candidates, handlers, local)
  const source = sourceOf(entry.card)
  const runtime = useMemo(
    () => ({ state, source, begin, fail: () => setFailed(true), close: () => void run('closeFocus') }),
    [state, source, begin, run],
  )
  const forSpec = useMemo(() => byAction((action) => () => run(action)), [run])
  if (failed) return <PlainCard candidate={candidate} candidates={candidates} handlers={handlers} />
  const spec = open && entry.focus ? entry.focus : entry.card
  return (
    <div ref={root} className="vs-slot" data-slot={entry.candidateId}>
      <RuntimeContext value={runtime}>
        <SpecView key={open ? 'focus' : 'card'} spec={spec} handlers={forSpec} />
      </RuntimeContext>
    </div>
  )
}
