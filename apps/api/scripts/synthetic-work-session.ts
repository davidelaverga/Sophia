// The session contains local synthetic JWTs and an isolated owner URL. Only private files outside the checkout hold it.
import { lstatSync, realpathSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import type { SyntheticWorkFixture, syntheticWorkAuth } from './synthetic-work-seed.ts'

export interface SyntheticWorkSession extends SyntheticWorkFixture {
  commit: string
  apiOrigin: string
  studioOrigin: string
  ownerUrl: string
  apiUrl: string
  databaseName: string
  identities: Awaited<ReturnType<typeof syntheticWorkAuth>>['identities']
  githubContents?: { origin: string; requests: string }
  publicGitHubContents?: { auditDirectory: string }
}

export function privateSessionPath(path: string): string {
  const full = resolve(path)
  const parent = dirname(full)
  const dir = lstatSync(parent)
  if (
    realpathSync(parent) !== parent ||
    !dir.isDirectory() ||
    (dir.mode & 0o077) !== 0 ||
    dir.uid !== process.getuid?.()
  )
    throw new Error('Use an owned, canonical private directory for the synthetic session')
  const inside = relative(process.cwd(), full)
  if (!inside.startsWith('../')) throw new Error('Keep the synthetic session outside the checkout')
  return full
}

export function localFixtureDatabase(value: string | undefined, database: RegExp): URL {
  if (!value) throw new Error('A disposable loopback PostgreSQL URL is required')
  const url = new URL(value)
  const socket = url.searchParams.get('host')
  if (
    url.protocol !== 'postgresql:' ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    [...url.searchParams.keys()].some((key) => key !== 'host') ||
    (socket !== null && !socket.startsWith('/')) ||
    !database.test(url.pathname.slice(1))
  )
    throw new Error('Expected the disposable local PostgreSQL connection')
  return url
}
