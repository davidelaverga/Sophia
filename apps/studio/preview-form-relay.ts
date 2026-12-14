import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import {
  FIXED_PREVIEW_MODE,
  fixedPreviewOrigin,
  PREVIEW_DOCUMENT_PATH,
  PREVIEW_RELAY_PATH,
  PREVIEW_RELAY_POLICY,
} from './src/features/explore/preview-address.ts'

/** The relay has no script and holds the form only while the parent submits it. */
export function previewFormRelay(): Plugin {
  let html: string | undefined
  const serve = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url !== PREVIEW_RELAY_PATH) return next()
    if (!html || req.method !== 'GET') return void res.writeHead(404).end()
    res
      .writeHead(200, {
        'Cache-Control': 'no-store',
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': PREVIEW_RELAY_POLICY,
        'Referrer-Policy': 'strict-origin',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
      })
      .end(html)
  }
  return {
    name: 'sophia-preview-form-relay',
    configResolved({ env }) {
      if (env.VITE_SOPHIA_MANAGED_EXPLORE_PREVIEW_TRANSPORT !== FIXED_PREVIEW_MODE) return
      const origin = fixedPreviewOrigin(String(env.VITE_SOPHIA_PREVIEW_ORIGIN ?? ''))
      if (!origin) throw new Error('Fixed prototype preview requires a canonical VITE_SOPHIA_PREVIEW_ORIGIN')
      const formTarget = new URL(PREVIEW_DOCUMENT_PATH, origin).href
      html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="sophia-preview-relay" content="${FIXED_PREVIEW_MODE}">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; form-action ${formTarget}; base-uri 'none'">
<title>Prototype form relay</title></head><body></body></html>`
    },
    configureServer(server) {
      server.middlewares.use(serve)
    },
    async configurePreviewServer(server) {
      // Serve the emitted policy even when previewing without the build's environment.
      const { root, build } = server.config
      html = await readFile(resolve(root, build.outDir, PREVIEW_RELAY_PATH.slice(1)), 'utf8').catch(() => undefined)
      server.middlewares.use(serve)
    },
    generateBundle() {
      if (html) this.emitFile({ type: 'asset', fileName: PREVIEW_RELAY_PATH.slice(1), source: html })
    },
  }
}
