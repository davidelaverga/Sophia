import * as rehearsal from './standin.mjs'
import { execFileSync } from 'node:child_process'
import { installed } from './bridge.mjs'
import { serve } from './adapter.mjs'
import { exercise } from './browser.mjs'
import { digest } from '../../../renderers/web/deck/outline.ts'
import { createRequire } from 'node:module'
import { readFileSync as read } from 'node:fs'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
if (import.meta.main) await runLocal()
export async function runLocal(trial = rehearsal, provider = null) {
  const live = provider?.live === true
  const served = JSON.parse(read(process.argv[2]))
  const requireAPI = createRequire(resolve('apps/api/package.json'))
  const pg = requireAPI('pg')
  const db = new URL(process.env.SOPHIA_DISPOSABLE_DATABASE_URL)
  assert.equal(db.hostname, '127.0.0.1')
  db.pathname = new URL(served.api.SOPHIA_API_DATABASE_URL).pathname
  const owner = new pg.Client({ connectionString: db.href })
  await owner.connect()
  await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','SC1 local rehearsal')", [
    served.project.projectId,
  ])
  await owner.end()
  delete process.env.SOPHIA_DISPOSABLE_DATABASE_URL
  const api = 'http://127.0.0.1:5399'
  const web = 'http://127.0.0.1:5398'
  const child = spawn(process.execPath, ['apps/api/src/server.ts'], {
    env: { PATH: process.env.PATH, ...served.api, HOST: '127.0.0.1', PORT: '5399', SOPHIA_CONVERSATIONS: 'on' },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  let server
  try {
    for (let i = 0; i < 180; i++) {
      assert.equal(child.exitCode, null)
      if (
        await fetch(api + '/health').then(
          (r) => r.ok,
          () => false,
        )
      )
        break
      await delay(120)
    }
    const dev = served.identities.find((x) => x.name === 'Davide')
    const snap = await fetch(api + '/api/v1/projects/' + served.project.projectId + '/snapshot', {
      headers: { authorization: 'Bearer ' + dev.token },
    })
    assert.equal(snap.status, 200)
    const snapshot = await snap.json()
    console.log(
      'Signed project and goal',
      snapshot.goals[0].status,
      snapshot.goals[0].authorityEpoch,
      snapshot.goals[0].revision,
    )
    const studio = resolve('apps/studio')
    const { createServer } = await import(createRequire(resolve(studio, 'package.json')).resolve('vite'))
    const policyFile = resolve(process.env.SC1_KIT, 'shared/continuation.mjs')
    const policySHA = digest(read(policyFile))
    assert.equal(policySHA, 'f5923507fa46a1c9c5dd41f8f55e2f3e4bae05eb9810d326a90aefdbf2a55098')
    const { decide } = await import(policyFile)
    const env = {
      served,
      dev,
      api,
      web,
      receipts: [],
      bridge: installed(provider),
      trial,
      live,
      commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      out: process.env.SC1_OUTPUT,
      policy: decide,
      policySHA,
    }
    Object.assign(process.env, {
      VITE_DEV_IDENTITIES: JSON.stringify([dev]),
      VITE_DEV_PROJECT_ID: served.project.projectId,
      VITE_SC1_LOCAL_SLIDES: '1',
      VITE_SC1_SLIDE_PROVIDER: live ? 'live' : 'simulated',
      VITE_SOPHIA_CONVERSATIONS: '1',
      SOPHIA_API_ORIGIN: api,
    })
    try {
      server = await createServer({
        root: studio,
        envDir: false,
        configFile: resolve(studio, 'vite.config.ts'),
        server: { port: 5398, host: '127.0.0.1', strictPort: true },
        plugins: [
          {
            name: 'sc1-private-conversation',
            configureServer(vite) {
              vite.middlewares.use((req, res, next) => {
                if (req.url?.startsWith('/__local_slides/')) void serve(env, req, res)
                else next()
              })
            },
          },
        ],
      })
      await server.listen()
      console.log('Local Studio listening')
      await exercise(env)
      console.log('PASS saved conversation, installed slide bridge, two retained versions')
    } finally {
      env.bridge.cleanup()
    }
  } finally {
    await server?.close()
    child.kill('SIGTERM')
  }
}
