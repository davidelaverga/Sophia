import type { ManagedExplorePrecisionAddress, ManagedExplorePrecisionSelection } from '@sophia/contracts'
import { DRAFT_MOST, keepTabDrafts, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'

export interface PrecisionFieldValues {
  text: string
  spacing: string
}

function fieldsAt(at: HeldAt, base: ManagedExplorePrecisionAddress): HeldAt {
  return {
    ...at,
    path: [...(at.path ?? []), 'unsent-fields', base.packageSha256, base.mappingRevision, base.mappingSha256 ?? ''],
  }
}

function readFields(at: HeldAt): PrecisionFieldValues | null {
  const value = readTabDrafts(at)
  if (typeof value !== 'object' || value === null) return null
  const label: unknown = Reflect.get(value, 'text')
  const spacing: unknown = Reflect.get(value, 'spacing')
  return typeof label === 'string' && typeof spacing === 'string' ? { text: label, spacing } : null
}

const initialFields = ({ before }: ManagedExplorePrecisionSelection) => ({
  text: before.text,
  spacing: String(before.spacingPx),
})

export function restorePrecisionFields(at: HeldAt, selection: ManagedExplorePrecisionSelection): PrecisionFieldValues {
  return readFields(fieldsAt(at, selection.base)) ?? initialFields(selection)
}

export function keepPrecisionFields(
  at: HeldAt,
  selection: ManagedExplorePrecisionSelection,
  values: PrecisionFieldValues,
) {
  const initial = initialFields(selection)
  const dirty = values.text !== initial.text || values.spacing !== initial.spacing
  const bounded = values.text.length + values.spacing.length <= DRAFT_MOST
  keepTabDrafts(fieldsAt(at, selection.base), dirty && bounded ? values : null)
}

export function discardPrecisionFields(
  at: HeldAt,
  base: ManagedExplorePrecisionAddress,
  saved?: ManagedExplorePrecisionSelection['before'],
) {
  const scope = fieldsAt(at, base)
  if (saved) {
    const current = readFields(scope)
    if (!current || current.text !== saved.text || Number(current.spacing) !== saved.spacingPx) return
  }
  keepTabDrafts(scope, null)
}
