import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'

it('isolates Vite build and preview env files while the ordinary Studio config keeps reading them', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'sophia-work-vite-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const layers = {
    '.env': ['VITE_API_URL', 'https://work-api-sentinel.invalid'],
    '.env.local': ['VITE_SUPABASE_URL', 'https://work-auth-sentinel.invalid'],
    '.env.development': ['VITE_SUPABASE_PUBLISHABLE_KEY', 'work-auth-sentinel-key'],
    '.env.development.local': ['VITE_SENTRY_DSN', 'https://work-telemetry-sentinel.invalid'],
  } as const
  for (const [file, [key, value]] of Object.entries(layers)) writeFileSync(join(root, file), `${key}=${value}\n`)
  const values = Object.fromEntries(Object.values(layers))
  const studio = fileURLToPath(new URL('../../studio/', import.meta.url))
  const isolated = fileURLToPath(new URL('../scripts/synthetic-work-vite.config.ts', import.meta.url))
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
      import assert from 'node:assert/strict'
      import { resolveConfig } from 'vite'
      const [root, isolated, standard, raw] = process.argv.slice(1)
      const values = JSON.parse(raw)
      const resolve = (configFile, command, preview = false) =>
        resolveConfig({ root, configFile, mode: 'development', logLevel: 'silent' }, command, 'development', 'development', preview)
      for (const config of [await resolve(isolated, 'build'), await resolve(isolated, 'serve', true)]) {
        assert.equal(config.envDir, false)
        for (const key of Object.keys(values)) assert.equal(config.env[key], undefined, key)
        assert.equal(config.env.VITE_SOPHIA_SOURCE_BOUND_WORK, '1')
        assert.equal((config.preview.proxy ?? config.server.proxy)['/api'].target, 'http://127.0.0.1:5299')
      }
      const ordinary = await resolve(standard, 'build')
      for (const [key, value] of Object.entries(values)) assert.equal(ordinary.env[key], value, key)
    `,
      root,
      isolated,
      join(studio, 'vite.config.ts'),
      JSON.stringify(values),
    ],
    {
      cwd: studio,
      env: {
        PATH: process.env.PATH,
        TMPDIR: process.env.TMPDIR,
        NODE_ENV: 'development',
        VITE_SOPHIA_SOURCE_BOUND_WORK: '1',
        SOPHIA_API_ORIGIN: 'http://127.0.0.1:5299',
      },
      timeout: 10_000,
    },
  )
})
