// One of a few, where there is no room to show them all (docs/plans/panels-grow.md): the one there is, pressed, opens the rest under it with
// what it is. Each is pressed to be chosen: what it changes is changed at once.
import { useId, useState, type ReactNode } from 'react'
import { Segmented } from '@sophia/ui'

export interface Option<K extends string> {
  id: K
  label: string
  /** What it is, in a line. */
  says: string
}

interface Props<K extends string> {
  /** What is chosen, and whose. */
  label: string
  options: readonly Option<K>[]
  value: K
  busy: boolean
  onChange: (value: K) => void
  /** What else may be done there. */
  children?: ReactNode
}

export function PanelChoice<K extends string>({ label, options, value, busy, onChange, children }: Props<K>) {
  const [open, setOpen] = useState(false)
  const rest = useId()
  const now = options.find(({ id }) => id === value)
  return (
    <>
      <button
        type="button"
        className="pill sz-sm panel-choice"
        aria-label={`${label}: ${now?.label ?? ''}`}
        aria-expanded={open}
        aria-controls={open ? rest : undefined}
        aria-disabled={busy || undefined}
        onClick={() => setOpen(!open)}
      >
        {now?.label}
      </button>
      {open && (
        <div id={rest} className="panel-choices">
          <Segmented
            role="group"
            label={label}
            items={options.map(({ id, label: words }) => ({ id, label: words }))}
            value={value}
            onChange={(id) => !busy && id !== value && onChange(id)}
          />
          <p>{now?.says}</p>
          {children}
        </div>
      )}
    </>
  )
}
