import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { mergeConfig, type Plugin } from 'vite'

// The person's own space with the real Sophia, built once into plain files (live/page), which live/server.mjs serves on one's own computer:
// the pilot's fixture page (vite.next.config.ts) with `self=live`, without a server of Vite's. A test, and no part of the Studio's build.
process.env.SOPHIA_LIVE_PORT ??= '4762'
const port = process.env.SOPHIA_LIVE_PORT
const { default: next } = await import('./vite.next.config.ts')
process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${port}/synthetic-auth`
process.env.VITE_SOPHIA_PREVIEW_ORIGIN = `http://localhost:${port}`

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const PAGE = at('./fixtures/live.html')
/** It is light at every hour (`map=at-11`): the evening ground is for who uses it, and a test is looked at. Signed in as the fixture's person, with the pilot on, straight into the personal space. */
const START = `{
  // The fixture answers what the app asks, in the page; what the live space asks goes to its server, by the browser's own.
  window.sophiaLiveFetch = window.fetch.bind(window)
  localStorage.setItem('sophia.next', 'on')
  const at = new URL(location.href)
  if (at.pathname === '/' && !at.search) history.replaceState(null, '', '/personal?work=lost&demo=1&clean=1&scene=1&fx=map,map=many,map=at-11,self=live')
}`
const page: Plugin = {
  name: 'sophia-live-page',
  enforce: 'pre',
  resolveId: (id) => (id === PAGE ? id : null),
  load: (id) =>
    id === PAGE
      ? readFileSync(at('./index.html'), 'utf8')
          .replace('/src/main.tsx', '/next-app.tsx')
          .replace(/\s*<script type="module" src="\/src\/app\/signed-in-load\.ts"><\/script>/u, '')
          .replace('<script src="/entry.js">', '<script src="/live-start.js"></script>\n    <script src="/entry.js">')
      : null,
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'live-start.js', source: START })
    this.emitFile({ type: 'asset', fileName: 'way-hour.js', source: '' })
  },
}

export default mergeConfig(next, {
  plugins: [page],
  build: {
    outDir: at('./live/page'),
    emptyOutDir: true,
    rolldownOptions: { input: PAGE },
    chunkSizeWarningLimit: 4000,
  },
})
