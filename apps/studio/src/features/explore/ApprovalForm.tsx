import { useId, useState } from 'react'
import type { ExploreVersion } from '../../api/managed-explore.ts'

export function ApprovalForm({
  version,
  disabled,
  busy,
  onApprove,
}: {
  version: ExploreVersion
  disabled: boolean
  busy: boolean
  onApprove: (criteria: string[]) => void
}) {
  const original = version.acceptanceCriteria.join('\n')
  const [criteria, setCriteria] = useState(original)
  const id = useId()
  const acceptanceCriteria =
    criteria === original
      ? version.acceptanceCriteria
      : criteria
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
  const valid =
    acceptanceCriteria.length > 0 &&
    acceptanceCriteria.length <= 40 &&
    acceptanceCriteria.every((line) => Array.from(line).length <= 1000)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (!disabled && !busy && valid) onApprove(acceptanceCriteria)
      }}
    >
      <label htmlFor={id}>Acceptance criteria for v{version.number}</label>
      <textarea
        id={id}
        rows={Math.max(2, Math.min(4, version.acceptanceCriteria.length))}
        maxLength={40_039}
        value={criteria}
        onChange={(event) => setCriteria(event.target.value)}
      />
      {acceptanceCriteria.length > 0 && !valid && (
        <p role="status">Use up to 40 criteria, each no more than 1,000 characters.</p>
      )}
      <button className="pill primary" type="submit" aria-disabled={busy || undefined} disabled={disabled || !valid}>
        Approve this version
      </button>
    </form>
  )
}
