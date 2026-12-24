// Who can see the card, its state in words and when it is due, and how real it is when it is not the current record.
// Mandatory in every Card and FocusView.
import { useRuntime } from '../runtime-context.ts'
import { EvidenceLabel } from './CardFrame.tsx'
import { dueWords, scopeWords, stateWords } from './scope-view.ts'
import type { Scope, StateFacts } from './scope-view.ts'

export interface ScopeLineProps {
  scope: Scope
  state: StateFacts | null
  due: string | null
}

export function ScopeLine({ scope, state, due }: ScopeLineProps) {
  const stated = stateWords(state)
  const when = dueWords(due)
  const { source } = useRuntime()
  return (
    <p className="vs-scope" data-scope={scope.kind}>
      <EvidenceLabel source={source} />
      <span>{scopeWords(scope)}</span>
      {state && stated !== null && (
        <span className="vs-state" data-state={state.tone}>
          {stated}
        </span>
      )}
      {when !== null && <span>{when}</span>}
    </p>
  )
}
