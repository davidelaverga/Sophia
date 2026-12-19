export type PrototypePreviewTransport = 'legacy' | 'fixed-v1'

export const FIXED_PREVIEW_ENTRY = '/preview/entry'
export const FIXED_PREVIEW_SHELL = '/preview/shell'
export const FIXED_PREVIEW_DOCUMENT = '/preview/document'
export const PREVIEW_CAPABILITY_HEADER = 'x-sophia-preview-permit'
export const PREVIEW_CAPABILITY_PATTERN = '^[a-f0-9]{64}$'
export const PREVIEW_CAPABILITY = new RegExp(PREVIEW_CAPABILITY_PATTERN, 'u')

export function prototypePreviewTransport(value: string | undefined): PrototypePreviewTransport {
  const mode = value?.trim()
  if (!mode || mode === 'off' || mode === 'legacy') return 'legacy'
  if (mode === 'fixed-v1') return mode
  throw new Error('SOPHIA_MANAGED_EXPLORE_PREVIEW_TRANSPORT must be fixed-v1, legacy, off or unset')
}
