import { createHash } from 'node:crypto'
import { isPreviewFrameRequest, previewRequestHeaders } from '../../api/src/routes/prototype-preview-content.ts'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

import {
  previewContentPolicy,
  previewDocument,
  previewShell,
} from '../../api/src/routes/prototype-preview-presentation.ts'

import { finchControl } from './finch-control.ts'
import { candidateSource, producers, sha256, versions, type Producer, type Version } from './finch-input.ts'

const studioOrigin = 'http://127.0.0.1:5276'
const previewOrigin = 'http://localhost:5277'
export const fixedNavigation = 'http://127.0.0.1:5278/preview-test-fixed-destination'

/** Synthetic demonstration bytes, delivered from a separate loopback origin to the ordinary Studio. */
export function prototype(version: number) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fleet review</title><style>
    body{margin:0;background:#f4f7f8;color:#112930;font:16px/1.4 system-ui}main{padding:24px;max-width:510px;margin:auto}
    small{color:#276060;font-weight:700}h1{font-size:26px;margin:8px 0 16px}.record{border-radius:12px;padding:16px;border:1px solid #c9dadf;background:#fff}
    .record p{margin:0 0 12px}label{display:block;margin-bottom:5px}textarea{width:94%;padding:7px;border:1px solid #8aa7ac;border-radius:6px}
    button{margin:10px 8px 8px 0;border:0;border-radius:8px;padding:9px 12px;color:white;background:#245757}button:disabled{background:#425c60;opacity:.55}
    #status{margin-top:8px;color:#276060;font-weight:700}
    </style></head><body><main><small>FLEET OPERATIONS · DEMO DATA</small><h1>Weekly energy review</h1><div class="record"><p><strong>MV Tern</strong> · Week 46 · 8.4% above baseline</p>
    ${version === 2 ? '<label for="explanation">Chief engineer explanation</label><textarea id="explanation" rows="2"></textarea>' : ''}
    <button id="respond" ${version === 2 ? 'disabled' : ''}>${version === 2 ? 'Submit explanation' : 'Acknowledge exception'}</button>
    <button id="assign" disabled>Assign follow-up</button><div id="status" role="status">Waiting for vessel</div></div></main>
    <script>
      const respond = document.getElementById('respond');
      const assign = document.getElementById('assign');
      const explanation = document.getElementById('explanation');
      const status = document.getElementById('status');
      if (explanation) explanation.addEventListener('input', () => respond.disabled = !explanation.value.trim());
      respond.onclick = () => { assign.disabled = false; status.textContent = 'Ready for shore'; };
      assign.onclick = () => { status.textContent = 'Follow-up assigned'; };
    </script></body></html>`
}

export function finchPreviewSource(producer: Producer, version: Version): string | undefined {
  if (producer === 'control') return finchControl(version)
  if (producer === 'candidate') return candidateSource(version)
  if (version === 'B1') return prototype(1)
  if (version === 'B2') return prototype(2)
  return undefined
}

export function navigationPrototype(kind: string): string {
  if (kind === 'early') return '<!doctype html><script>location.replace("about:blank")</script>'
  if (kind === 'intrinsics')
    return `<!-- Retained comment before the doctype --><!doctype html><html><head data-layout="compact"><title>Fixture</title>
      <script>
        Object.defineProperty(MessageEvent.prototype, 'data', {
          configurable: true,
          get() { document.documentElement.dataset.replacedGetterInvoked = 'yes'; throw new Error('Synthetic getter'); }
        });
      </script></head><body><button id="exercise">Run local interaction</button><p role="status">Waiting</p>
      <script>document.querySelector('#exercise').onclick = () => document.querySelector('[role="status"]').textContent = 'Local interaction complete';</script>
      </body></html>`
  if (kind === 'ancestor')
    return `<!doctype html><button id="try">Try to leave the outer frame</button><p id="result" role="status"></p><script>
      document.querySelector('#try').onclick = () => {
        try { parent.location.href = ${JSON.stringify(fixedNavigation)}; }
        catch { document.querySelector('#result').textContent = 'Browser refused outer-frame navigation'; }
      };
    </script>`
  return `<!doctype html><a href="#detail">Jump to detail</a><p id="detail">Local detail</p>
  <button id="move">Leave prototype</button><script>
    document.querySelector('#move').onclick = () => location.assign(${JSON.stringify(kind === 'external' ? fixedNavigation : 'about:blank')});
  </script>`
}

export const navigationHash = (kind: string) => createHash('sha256').update(navigationPrototype(kind)).digest('hex')

export const entryHash = (version: number) => createHash('sha256').update(prototype(version)).digest('hex')

function fixturePresentation(presentation: string | undefined, permit: string | undefined, source: string) {
  const documentUrl = `${previewOrigin}/v1/previews/${permit ?? ''}/document.html`
  const contentSecurityPolicy =
    presentation === 'shell'
      ? previewContentPolicy(studioOrigin, documentUrl, false)
      : previewContentPolicy(presentation === 'document' ? `${studioOrigin} ${previewOrigin}` : studioOrigin)
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': contentSecurityPolicy,
    'referrer-policy': 'no-referrer',
    'cache-control': 'private, no-store',
  }
  const body =
    presentation === 'shell'
      ? previewShell(documentUrl, studioOrigin)
      : presentation === 'document'
        ? previewDocument(source, previewOrigin)
        : source
  if (presentation === 'index')
    return {
      body,
      headers: {
        ...headers,
        'content-type': 'application/octet-stream',
        'content-disposition': 'attachment; filename="index.html"',
      },
    }
  return { headers, body }
}

function fixtureCors(request: IncomingMessage, response: ServerResponse) {
  const allowed = request.headers.origin === studioOrigin
  if (request.method === 'HEAD' && allowed) {
    response.setHeader('access-control-allow-origin', studioOrigin)
    response.setHeader('access-control-expose-headers', 'X-Sophia-Preview-Entry-SHA256')
  }
  return allowed
}

function fixtureGetAllowed(request: IncomingMessage, presentation: string | undefined): boolean {
  if (request.method !== 'GET') return false
  return (
    presentation === 'index' ||
    isPreviewFrameRequest(previewRequestHeaders(request.headers), presentation === 'document')
  )
}

interface FixtureContent {
  permit: string | undefined
  presentation: string | undefined
  source: string
}

function sendFixture(
  request: IncomingMessage,
  response: ServerResponse,
  allowed: boolean,
  { permit, presentation, source }: FixtureContent,
  digest = sha256(source),
) {
  const { headers, body } = fixturePresentation(presentation, permit, source)
  if (request.method === 'HEAD') {
    if (!allowed || presentation !== 'index') return response.writeHead(404).end()
    return response.writeHead(200, { ...headers, 'x-sophia-preview-entry-sha256': digest }).end()
  }
  if (!fixtureGetAllowed(request, presentation)) return response.writeHead(404).end()
  return response.writeHead(200, headers).end(body)
}

// Serve the same retained bytes across the HEAD, shell and document requests of one local run.
const retainedFinchEntries = new Map<string, string>()

function findFinch(url: string): FixtureContent | undefined {
  const match =
    /^\/v1\/previews\/(finch-(demonstration|control|candidate)-(A|B1|B2|B3)(?:-[0-9]+)?)\/(index|shell|document)\.html$/u.exec(
      url,
    )
  if (!match) return undefined
  const [, permit, producerName, versionName, presentation] = match
  const producer = producers.find((name) => name === producerName)
  const version = versions.find((name) => name === versionName)
  if (!permit || !producer || !version) return undefined
  const entry = `finch-${producer}-${version}`
  const source = retainedFinchEntries.get(entry) ?? finchPreviewSource(producer, version)
  if (source === undefined) return undefined
  retainedFinchEntries.set(entry, source)
  return { permit, presentation, source }
}

if (import.meta.main)
  createServer((request, response) => {
    const url = request.url ?? ''
    if (url === '/health') return response.end('ok')
    const allowed = fixtureCors(request, response)
    if (url.startsWith('/v1/previews/finch-')) {
      try {
        const finch = findFinch(url)
        if (!finch) return response.writeHead(404).end()
        return sendFixture(request, response, allowed, finch)
      } catch {
        return response.writeHead(500).end()
      }
    }
    const match =
      /^\/v1\/previews\/(synthetic-(?:(missing-|wrong-hash-)?v([12])|(early|external|local|ancestor|intrinsics)))\/(index|shell|document)\.html$/u.exec(
        url,
      )
    if (!match || match[2] === 'missing-') return response.writeHead(404).end()
    const [, permit, variant, versionText, navigation, presentation] = match
    const version = Number(versionText)
    const source = navigation ? navigationPrototype(navigation) : prototype(version)
    const digest = variant === 'wrong-hash-' ? '0'.repeat(64) : sha256(source)
    return sendFixture(request, response, allowed, { permit, presentation, source }, digest)
  }).listen(5277, 'localhost')
