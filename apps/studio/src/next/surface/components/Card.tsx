// The one top-level card: a sentence and its scope line, up to two tiles, up to two pills, and the result of the last
// press. Built on the kit's Card. The weight and the lead change size and dress, never meaning. A card that has a
// larger view is pressed anywhere to open it: its opener is a real button stretched under the card's own controls.
import { Card as UiCard } from '@sophia/ui'
import { useId } from 'react'
import type { ReactNode } from 'react'
import { useRuntime } from '../runtime-context.ts'
import { Result } from './CardFrame.tsx'
import { NEW_WORDS, OPEN_WORDS } from './card-view.ts'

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
  const { state, fresh, art } = useRuntime()
  const bodyId = useId()
  return (
    <UiCard
      as="article"
      className="vs-card"
      data-card={weight}
      data-lead={lead}
      data-opens={onOpen ? true : undefined}
      data-fresh={fresh || undefined}
      aria-labelledby={bodyId}
    >
      {onOpen && (
        <button type="button" className="vs-open" data-opener={candidateId} aria-describedby={bodyId} onClick={onOpen}>
          <span className="vs-open-words">{OPEN_WORDS}</span>
        </button>
      )}
      {fresh && <span className="vs-new">{NEW_WORDS}</span>}
      {art !== null && art !== undefined && (
        <div className="vs-art" aria-hidden>
          {art}
        </div>
      )}
      <div id={bodyId} className="vs-body">
        {body}
      </div>
      <div className="vs-evidence">{evidence}</div>
      <div className="vs-actions">{actions}</div>
      <Result state={state} />
    </UiCard>
  )
}
