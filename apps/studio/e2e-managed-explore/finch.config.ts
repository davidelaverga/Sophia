import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'
import base from '../playwright.managed-explore.config.ts'

const receipts = fileURLToPath(new URL('../../../.mission-local/m4-finch-check/', import.meta.url))
const run = process.env['FINCH_RECEIPT_TAG']
if (run && !/^[a-z0-9][a-z0-9-]*$/u.test(run))
  throw new Error('FINCH_RECEIPT_TAG must contain lowercase letters, digits or hyphens')
const selection = process.env['FINCH_PRODUCER'] ?? 'controls'
if (selection !== 'controls' && selection !== 'candidate')
  throw new Error('FINCH_PRODUCER must be controls or candidate')

const f10 = process.env['FINCH_F10_EXPECTATION'] ?? 'blocked'
if (f10 !== 'blocked' && f10 !== 'saved') throw new Error('FINCH_F10_EXPECTATION must be blocked or saved')

const name = run ?? selection
const servers = Array.isArray(base.webServer) ? base.webServer : []
export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: '**/finch.check.ts',
  webServer: servers
    .filter(({ url }) => url !== 'http://127.0.0.1:5278')
    .map((server) => ({
      ...server,
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      reuseExistingServer: false,
      env: { ...server.env, VITE_API_URL: '' },
    })),
  use: { ...base.use, serviceWorkers: 'block' },
  outputDir: `${receipts}${name}-output`,
  reporter: [['list'], ['json', { outputFile: `${receipts}${name}.json` }]],
})
