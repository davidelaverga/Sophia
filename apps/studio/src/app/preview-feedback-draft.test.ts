import assert from 'node:assert/strict'
import { afterEach, beforeEach, it } from 'node:test'
import { QueryClient } from '@tanstack/react-query'
import { keepHeld, keepTabDrafts, readHeld, readTabDrafts, tabDraftsOnlyOf, type HeldAt } from './held-in-tab.ts'
import {
  forgetSessionPreviewFeedback,
  forgetVersionPreviewFeedback,
  previewFeedbackAt,
} from './preview-feedback-draft.ts'
import {
  projectDraftReadRefused,
  projectDraftRefusal,
  projectDraftsFenced,
  projectSnapshotNeedsFreshRead,
  watchRevisionAccess,
} from './revision-retention.ts'

const scope = { account: 'account', actorId: 'member', projectId: 'project', sessionId: 'session' }
const b1 = { id: 'B1', entrySha256: 'a'.repeat(64), manifestSha256: 'b'.repeat(64) }
const b2 = { id: 'B2', entrySha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64) }
const sameBytes = previewFeedbackAt(scope, b1)
const otherVersion = previewFeedbackAt(scope, b2)
const otherAccount = previewFeedbackAt({ ...scope, account: 'different account' }, b1)
const otherProject = previewFeedbackAt({ ...scope, projectId: 'another project' }, b1)
const otherActor = previewFeedbackAt({ ...scope, actorId: 'another actor' }, b1)
const otherSession = previewFeedbackAt({ ...scope, sessionId: 'another session' }, b1)
const otherManifest = previewFeedbackAt(scope, { ...b1, manifestSha256: b2.manifestSha256 })
const otherEntry = previewFeedbackAt(scope, { ...b1, entrySha256: b2.entrySha256 })
const discussion: HeldAt = {
  account: scope.account,
  part: 'managed-explore',
  project: JSON.stringify([scope.projectId, 'session', scope.sessionId]),
}

const values = new Map<string, string>()
const storage = {
  get length() {
    return values.size
  },
  key: (i: number) => [...values.keys()][i] ?? null,
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => void values.set(key, value),
  removeItem: (key: string) => void values.delete(key),
}

beforeEach(() => {
  values.clear()
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage })
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'sessionStorage')
})

it('restores feedback only for the same actor, session, project, account and exact version bytes', () => {
  const B1 = '  Finch vessel note\n'
  const B2 = 'Keep the alternate shore plan.'
  keepTabDrafts(sameBytes, B1)
  for (const other of [otherVersion, otherAccount, otherActor, otherProject, otherSession, otherManifest, otherEntry])
    assert.equal(readTabDrafts(other), null)

  keepTabDrafts(otherVersion, B2)
  assert.equal(readTabDrafts(previewFeedbackAt(scope, b1)), B1)
  assert.equal(readTabDrafts(previewFeedbackAt(scope, b2)), B2)
  keepTabDrafts(otherVersion, null)
  assert.equal(readTabDrafts(otherVersion), null)
  assert.equal(readTabDrafts(sameBytes), B1)
})

it('clears only that actor’s preview feedback after an Explore session refusal', () => {
  for (const at of [sameBytes, otherVersion, otherAccount, otherActor, otherProject, otherSession, discussion])
    keepTabDrafts(at, 'Fixture wording')
  forgetSessionPreviewFeedback(scope)
  assert.equal(readTabDrafts(sameBytes), null)
  assert.equal(readTabDrafts(otherVersion), null)
  for (const at of [otherAccount, otherActor, otherProject, otherSession, discussion])
    assert.equal(readTabDrafts(at), 'Fixture wording')
})

it('drops only the refused version’s draft and original keyed write', () => {
  const revision = { ...sameBytes, path: [...(sameBytes.path ?? []), 'native-interactive-revision'] }
  const otherRevision = { ...otherVersion, path: [...(otherVersion.path ?? []), 'native-interactive-revision'] }
  const target = { key: 'held feedback', text: 'Original Finch words' }
  for (const at of [
    sameBytes,
    revision,
    otherVersion,
    otherRevision,
    otherAccount,
    otherActor,
    otherProject,
    otherSession,
    otherEntry,
    discussion,
  ]) {
    keepHeld(at, target)
    keepTabDrafts(at, target.text)
  }
  forgetVersionPreviewFeedback(sameBytes)
  assert.equal(readHeld(sameBytes), null)
  assert.equal(readHeld(revision), null)
  assert.equal(readTabDrafts(sameBytes), null)
  for (const at of [
    otherVersion,
    otherRevision,
    otherAccount,
    otherActor,
    otherProject,
    otherSession,
    otherEntry,
    discussion,
  ]) {
    assert.deepEqual(readHeld(at), target)
    assert.equal(readTabDrafts(at), target.text)
  }
})

const affectedProjectDrafts = [sameBytes, otherVersion, otherActor, otherSession]
const unrelatedDrafts = [otherAccount, otherProject, discussion]
const words = 'Unsent feedback'

function withProjectDrafts(check: (client: QueryClient) => Promise<void> | void) {
  const client = new QueryClient()
  const stop = watchRevisionAccess(client, scope.account)
  const receipt = { key: 'original-legacy-key', instruction: 'Earlier held request' }
  for (const at of [...affectedProjectDrafts, ...unrelatedDrafts]) keepTabDrafts(at, words)
  for (const at of [...affectedProjectDrafts, ...unrelatedDrafts]) keepHeld(at, receipt)
  return Promise.resolve()
    .then(() => check(client))
    .then(() => {
      for (const at of unrelatedDrafts) assert.equal(readTabDrafts(at), words)
      for (const at of unrelatedDrafts) assert.deepEqual(readHeld(at), receipt)
    })
    .finally(() => {
      stop()
      client.clear()
    })
}

function failedProjectRead(client: QueryClient, kind: 'membership' | 'snapshot', status: number) {
  return client.fetchQuery({
    queryKey: [kind, scope.projectId, 'viewer'],
    queryFn: () => Promise.reject(Object.assign(new Error('Fixture project read failed'), { status })),
    retry: false,
  })
}

for (const kind of ['membership', 'snapshot'] as const) {
  it(`clears the account’s managed preview drafts on a definitive project ${kind} refusal without a mounted editor`, () =>
    withProjectDrafts(async (client) => {
      await assert.rejects(failedProjectRead(client, kind, 403))
      for (const at of affectedProjectDrafts) {
        assert.equal(readTabDrafts(at), null)
        assert.equal(readHeld(at), null)
      }
    }))
}

function successfulProjectRead(client: QueryClient, kind: 'membership' | 'snapshot', data: object) {
  return client.fetchQuery({
    queryKey: [kind, scope.projectId, 'viewer'],
    queryFn: () => Promise.resolve(data),
    staleTime: 0,
  })
}

it('clears only protected project drafts when membership verifies demotion to viewer', () =>
  withProjectDrafts(async (client) => {
    await successfulProjectRead(client, 'membership', { role: 'editor' })
    for (const at of affectedProjectDrafts) assert.equal(readTabDrafts(at), words)
    await successfulProjectRead(client, 'membership', { role: 'viewer' })
    assert.equal(projectDraftsFenced(client, scope.projectId, 'viewer'), true)
    for (const at of affectedProjectDrafts) assert.equal(readTabDrafts(at), null)
  }))

it('keeps managed preview words across transient errors and unrelated report refusals', () =>
  withProjectDrafts(async (client) => {
    await assert.rejects(failedProjectRead(client, 'snapshot', 500))
    await assert.rejects(failedProjectRead(client, 'membership', 503))
    client.setQueryData(['report-fence', scope.projectId], { refusedAt: 2, allowedFrom: 1 })
    for (const at of affectedProjectDrafts) assert.equal(readTabDrafts(at), words)
  }))

it('keeps the last membership refusal while the old editor is cached and transient reads fail', () =>
  withProjectDrafts(async (client) => {
    const key = ['membership', scope.projectId, 'viewer']
    const editor = { role: 'editor', actorId: scope.actorId }
    const fenced = () => projectDraftsFenced(client, scope.projectId, 'viewer')
    await assert.rejects(failedProjectRead(client, 'membership', 503))
    assert.equal(client.getQueryData(key), undefined)
    await successfulProjectRead(client, 'membership', editor)
    await assert.rejects(failedProjectRead(client, 'membership', 503))
    assert.deepEqual(client.getQueryData(key), editor)
    assert.equal(fenced(), false)
    await assert.rejects(failedProjectRead(client, 'membership', 403))
    assert.equal(projectDraftReadRefused('membership', client.getQueryState(key)), true)
    await assert.rejects(failedProjectRead(client, 'membership', 503))
    assert.deepEqual(client.getQueryData(key), editor)
    assert.equal(projectDraftReadRefused('membership', client.getQueryState(key)), false)
    assert.equal(fenced(), true)
    assert.equal(projectDraftsFenced(client, 'another project', 'viewer'), false)
    assert.equal(projectDraftsFenced(client, scope.projectId, 'another viewer'), false)
    await successfulProjectRead(client, 'snapshot', { cursor: '2' })
    assert.equal(fenced(), true)
    client.setQueryData(key, editor)
    assert.equal(fenced(), true)
    await successfulProjectRead(client, 'membership', editor)
    assert.equal(fenced(), false)
    for (const at of affectedProjectDrafts) assert.equal(readTabDrafts(at), null)
  }))

it('distinguishes a signed viewer from cached membership following a refusal', () =>
  withProjectDrafts(async (client) => {
    const key = ['membership', scope.projectId, 'viewer']
    const viewer = { role: 'viewer', actorId: scope.actorId }
    const last = () => projectDraftRefusal(client, scope.projectId, 'viewer', 'membership')
    await successfulProjectRead(client, 'membership', { ...viewer, role: 'editor' })
    await assert.rejects(failedProjectRead(client, 'membership', 403))
    await assert.rejects(failedProjectRead(client, 'membership', 503))
    client.setQueryData(key, viewer)
    assert.equal(last(), 'denied')
    await successfulProjectRead(client, 'snapshot', { cursor: '2' })
    assert.equal(last(), 'denied')
    await successfulProjectRead(client, 'membership', viewer)
    assert.equal(last(), 'viewer')
    assert.equal(projectDraftsFenced(client, scope.projectId, 'viewer'), true)
  }))

it('requires a new signed snapshot before displaying private work after membership denial', () =>
  withProjectDrafts(async (client) => {
    const member = { role: 'editor', actorId: scope.actorId }
    const waiting = () => projectSnapshotNeedsFreshRead(client, scope.projectId, 'viewer')
    await successfulProjectRead(client, 'membership', member)
    await successfulProjectRead(client, 'snapshot', { cursor: '1' })
    const old = Promise.withResolvers<{ cursor: string }>()
    const olderSnapshot = client.fetchQuery({
      queryKey: ['snapshot', scope.projectId, 'viewer'],
      queryFn: () => old.promise,
    })
    await assert.rejects(failedProjectRead(client, 'membership', 403))
    await successfulProjectRead(client, 'membership', member)
    old.resolve({ cursor: '2' })
    await olderSnapshot
    assert.equal(projectDraftsFenced(client, scope.projectId, 'viewer'), false)
    assert.equal(waiting(), true)
    await assert.rejects(failedProjectRead(client, 'snapshot', 503))
    client.setQueryData(['snapshot', scope.projectId, 'viewer'], { cursor: '2' })
    assert.equal(waiting(), true)
    await successfulProjectRead(client, 'snapshot', { cursor: '3' })
    assert.equal(waiting(), false)
  }))

it('keeps a verified viewer and a snapshot denial independently through later transient errors', () =>
  withProjectDrafts(async (client) => {
    const fenced = () => projectDraftsFenced(client, scope.projectId, 'viewer')
    await successfulProjectRead(client, 'membership', { role: 'viewer', actorId: scope.actorId })
    await assert.rejects(failedProjectRead(client, 'membership', 503))
    assert.equal(fenced(), true)
    await assert.rejects(failedProjectRead(client, 'snapshot', 403))
    await assert.rejects(failedProjectRead(client, 'snapshot', 503))
    await successfulProjectRead(client, 'membership', { role: 'admin', actorId: scope.actorId })
    assert.equal(fenced(), true)
    await successfulProjectRead(client, 'snapshot', { cursor: '3' })
    assert.equal(fenced(), false)
  }))

it('uses the ordinary tab store cleanup on account change and sign-out', () => {
  keepTabDrafts(sameBytes, 'Unsent Finch words')
  keepTabDrafts(otherAccount, 'Different account')
  assert.equal(tabDraftsOnlyOf(scope.account), true)
  assert.equal(readTabDrafts(otherAccount), null)
  assert.equal(readTabDrafts(sameBytes), 'Unsent Finch words')
  assert.equal(tabDraftsOnlyOf(null), true)
  assert.equal(readTabDrafts(sameBytes), null)
})
