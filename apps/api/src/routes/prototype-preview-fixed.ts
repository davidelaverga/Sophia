import type { IncomingMessage } from 'node:http'
import {
  FIXED_PREVIEW_DOCUMENT,
  FIXED_PREVIEW_ENTRY,
  FIXED_PREVIEW_SHELL,
  PREVIEW_CAPABILITY,
  PREVIEW_CAPABILITY_HEADER,
} from '../prototype-preview-transport.ts'
import {
  checkedPreviewContent,
  isPreviewFrameRequest,
  PREVIEW_ENTRY_DIGEST,
  previewHostBoundary,
  previewRequestHeaders,
  renderPreviewAttachment,
  renderPreviewDocument,
  renderPreviewShell,
  type PreviewHost,
} from './prototype-preview-content.ts'

const DOCUMENT_FORM = /^application\/x-www-form-urlencoded(?:;\s*charset=utf-8)?$/i
const DOCUMENT_FORM_PREFIX = 'permit='
const DOCUMENT_FORM_BYTES = DOCUMENT_FORM_PREFIX.length + 64

function hasDocumentFormHeaders(request: IncomingMessage): boolean {
  const lengthHeader = request.headers['content-length']
  return (
    request.headersDistinct['content-type']?.length === 1 &&
    DOCUMENT_FORM.test(request.headers['content-type'] ?? '') &&
    (lengthHeader === undefined || lengthHeader === String(DOCUMENT_FORM_BYTES))
  )
}

async function documentPermit(request: IncomingMessage): Promise<string | null> {
  if (!hasDocumentFormHeaders(request)) return null
  const payload = Buffer.alloc(DOCUMENT_FORM_BYTES)
  let length = 0
  const chunks: AsyncIterable<unknown> = request.iterator({ destroyOnReturn: false })
  for await (const chunk of chunks) {
    if (!Buffer.isBuffer(chunk) || chunk.length > payload.length - length) return null
    length += chunk.copy(payload, length)
  }
  const body = payload.toString('utf8')
  if (length !== payload.length || !body.startsWith(DOCUMENT_FORM_PREFIX)) return null
  const permit = body.slice(DOCUMENT_FORM_PREFIX.length)
  return PREVIEW_CAPABILITY.test(permit) ? permit : null
}

function hasBody(request: IncomingMessage): boolean {
  const { 'content-length': length, 'transfer-encoding': encoding } = request.headers
  return encoding !== undefined || (length !== undefined && length !== '0')
}

interface FixedPreview {
  config: PreviewHost
  host: string
  studioOrigin: string
  documentUrl: string
  headers: Record<string, string>
  cors: Record<string, string>
  now: () => number
  unavailable: (headers?: Record<string, string>) => Response
}

function fromStudio(request: IncomingMessage, preview: FixedPreview): boolean {
  return request.headersDistinct.origin?.length === 1 && request.headers.origin === preview.studioOrigin
}

function headerPermit(request: IncomingMessage): string | null {
  const permit = request.headers[PREVIEW_CAPABILITY_HEADER]
  return request.headersDistinct[PREVIEW_CAPABILITY_HEADER]?.length === 1 &&
    typeof permit === 'string' &&
    PREVIEW_CAPABILITY.test(permit)
    ? permit
    : null
}

function allowPreflight(request: IncomingMessage, preview: FixedPreview): Response {
  const {
    'access-control-request-method': method,
    'access-control-request-headers': requested,
    [PREVIEW_CAPABILITY_HEADER]: permit,
  } = request.headers
  if (
    permit !== undefined ||
    (method !== 'HEAD' && method !== 'GET') ||
    typeof requested !== 'string' ||
    requested.trim().toLowerCase() !== PREVIEW_CAPABILITY_HEADER
  ) {
    return preview.unavailable()
  }
  return new Response(null, {
    status: 204,
    headers: {
      ...preview.headers,
      ...preview.cors,
      vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
      'access-control-allow-methods': 'HEAD, GET',
      'access-control-allow-headers': PREVIEW_CAPABILITY_HEADER,
    },
  })
}

async function entryRequest(request: IncomingMessage, preview: FixedPreview): Promise<Response> {
  const { headers, cors, config, now, unavailable } = preview
  const { method } = request
  if (!fromStudio(request, preview) || hasBody(request)) return unavailable()
  if (method === 'OPTIONS') return allowPreflight(request, preview)
  if (method !== 'HEAD' && method !== 'GET') return unavailable()
  const permit = headerPermit(request)
  if (!permit) return unavailable(cors)
  try {
    const content = await checkedPreviewContent(config, permit, now)
    if (!content) return unavailable(cors)
    if (method === 'GET') return renderPreviewAttachment({ ...headers, ...cors }, content.bytes)
    return new Response(null, {
      headers: {
        ...headers,
        ...cors,
        'access-control-expose-headers': PREVIEW_ENTRY_DIGEST,
        [PREVIEW_ENTRY_DIGEST]: content.digest,
      },
    })
  } catch {
    return unavailable(cors)
  }
}

async function documentRequest(request: IncomingMessage, preview: FixedPreview): Promise<Response> {
  const { config, headers, now, unavailable } = preview
  if (
    request.method !== 'POST' ||
    !fromStudio(request, preview) ||
    request.headers[PREVIEW_CAPABILITY_HEADER] !== undefined ||
    !isPreviewFrameRequest(previewRequestHeaders(request.headers), false)
  ) {
    return unavailable()
  }
  try {
    const permit = await documentPermit(request)
    if (!permit) return unavailable()
    const content = await checkedPreviewContent(config, permit, now)
    if (!content) return unavailable()
    return (await renderPreviewDocument(config, headers, permit, content.bytes)) ?? unavailable()
  } catch {
    return unavailable()
  }
}

function validPreviewPeer(request: IncomingMessage, host: string): boolean {
  // Use the actual HTTP Host and ignore all forwarded authority.
  return (
    request.headersDistinct.host?.length === 1 &&
    request.headers.host === host &&
    request.headers.cookie === undefined &&
    request.headers.authorization === undefined
  )
}

function fixedRequest(request: IncomingMessage, preview: FixedPreview): Response | Promise<Response> {
  const { headers, host, studioOrigin, documentUrl, unavailable } = preview
  const { headers: incoming, method, url } = request
  if (!validPreviewPeer(request, host)) return unavailable()
  if (url === FIXED_PREVIEW_ENTRY) return entryRequest(request, preview)
  if (url === FIXED_PREVIEW_DOCUMENT) return documentRequest(request, preview)

  if (method !== 'GET' || incoming[PREVIEW_CAPABILITY_HEADER] !== undefined || hasBody(request)) return unavailable()
  if (url === '/health') return Response.json({ ok: true }, { headers })
  if (url === FIXED_PREVIEW_SHELL && isPreviewFrameRequest(previewRequestHeaders(incoming), false))
    return renderPreviewShell(headers, documentUrl, studioOrigin, true)
  return unavailable()
}

/** Fixed mode handles raw HTTP targets on the dedicated preview listener only. */
export function createFixedPrototypePreviewHandler(
  config: PreviewHost,
): (request: IncomingMessage) => Promise<Response> {
  const { preview, studio, headers, now } = previewHostBoundary(config)
  if (preview.protocol !== 'https:' || preview.hostname === studio.hostname)
    throw new TypeError('Fixed preview requires a distinct HTTPS content host')
  const boundary: FixedPreview = {
    config,
    host: preview.host,
    studioOrigin: studio.origin,
    documentUrl: preview.origin + FIXED_PREVIEW_DOCUMENT,
    headers,
    cors: { vary: 'Origin', 'access-control-allow-origin': studio.origin },
    now,
    unavailable: (extra = {}) =>
      new Response('Preview unavailable', { status: 404, headers: { ...headers, ...extra } }),
  }
  return async (request) => fixedRequest(request, boundary)
}
