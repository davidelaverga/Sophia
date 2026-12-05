import { defineConfig } from '@playwright/test'
import { tipSeenAt } from './e2e/tip-seen.ts'

const value = process.env.SOPHIA_KNOWLEDGE_WORK_ORIGIN
if (!value) throw new Error('Set SOPHIA_KNOWLEDGE_WORK_ORIGIN to the local ordinary Studio build.')
const origin = new URL(value)
if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || !origin.port)
  throw new Error('The Work browser check requires an isolated loopback Studio port.')

export default defineConfig({
  testDir: './e2e-served',
  testMatch: '**/knowledge-work-served.spec.ts',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: origin.origin,
    storageState: tipSeenAt(origin.origin),
    browserName: 'chromium',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
  },
})
