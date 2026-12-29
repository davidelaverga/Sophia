// What was asked got no answer, so it isn't known whether it was done (docs/plans/one-sophia.md). In the pilot that is one sentence wherever it happens,
// and what can be done about it is in the sentence. It is safe for every one of these: each is sent again with the key it had (api/useAdmission.ts).
import type { ReactNode } from 'react'
import { Tag } from '@sophia/ui'
import { NEXT } from './next.ts'
import { inPilot } from './yours.ts'

type What = 'saved' | 'sent'
const COULDNT = (what: What) => `We couldn’t confirm it was ${what}.`

/** The same, where the press is another. */
export const unsureWords = (what: What, today: string): string =>
  inPilot(`${COULDNT(what)} Try again: it’s safe.`, today)

interface Props {
  what?: What
  onRetry: () => void
  disabled?: boolean
  /** What today's app says there. */
  today: ReactNode
}
export function Unsure({ what = 'saved', onRetry, disabled = false, today }: Props) {
  if (!NEXT) return today
  return (
    <span className="unsure" role="status">
      {COULDNT(what)}{' '}
      <button type="button" className="text-button" disabled={disabled} onClick={onRetry}>
        Try again
      </button>
      : it’s safe.
    </span>
  )
}

/** It was refused, and why: in the same letters and the same colour as what isn't known. */
export const Refused = ({ children }: { children: ReactNode }) =>
  NEXT ? (
    <span className="unsure" role="status">
      {children}
    </span>
  ) : (
    <Tag tone="rose">{children}</Tag>
  )
