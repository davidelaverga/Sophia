import type { ManagedExploreFixedFeedbackPreviewPermit } from '@sophia/contracts'

const permitPath = /^\/v1\/previews\/[A-Za-z0-9_-]+\/index\.html$/u
const loopback = new Set(['127.0.0.1', 'localhost', '[::1]'])

export const FIXED_PREVIEW_MODE = 'fixed-v1'
export const PREVIEW_RELAY_PATH = '/preview-form-relay.html'
export const PREVIEW_RELAY_POLICY =
  "frame-ancestors 'self'; script-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'"
export const PREVIEW_ENTRY_PATH = '/preview/entry'
const PREVIEW_SHELL_PATH = '/preview/shell'
export const PREVIEW_DOCUMENT_PATH = '/preview/document'

export interface PreviewPermit {
  viewId?: string | undefined
  url: string
  expiresAt: string
  entrySha256: string
  manifestSha256: string
}

export type FixedPreviewPermit = Omit<ManagedExploreFixedFeedbackPreviewPermit, 'versionId'>

interface Boundary {
  contentOrigin: string
  studioOrigin: string
  apiOrigin: string
}

/** The URL constructor is available on Studio’s Safari 16.4 baseline. */
export function parsePreviewUrl(address: string, base?: string): URL | null {
  try {
    return new URL(address, base)
  } catch {
    return null
  }
}

function separatedOrigin({ contentOrigin, studioOrigin, apiOrigin }: Boundary): URL | null {
  const content = parsePreviewUrl(contentOrigin)
  const studio = parsePreviewUrl(studioOrigin)
  const api = parsePreviewUrl(apiOrigin)
  if (!content || !studio || !api || content.href !== `${content.origin}/`) return null
  if (content.hostname === studio.hostname || content.hostname === api.hostname) return null
  const local = loopback.has(content.hostname) && loopback.has(studio.hostname)
  return content.protocol === 'https:' || (local && content.protocol === 'http:') ? content : null
}

/** A canonical bare origin is also safe to put into the relay's exact form-action source. */
export function fixedPreviewOrigin(value: string): string | null {
  const parsed = parsePreviewUrl(value)
  return parsed?.protocol === 'https:' && value === parsed.origin && /^[a-z0-9.-]+$/u.test(parsed.hostname)
    ? value
    : null
}

export function fixedPreviewAddresses(permit: FixedPreviewPermit, boundary: Boundary) {
  const configured = separatedOrigin(boundary)
  if (
    !configured ||
    !fixedPreviewOrigin(boundary.contentOrigin) ||
    !Number.isFinite(Date.parse(permit.expiresAt)) ||
    !/^[a-f0-9]{64}$/u.test(permit.capability) ||
    !/^[a-f0-9]{64}$/u.test(permit.viewId)
  )
    return null
  const entry = new URL(PREVIEW_ENTRY_PATH, configured)
  if (permit.url !== entry.href) return null
  return { entry, shell: new URL(PREVIEW_SHELL_PATH, configured), document: new URL(PREVIEW_DOCUMENT_PATH, configured) }
}

/** The host never embeds a provider URL or a permit for a different version. */
export function previewAddress(
  permit: PreviewPermit,
  version: Pick<PreviewPermit, 'entrySha256' | 'manifestSha256'>,
  boundary: Boundary,
): URL | null {
  if (!Number.isFinite(Date.parse(permit.expiresAt))) return null
  if (permit.entrySha256 !== version.entrySha256 || permit.manifestSha256 !== version.manifestSha256) return null
  const configured = separatedOrigin(boundary)
  const url = parsePreviewUrl(permit.url)
  if (!configured || !url || !permitPath.test(url.pathname)) return null
  return permit.url === `${configured.origin}${url.pathname}` ? url : null
}
