// The plain ordered list (contract 04 section 6): every candidate as a sentence, its scope words and its own actions as
// plain buttons that run the same actions as the pills. Built only from the candidates, never from a spec, so it holds
// whatever went wrong with the surface.
import { Button } from '@sophia/ui'
import { EvidenceLabel, Result } from './components/CardFrame.tsx'
import { pillWords } from './components/pill-view.ts'
import { CARD_FALLBACK_NOTE, FALLBACK_LABEL, FALLBACK_NOTE, NO_FOCUS, plainRow } from './host-view.ts'
import { pillIsBusy, pillIsDisabled } from './press-state.ts'
import { useCardActions } from './use-card-actions.ts'
import type { ActionHandlers } from './perform.ts'
import type { SurfaceCandidate } from './host-view.ts'
import type { ActionName } from './actions.ts'

interface RowProps<C extends SurfaceCandidate> {
  candidate: C
  candidates: readonly C[]
  handlers: ActionHandlers<C>
}

// A list has no larger view: opening one is refused in words, closing one has nothing to close.
const listLocal = (action: ActionName): string | null => (action === 'closeFocus' ? null : NO_FOCUS)

export function PlainRow<C extends SurfaceCandidate>({ candidate, candidates, handlers }: RowProps<C>) {
  const row = plainRow(candidate)
  const { state, begin, run } = useCardActions(candidate.id, candidates, handlers, listLocal)
  return (
    <li className="vs-row" data-row={candidate.id}>
      <p className="vs-sentence">
        <span>
          {row.parts.map((part, i) =>
            part.strong ? <strong key={i}>{part.text}</strong> : <span key={i}>{part.text}</span>,
          )}
        </span>
      </p>
      {row.quote !== null && <p className="vs-row-quote">{row.quote}</p>}
      <p className="vs-scope">
        <span>{row.scope}</span>
        {row.state !== null && <span className="vs-state">{row.state}</span>}
        <EvidenceLabel source={candidate.source ?? 'simulated'} />
      </p>
      {row.actions.length > 0 && (
        <div className="vs-actions">
          {row.actions.map((action, i) => {
            const key = `${action.name}:${i}`
            const busy = pillIsBusy(state, key)
            const waiting = pillIsDisabled(state)
            return (
              <Button
                key={key}
                kind={action.primary ? 'primary' : 'pill'}
                className="vs-pill"
                aria-disabled={waiting || undefined}
                aria-busy={busy || undefined}
                onClick={() => {
                  if (waiting) return
                  begin(key)
                  void run(action.name)
                }}
              >
                {pillWords(action.label, busy)}
              </Button>
            )
          })}
        </div>
      )}
      <Result state={state} />
    </li>
  )
}

/** Every candidate as a plain ordered list, with the quiet line that the surface could not be shown. */
export function PlainList<C extends SurfaceCandidate>({ candidates, handlers }: Omit<RowProps<C>, 'candidate'>) {
  return (
    <div className="vs-fallback" data-fallback="list">
      <p className="vs-fallback-note" role="note">
        {FALLBACK_NOTE}
      </p>
      <ol className="vs-plain" aria-label={FALLBACK_LABEL}>
        {candidates.map((candidate) => (
          <PlainRow key={candidate.id} candidate={candidate} candidates={candidates} handlers={handlers} />
        ))}
      </ol>
    </div>
  )
}

/** The plain row of one candidate whose card could not be drawn; the other cards stand. */
export function PlainCard<C extends SurfaceCandidate>(props: RowProps<C>) {
  return (
    <div className="vs-fallback" data-fallback="card">
      <p className="vs-fallback-note" role="note">
        {CARD_FALLBACK_NOTE}
      </p>
      <ol className="vs-plain">
        <PlainRow {...props} />
      </ol>
    </div>
  )
}
