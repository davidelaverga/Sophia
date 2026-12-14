// Separate content listener. The Studio/API listener does not serve executable prototype paths.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { checkRoleSafety, createPool, markManagedExplorePreviewServed } from '@sophia/persistence'
import { byteStoreFromEnv } from './byte-store.ts'
import { prototypePreviewTransport } from './prototype-preview-transport.ts'
import { managedExplorePreviewReader } from './routes/managed-explore.ts'
import { createFixedPrototypePreviewHandler } from './routes/prototype-preview-fixed.ts'
import {
  createPrototypePreviewContentHandler,
  isPrototypePreviewPath,
  previewRequestHeaders,
  type PreviewHost,
} from './routes/prototype-preview-content.ts'

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is required`)
  return value
}

const previewOrigin = required('SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN')
const studioOrigin = required('SOPHIA_MANAGED_EXPLORE_STUDIO_ORIGIN')
const fixed = prototypePreviewTransport(process.env.SOPHIA_MANAGED_EXPLORE_PREVIEW_TRANSPORT) === 'fixed-v1'
const pool = createPool(required('SOPHIA_API_DATABASE_URL'), {
  max: 4,
  connectionTimeoutMillis: 5_000,
  // Keep the database exception, including any query context, out of the preview process logs.
  ...(fixed ? { onIdleError: () => console.error('Preview database connection lost') } : {}),
})
// Fixed transport serves the retained inline pilot. It never loads an ambient object-store credential.
const config: PreviewHost = {
  previewOrigin,
  studioOrigin,
  readPermit: managedExplorePreviewReader(pool, fixed ? null : byteStoreFromEnv(process.env)),
  recordServed: (permit) => markManagedExplorePreviewServed(pool, permit),
}

function unavailable(): Response {
  return new Response('Preview unavailable', {
    status: 404,
    headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
}

function legacyRequest(settings: PreviewHost) {
  const previewHost = new URL(settings.previewOrigin).host
  const handle = createPrototypePreviewContentHandler(settings)
  return (req: IncomingMessage): Response | Promise<Response> => {
    if (req.method === 'GET' && req.url === '/health')
      return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } })
    // Ignore forwarded host and scheme. The ingress must preserve this configured Host header.
    const method = req.method
    if (
      (method !== 'GET' && method !== 'HEAD') ||
      req.headers.host !== previewHost ||
      req.headers.cookie !== undefined ||
      req.headers.authorization !== undefined ||
      !isPrototypePreviewPath(req.url)
    ) {
      return unavailable()
    }
    return handle(
      new Request(settings.previewOrigin + req.url, { method, headers: previewRequestHeaders(req.headers) }),
    )
  }
}

const handle = fixed ? createFixedPrototypePreviewHandler(config) : legacyRequest(config)
if (fixed) {
  const qualified = await checkRoleSafety(pool).then(
    () => true,
    () => false,
  )
  if (!qualified) {
    await pool.end()
    throw new Error('Fixed preview database login failed startup qualification')
  }
} else {
  await checkRoleSafety(pool)
}

async function writeResponse(res: ServerResponse, response: Response): Promise<void> {
  const payload = Buffer.from(await response.arrayBuffer())
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(payload)
}

const port = Number(process.env.PORT ?? '8788')
if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) throw new Error('PORT is invalid')
const server = createServer(
  fixed ? { headersTimeout: 8_000, requestTimeout: 10_000, connectionsCheckingInterval: 1000 } : {},
  (req, res) => {
    // Do not log a rejected request or any exception containing its permit.
    void Promise.resolve()
      .then(() => handle(req))
      .then((response) => writeResponse(res, response))
      .catch(() => {
        if (res.headersSent) res.destroy()
        else void writeResponse(res, unavailable()).catch(() => res.destroy())
      })
  },
)
server.listen(port, process.env.HOST?.trim() || '127.0.0.1')

let closing = false
function stop(): void {
  if (closing) return
  closing = true
  server.close(() => {
    void pool.end().catch(() => {
      process.exitCode = 1
    })
  })
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, stop)
