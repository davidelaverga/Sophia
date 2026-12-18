import { fileURLToPath } from 'node:url'
import { mergeConfig, type Plugin } from 'vite'
import app from './vite.app.config.ts'
import { studioPageAs } from './vite.fixtures.config.ts'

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

export default mergeConfig(app, {
  plugins: [addresses, page],
  server: { port, warmup: { clientFiles: [fileURLToPath(new URL('./src/app/SignedIn.tsx', import.meta.url))] } },
  cacheDir: fileURLToPath(new URL(`./node_modules/.vite-next${off ? '-off' : ''}`, import.meta.url)),
  optimizeDeps: { entries: ['**/*.html', 'next-app.tsx'] },
})
