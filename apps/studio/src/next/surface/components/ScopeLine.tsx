// Who can see the card, its state in words and when it is due. Mandatory in every Card and FocusView.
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
  return (
    <p className="vs-scope" data-scope={scope.kind}>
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
