import type { IncomingMessage, ServerResponse } from 'node:http'
import { viewerAuthority, viewerPool, viewerTransport } from './authority.ts'

const previewOrigin = 'https://frontend-psi-eight-75.vercel.app'
const studioOrigin = 'https://studio.sophia-ei.com'
const host = new URL(previewOrigin).host

type Authority = ReturnType<typeof viewerAuthority>
type FixedHandler = (
  config: Pick<Authority, 'readPermit' | 'recordServed'> & { previewOrigin: string; studioOrigin: string },
) => (req: IncomingMessage) => Promise<Response>
type NodeHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>

function unavailable(res: ServerResponse) {
  res.writeHead(404, {
    'cache-control': 'no-store, private',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  })
  res.end('Preview unavailable')
}

function rawPost(req: IncomingMessage) {
  return (
    !req.readableEnded && !req.readableDidRead && !req.readableEncoding && req.headers['content-encoding'] === undefined
  )
}

function matchesTransport(req: IncomingMessage, routes: Set<string>) {
  return (
    req.headersDistinct.host?.length === 1 &&
    req.headers.host === host &&
    routes.has(`${req.method ?? ''} ${req.url ?? ''}`) &&
    (req.method !== 'POST' || rawPost(req))
  )
}

function bindViewer(
  makeHandler: FixedHandler,
  authority: Authority,
  paths: { entry: string; document: string; shell: string },
): NodeHandler {
  const { check, readPermit, recordServed } = authority
  const handle = makeHandler({ previewOrigin, studioOrigin, readPermit, recordServed })
  const routes = new Set([
    `HEAD ${paths.entry}`,
    `GET ${paths.entry}`,
    `OPTIONS ${paths.entry}`,
    `GET ${paths.shell}`,
    `POST ${paths.document}`,
  ])
  return async (req, res) => {
    try {
      if (!matchesTransport(req, routes)) return unavailable(res)
      const response = await handle(req)
      // The permit operations attest the role themselves. Shell and preflight have no callback.
      if (response.ok && (req.url === paths.shell || req.method === 'OPTIONS')) await check()
      const body = response.body === null ? undefined : Buffer.from(await response.arrayBuffer())
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(body)
    } catch {
      if (res.headersSent) res.destroy()
      else unavailable(res)
    }
  }
}

export function viewerEntry(
  makeHandler: FixedHandler,
  paths: { entry: string; document: string; shell: string },
  sessionCa?: string,
): NodeHandler {
  if (process.env.SOPHIA_CREATIVE_FLOW_VIEWER === 'fixed-v1') {
    try {
      const transport = viewerTransport(process.env.SOPHIA_CREATIVE_FLOW_VIEWER_DATABASE_TRANSPORT)
      const pool = viewerPool(process.env.SOPHIA_CREATIVE_FLOW_VIEWER_DATABASE_URL ?? '', transport, sessionCa)
      return bindViewer(makeHandler, viewerAuthority(pool, transport), paths)
    } catch {
      // Keep connection strings, SQL errors, and permit values out of the platform error stream.
    }
  }
  return (_req, res) => unavailable(res)
}
