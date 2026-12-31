import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { mergeConfig, type Plugin } from 'vite'
import app from './vite.app.config.ts'
import { studioPageAs } from './vite.fixtures.config.ts'
import { isMask, pageHtml as madeHtml } from './fixtures/next-make-data.ts'
import { screenHtml } from './fixtures/next-make-flow.ts'
import { isPageKey, PAGE_POLICY, pageHtml } from './fixtures/next-studio-data.ts'
import { TriedTable } from './live/tried-table.mjs'
import { wayInPage } from './way-in-page.ts'

// The Violet pilot's Home inside the signed-in Studio (VP-06, e2e-next/): the app's fixture page (fixtures/app.tsx) behind
// fixtures/next-app.tsx, which answers what the pilot reads and writes (the needs, the seen mark, the private send), built
// with VITE_SOPHIA_NEXT=1 on 5194. `SOPHIA_NEXT_PAGE=off` is the same page WITHOUT the flag on 5195: where no pilot chunk
// may be asked for. The attention flag is on, as in e2e-attention/, so today's Home reads the needs too, and the vision
// flag is off, as production has it. Each has its own port and dependency cache, as the app's server has.
const off = process.env.SOPHIA_NEXT_PAGE === 'off'
const port = off ? 5195 : 5194
process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${String(port)}/synthetic-auth`
process.env.VITE_SOPHIA_VISION = '0'
process.env.VITE_SOPHIA_ATTENTION = '1'
process.env.VITE_SOPHIA_NEXT = off ? '0' : '1'
// The tasks people give each other (A39), as they are served.
process.env.VITE_SOPHIA_TASKS = '1'
// A research task's searches and pages as they are opened: proposed, and answered by this page's fixture only.
process.env.VITE_SOPHIA_LIVE_SOURCES = off ? '0' : '1'
// What Sophia makes, made on the board of the room (docs/plans/made-on-the-board.md): proposed, and answered by this page's
// fixture only.
process.env.VITE_SOPHIA_MAKINGS = off ? '0' : '1'
// A question asked from the map begins a research: proposed, and answered by this page's fixture only.
process.env.VITE_SOPHIA_MAP_ASK = off ? '0' : '1'
// The project's map (docs/plans/project-map.md): a prototype, on this page only.
process.env.VITE_SOPHIA_MAP = off ? '0' : '1'
// The Studio loop's versions (VP-08) are framed from another origin than the Studio's, as a deployment's are: the same
// server under its other loopback name. Simulated pages (fixtures/next-studio-data.ts), served with a policy under
// which nothing in them runs or loads from elsewhere.
const studioOrigin = `http://127.0.0.1:${String(port)}`
process.env.VITE_SOPHIA_PREVIEW_ORIGIN = `http://localhost:${String(port)}`
const PREVIEW = /^\/v1\/previews\/([a-z0-9]+)\/index\.html$/u
const previews: Plugin = {
  name: 'sophia-fixture-next-previews',
  enforce: 'pre',
  configureServer: (server) => {
    server.middlewares.use((req, res, next) => {
      const key = PREVIEW.exec(new URL(req.url ?? '/', 'http://fixture').pathname)?.[1] ?? ''
      const made = key.startsWith('make') && isMask(key.slice(4)) ? madeHtml(key.slice(4)) : screenHtml(key)
      if (req.method !== 'GET' || (made === null && !isPageKey(key))) return next()
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.setHeader('content-security-policy', PAGE_POLICY)
      res.setHeader('cache-control', 'no-store')
      res.end(made ?? pageHtml(isPageKey(key) ? key : 'b1', studioOrigin))
    })
  },
}

// The pages and pictures of the records on the table (fixtures/records.ts), from that other origin too: what is in one runs, and reaches nothing.
const RECORD = /^\/v1\/records\/([\w-]+\.(html|svg|jpg|png|pdf|pptx))$/u
const RUNS =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox allow-scripts"
const TYPES: Readonly<Record<string, string>> = {
  html: 'text/html; charset=utf-8',
  svg: 'image/svg+xml',
  jpg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
const records: Plugin = {
  name: 'sophia-fixture-next-records',
  enforce: 'pre',
  configureServer: (server) => {
    server.middlewares.use((req, res, next) => {
      const [, name = '', type = ''] = RECORD.exec(new URL(req.url ?? '/', 'http://fixture').pathname) ?? []
      const at = ['./fixtures/records/', './fixtures/records/real/']
        .map((folder) => fileURLToPath(new URL(folder + name, import.meta.url)))
        .find((one) => name !== '' && existsSync(one))
      if (req.method !== 'GET' || !at) return next()
      res.setHeader('content-type', TYPES[type] ?? '')
      res.setHeader('content-security-policy', RUNS)
      res.setHeader('access-control-allow-origin', '*')
      res.setHeader('cache-control', 'no-store')
      res.end(readFileSync(at))
    })
  },
}

// A service of results behind the table (fixtures/results-table.ts, docs/plans/results-from-a-service.md): the one of live/results.mjs, with the samples. Each table that is asked for by
// its name is another one, so tests don't meet; `/results/<table>/try` puts a record on it, throws one away, tells how far things are, or has it not answer.
const RESULTS = /^\/results\/(?:([\w-]+)\/)?(events|touched|mend|try)$/u
const samples = (): unknown[] => {
  const folder = fileURLToPath(new URL('./fixtures/records/', import.meta.url))
  const all = readdirSync(folder).filter((name) => name.endsWith('.json'))
  const from = `${process.env.VITE_SOPHIA_PREVIEW_ORIGIN ?? ''}/v1/records`
  return all.map((name) => JSON.parse(readFileSync(folder + name, 'utf8').replaceAll('PAGES', from)) as unknown)
}
const results: Plugin = {
  name: 'sophia-fixture-next-results',
  enforce: 'pre',
  configureServer: (server) => {
    const tables = new Map<string, TriedTable>()
    server.middlewares.use((req, res, next) => {
      const [is, name = '', what = ''] = RESULTS.exec(new URL(req.url ?? '/', 'http://fixture').pathname) ?? []
      if (!is) return next()
      const table = tables.get(name) ?? new TriedTable(samples())
      tables.set(name, table)
      void table.handles(req, res, `/${what}`)
    })
  },
}

const HOUR = `{
  const fx = new URLSearchParams(location.search).get('fx') ?? sessionStorage.getItem('fixture.next.fx') ?? ''
  const at = /map=at-(\\d+)/.exec(fx)?.[1]
  if (at) Object.defineProperty(Date.prototype, 'getHours', { value: () => Number(at), configurable: true })
  if (new URLSearchParams(location.search).get('demo') === '1') localStorage.setItem('sophia.next', 'on')
}`

/** An address of the app's own (no file's), opened or reloaded, is its page, as the deployment's rewrite makes it. */
const addresses: Plugin = {
  name: 'sophia-fixture-next-addresses',
  enforce: 'pre',
  configureServer: (server) => {
    server.middlewares.use((req, _res, next) => {
      const path = new URL(req.url ?? '/', 'http://fixture').pathname
      if (req.method === 'GET' && req.headers['sec-fetch-dest'] === 'document' && !/\.[a-z0-9]+$/iu.test(path)) {
        req.url = '/app.html'
      }
      next()
    })
  },
}

// The app's page, with the pilot's fixture in front of it. It answers before the app's own copy of this page does.
const page: Plugin = { ...studioPageAs('/app.html', '/next-app.tsx', true), enforce: 'pre' }
// The hour the page is asked for (`map=at-19`), before the page's own script reads it.
const hour: Plugin = {
  name: 'sophia-fixture-next-hour',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html.replace('<script src="/entry.js">', '<script src="/way-hour.js"></script>\n    <script src="/entry.js">'),
  },
  configureServer: (server) => {
    server.middlewares.use((req, res, next) => {
      if (new URL(req.url ?? '/', 'http://fixture').pathname !== '/way-hour.js') return next()
      res.setHeader('content-type', 'text/javascript')
      res.end(HOUR)
    })
  },
}

export default mergeConfig(app, {
  plugins: [previews, records, results, addresses, hour, page, wayInPage()],
  server: {
    port,
    warmup: {
      clientFiles: ['./src/app/SignedIn.tsx', './src/features/studio/ProjectShell.tsx'].map((f) =>
        fileURLToPath(new URL(f, import.meta.url)),
      ),
    },
  },
  cacheDir: fileURLToPath(new URL(`./node_modules/.vite-next${off ? '-off' : ''}`, import.meta.url)),
  optimizeDeps: { entries: ['**/*.html', 'next-app.tsx'] },
})
