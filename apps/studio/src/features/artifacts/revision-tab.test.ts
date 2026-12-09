import assert from 'node:assert/strict'
import { afterEach, beforeEach, it } from 'node:test'
import { QueryClient } from '@tanstack/react-query'
import { draftsKey, type HeldAt } from '../../app/held-in-tab.ts'
import { REVISION_PART, watchRevisionAccess } from '../../app/revision-retention.ts'
import { readRevision, saveRevision, type Draft } from './revision-tab.ts'

const version = { projectId: 'project', artifactId: 'artifact', versionId: 'version', title: 'Fixture report' }
const at: HeldAt = {
  account: 'account',
  part: REVISION_PART,
  project: version.projectId,
  path: ['actor', version.artifactId, version.versionId],
}
const otherProject = { ...at, project: 'different project' }
const otherAccount = { ...at, account: 'different account' }
const draft: Draft = {
  state: 'draft',
  selection: { kind: 'markdown', headings: [{ anchor: '2-città', blockIndex: 5 }] },
  instruction: 'Fixture change',
}
const attempt = {
  state: 'unknown' as const,
  key: '00000000-0000-4000-8000-0000000000a1',
  body: { versionId: version.versionId, sections: ['s1'], instruction: 'Fixture change' },
}
const start = 10_000_000
const afterWindow = start + 24 * 60 * 60 * 1000
const values = new Map<string, string>()
const storage = {
  get length() {
    return values.size
  },
  key: (i: number) => [...values.keys()][i] ?? null,
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => {
    values.set(key, value)
  },
  removeItem: (key: string) => {
    values.delete(key)
  },
}

beforeEach(() => {
  values.clear()
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage })
})
afterEach(() => {
  Reflect.deleteProperty(globalThis, 'sessionStorage')
})

it('restores typed Markdown heading locators only under the exact version, account and project key', () => {
  assert.equal(saveRevision(at, draft, start), true)
  assert.deepEqual(readRevision(at, version, start), { storage: 'ready', revision: draft })
  assert.deepEqual(readRevision(otherProject, version, start).revision, null)
  assert.deepEqual(readRevision(otherAccount, version, start).revision, null)
  assert.deepEqual(readRevision({ ...at, path: ['actor', 'artifact', 'other'] }, version, start).revision, null)
  assert.equal(saveRevision(at, null), true)
  assert.equal(values.has(draftsKey(at)), false)
})

it('expires unsent words and retains the original request reference behind a dispatch hold', () => {
  assert.equal(saveRevision(at, draft, start), true)
  assert.equal(readRevision(at, version, afterWindow).revision, null)
  assert.equal(values.has(draftsKey(at)), false)
  assert.equal(saveRevision(at, { ...attempt, state: 'sending' }, start), true)
  assert.deepEqual(readRevision(at, version, start).revision, attempt)
  const original = { state: 'reference', key: attempt.key, versionId: version.versionId }
  assert.deepEqual(readRevision(at, version, afterWindow).revision, original)
  assert.equal(values.get(draftsKey(at))?.includes(attempt.body.instruction), false)
  assert.deepEqual(readRevision(at, version, afterWindow + 1).revision, original)
  assert.equal(readRevision(at, { ...version, versionId: 'other' }, afterWindow + 1).storage, 'blocked')
})

it('retains the confirmed task and terminal failure after the instruction retention window', () => {
  const known = {
    state: 'answered' as const,
    outcome: 'failed' as const,
    taskId: attempt.key,
    key: '00000000-0000-4000-8000-0000000000a2',
  }
  assert.equal(saveRevision(at, { ...known, body: attempt.body }, start), true)
  assert.deepEqual(readRevision(at, version, afterWindow).revision, known)
  assert.equal(values.get(draftsKey(at))?.includes(attempt.body.instruction), false)
})

it('withholds corrupt or retargeted saved requests without replacing them with an empty state', () => {
  assert.equal(saveRevision(at, attempt, start), true)
  assert.equal(readRevision(at, { ...version, versionId: 'wrong' }, start).storage, 'blocked')
  values.set(draftsKey(at), '{"not json')
  assert.equal(readRevision(at, version, start).storage, 'blocked')
  assert.equal(values.get(draftsKey(at)), '{"not json')
})

it('purges disk and memory on an observed project refusal and keeps other scopes', async () => {
  const client = new QueryClient()
  const stop = watchRevisionAccess(client, at.account)
  assert.equal(saveRevision(at, draft, start), true)
  assert.equal(saveRevision(otherProject, draft, start), true)
  assert.equal(saveRevision(otherAccount, draft, start), true)
  const cacheKey = [REVISION_PART, at.project, 'actor', version.artifactId, version.versionId]
  client.setQueryData(cacheKey, draft)
  await assert.rejects(
    client.fetchQuery({
      queryKey: ['snapshot', at.project, 'viewer'],
      retry: false,
      queryFn: () => Promise.reject(Object.assign(new Error('Fixture project access refused'), { status: 403 })),
    }),
  )
  assert.equal(client.getQueryData(cacheKey), undefined)
  assert.equal(values.has(draftsKey(at)), false)
  assert.equal(values.has(draftsKey(otherProject)), true)
  assert.equal(values.has(draftsKey(otherAccount)), true)
  stop()
  client.clear()
})

it('redacts observed revoked content when session storage refuses removal but allows replacement', () => {
  assert.equal(saveRevision(at, draft, start), true)
  const refusesRemoval = {
    ...storage,
    length: 1,
    removeItem: () => {
      throw new Error('removal refused')
    },
  }
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: refusesRemoval })
  const client = new QueryClient()
  const stop = watchRevisionAccess(client, at.account)
  client.setQueryData(['report-fence', version.artifactId], { refusedAt: 2, allowedFrom: 1 })
  assert.equal(values.get(draftsKey(at)), 'null')
  stop()
  client.clear()
})
