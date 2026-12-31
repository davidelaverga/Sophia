// The surface host (contract 04 section 6): specs built by code become cards, and a press runs a named action whose
// result shows on the card. A spec is validated before anything renders; on any problem the host shows the plain
// ordered list of the candidates and says so, never a broken or partial surface. Each card has its own error boundary.
import { useEffect, useMemo } from 'react'
import type { ReactNode } from 'react'
import { CardBoundary } from './CardBoundary.tsx'
import { CardSlot } from './CardSlot.tsx'
import { PlainCard, PlainList } from './PlainList.tsx'
import { decideSurface } from './decide-surface.ts'
import { jsonRenderAccepts } from './registry.tsx'
import type { ActionHandlers } from './perform.ts'
import type { SurfaceCandidate } from './host-view.ts'
import type { HostProblem } from './decide-surface.ts'
import './ui-bridge.css'
import './surface.css'

export interface SurfaceHostProps<C extends SurfaceCandidate> {
  /** One spec per card; a FocusView spec rides on the card with the same candidate id. Anything at all is accepted. */
  specs: readonly unknown[]
  /** What the host knows. A card's action target is found here by the card's candidate id, never in a spec. */
  candidates: readonly C[]
  /** What each action does, supplied by the caller. The host does openFocus, closeFocus and openApproval itself. */
  handlers: ActionHandlers<C>
  /** Called once when the surface is replaced by the plain list, with why (the validator's codes, never a spec's words). */
  onProblem?: ((problems: readonly HostProblem[]) => void) | undefined
  /** The candidates that arrived since the last read: their cards say so, until the next read. */
  fresh?: ReadonlySet<string> | undefined
  /** What is left of a candidate's time, 1 to 0; null for one with no deadline. */
  left?: ((candidate: C) => number | null) | undefined
  /** What the host draws on a candidate's card, from its record; null for none. */
  art?: ((candidate: C) => ReactNode) | undefined
  /** The host's own content for a candidate's larger view, drawn from its record; null for none. */
  more?: ((candidate: C) => ReactNode) | undefined
  /** A test seam: called while each card renders, so a test can make one card throw. */
  beforeCard?: ((candidateId: string) => void) | undefined
}

export function SurfaceHost<C extends SurfaceCandidate>({
  specs,
  candidates,
  handlers,
  onProblem,
  fresh,
  left,
  art,
  more,
  beforeCard,
}: SurfaceHostProps<C>) {
  const decision = useMemo(() => decideSurface(specs, candidates, jsonRenderAccepts), [specs, candidates])
  useEffect(() => {
    if (decision.kind === 'list') onProblem?.(decision.problems)
  }, [decision, onProblem])
  if (decision.kind === 'list') return <PlainList candidates={candidates} handlers={handlers} />
  return (
    <section className="vs-cards" data-surface="cards" aria-label="Cards" tabIndex={-1}>
      {decision.cards.map((entry) => {
        const candidate = candidates.find((c) => c.id === entry.candidateId)
        if (!candidate) return null
        return (
          <CardBoundary
            key={entry.candidateId}
            fallback={<PlainCard candidate={candidate} candidates={candidates} handlers={handlers} />}
          >
            <CardSlot
              entry={entry}
              candidate={candidate}
              candidates={candidates}
              handlers={handlers}
              fresh={fresh?.has(entry.candidateId) === true}
              left={left?.(candidate) ?? null}
              art={art?.(candidate) ?? null}
              more={more?.(candidate) ?? null}
              beforeCard={beforeCard}
            />
          </CardBoundary>
        )
      })}
    </section>
  )
}
