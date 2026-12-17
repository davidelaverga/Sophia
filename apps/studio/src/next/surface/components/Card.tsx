// The one top-level card: a sentence and its scope line, up to two tiles, up to two pills, the evidence label and the
// result of the last press. Built on the kit's Card. The weight and the lead change size, never meaning.
import { Button, Card as UiCard } from '@sophia/ui'
import { useId } from 'react'
import type { ReactNode } from 'react'
import { useRuntime } from '../runtime-context.ts'
import { EvidenceLabel, Result } from './CardFrame.tsx'
import { OPEN_WORDS } from './card-view.ts'

export interface CardProps {
  candidateId: string
  weight: 'pill' | 'sentence' | 'media' | 'action'
  lead: boolean
  body?: ReactNode
  evidence?: ReactNode
  actions?: ReactNode
  /** The `open` event, when the spec bound an action to it; without one there is nothing to open. */
  onOpen?: (() => void) | undefined
}

export function Card({ candidateId, weight, lead, body, evidence, actions, onOpen }: CardProps) {
  const { state, source } = useRuntime()
  const bodyId = useId()
  return (
    <UiCard as="article" className="vs-card" data-card={weight} data-lead={lead} aria-labelledby={bodyId}>
      <div id={bodyId} className="vs-body">
        {body}
      </div>
      <div className="vs-evidence">{evidence}</div>
      <div className="vs-actions">{actions}</div>
      <Result state={state} />
      <div className="vs-foot">
        <EvidenceLabel source={source} />
        {onOpen && (
          <Button kind="text" className="vs-open" data-opener={candidateId} aria-describedby={bodyId} onClick={onOpen}>
            {OPEN_WORDS}
          </Button>
        )}
      </div>
    </UiCard>
  )
}
