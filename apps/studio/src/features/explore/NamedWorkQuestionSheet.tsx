import type { KeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { ConversationSummary } from '@sophia/contracts'
import { Sheet } from '../../app/Sheet.tsx'
import { isTopDialog } from '../../app/useDialog.ts'

function closeQuestionOnEscape(event: KeyboardEvent<HTMLDivElement>, close: () => void) {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    !(event.target instanceof Node) ||
    !event.currentTarget.contains(event.target) ||
    !isTopDialog(event.currentTarget)
  )
    return
  // React bubbles keys from the portal into the reader. Give this Escape to the active sheet only.
  event.preventDefault()
  event.stopPropagation()
  close()
}

export function NamedWorkQuestionSheet({
  id,
  title,
  close,
  returnTo,
  className,
  children,
}: {
  id: string
  title: string
  close: () => void
  returnTo: () => HTMLButtonElement | null
  className?: string
  children: ReactNode
}) {
  return createPortal(
    <Sheet
      title={title}
      id={id}
      onClose={close}
      returnTo={returnTo}
      {...(className ? { className } : {})}
      onKeyDown={(event) => closeQuestionOnEscape(event, close)}
    >
      {children}
    </Sheet>,
    document.body,
  )
}

export function WorkQuestionDestination({
  destination,
  choose,
  locked,
  fixedDraft = false,
  rows,
}: {
  destination: string
  choose: (value: string) => void
  locked: boolean
  fixedDraft?: boolean
  rows: readonly ConversationSummary[]
}) {
  const selected = rows.find((row) => row.id === destination)
  if (locked) return <p>{selected?.title ?? 'Previously selected Work conversation'}</p>
  return (
    <label className="work-passage-field">
      Existing Work conversation
      <select value={destination} disabled={fixedDraft} onChange={(event) => choose(event.target.value)}>
        <option value="">Choose a conversation</option>
        {destination && !selected && <option value={destination}>Previously selected Work conversation</option>}
        {rows.map((row) => (
          <option key={row.id} value={row.id}>
            {row.title}
          </option>
        ))}
      </select>
    </label>
  )
}
