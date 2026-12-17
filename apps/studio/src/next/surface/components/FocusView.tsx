// The card expanded in place: its body, evidence and actions, with the same result and evidence label. Esc closes it and
// the host returns focus to the card's opener. Focus moves to the title when it opens.
import { Button, Card as UiCard } from '@sophia/ui'
import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { useRuntime } from '../runtime-context.ts'
import { EvidenceLabel, Result } from './CardFrame.tsx'
import { CLOSE_WORDS } from './card-view.ts'

export interface FocusViewProps {
  title: string
  body?: ReactNode
  evidence?: ReactNode
  actions?: ReactNode
  /** Closes it: the spec's `close` action when it bound one, the host's own close when it did not. */
  onClose: () => void
}

/** Esc closes, wherever focus is inside the page while the view is open. */
function useEscape(onClose: () => void) {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) latest.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}

export function FocusView({ title, body, evidence, actions, onClose }: FocusViewProps) {
  const { state, source } = useRuntime()
  const titleId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  useEscape(onClose)
  return (
    <UiCard as="section" className="vs-card vs-focus" data-focus aria-labelledby={titleId}>
      <header className="vs-focus-head">
        <h2 id={titleId} ref={heading} tabIndex={-1} className="vs-focus-title">
          {title}
        </h2>
        <Button className="vs-close" aria-describedby={titleId} onClick={onClose}>
          {CLOSE_WORDS}
        </Button>
      </header>
      <div className="vs-body">{body}</div>
      <div className="vs-evidence">{evidence}</div>
      <div className="vs-actions">{actions}</div>
      <Result state={state} />
      <div className="vs-foot">
        <EvidenceLabel source={source} />
      </div>
    </UiCard>
  )
}
