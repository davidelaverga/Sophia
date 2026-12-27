// A panel's rows (docs/plans/panels-grow.md): one that goes on to another page, and a choice that is on or off. Both are pressed whole.
import type { ComponentProps, ReactNode } from 'react'
import { Icon } from '@sophia/ui'

export function PanelRow({ children, ...press }: ComponentProps<'button'> & { children: ReactNode }) {
  return (
    <button type="button" className="panel-row" {...press}>
      <span>{children}</span>
      <Icon name="forward" />
    </button>
  )
}

export function PanelSwitch(props: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="panel-row">
      <span>{props.label}</span>
      <input type="checkbox" role="switch" checked={props.on} onChange={(e) => props.onChange(e.target.checked)} />
    </label>
  )
}
