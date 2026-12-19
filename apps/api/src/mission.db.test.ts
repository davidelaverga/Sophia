// SMC-M01 crossing (level: sql-run): the mission routes and the guide's voice operations over real HTTP, the real
// API and PostgreSQL. Members call with synthetic Supabase tokens; voice calls go through /v1/media/tool-calls with the
// media-bridge capability, exactly as the bridge sends them. No model, LiveKit or Google is involved.
import { createHash, randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import type { FastifyInstance } from 'fastify'
import { SignJWT } from 'jose'
import pg from 'pg'
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import type { MediaToolCall, NativeTaskRequest } from '@sophia/contracts'
import {
  parseContributionActPreview,
  parseContributionReceipt,
  parseMissionContext,
  parseMissionNotePolicy,
  parseMissionReceipt,
  parseMissionWithdrawalPreview,
  parseProjectUpdates,
  parseSearchPage,
} from '@sophia/contracts/validate'
import {
  admitNativeTask,
  createPool,
  readMissionContext,
  readMissionSource,
  readSnapshot,
  shownReach,
  startExchange,
  submitContribution,
  withActor,
} from '@sophia/persistence'
import { createTestDatabase, registerRuntime, seedProject, type TestDatabase } from '@sophia/test-support'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { projectStatus } from './mission-tools.ts'

const SECRET = 'synthetic-test-secret-at-least-32-bytes-long!!'
const ISSUER = 'https://synthetic.supabase.test/auth/v1'
const MEDIA_TOKEN = 'media-bridge-capability-for-mission-tests-0123'
/** A LiveKit the API signs room tokens for; nothing connects to it here. */
const LIVEKIT = { url: 'ws://127.0.0.1:7880', apiKey: 'devkey', apiSecret: 'livekit-test-secret-at-least-32-bytes!!' }
const A = randomUUID() // admin
const E = randomUUID() // editor
const V = randomUUID() // viewer
const O = randomUUID() // outsider

let db: TestDatabase
let pool: pg.Pool
let app: FastifyInstance
let base: string

/**
 * Each member's token carries an address and their provider's name, as Supabase's do for a Google account; the brief
 * names them by that name (their display name, 0062), never by the address.
 */
const named = (sub: string) => `Member ${sub.slice(0, 8)}`
const token = (sub: string, anonymous = false) =>
  new SignJWT({
    role: 'authenticated',
    is_anonymous: anonymous,
    email: `${sub.slice(0, 8)}@sophia.test`,
    user_metadata: { full_name: named(sub) },
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(SECRET))

// oxlint-disable-next-line typescript/no-explicit-any -- test helper over heterogeneous response bodies
type ResponseBody = any

async function call(
  path: string,
  init: { method?: string; as?: string; body?: unknown; key?: string; anonymous?: boolean } = {},
) {
  const res = await fetch(`${base}${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(init.as
        ? { authorization: `Bearer ${init.as === MEDIA_TOKEN ? MEDIA_TOKEN : await token(init.as, init.anonymous)}` }
        : {}),
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(init.key ? { 'idempotency-key': init.key } : {}),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  })
  const text = await res.text()
  const json: ResponseBody = text ? JSON.parse(text) : null
  return { status: res.status, json }
}

before(async () => {
  db = await createTestDatabase()
  pool = createPool(db.apiUrl, { max: 6 })
  const verifyActor = createActorVerifier({ issuer: ISSUER, audience: 'authenticated', secret: SECRET })
  const mediaBridgeTokenSha256 = createHash('sha256').update(MEDIA_TOKEN, 'utf8').digest()
  app = buildApp({ pool, verifyActor, mediaBridgeTokenSha256, livekit: LIVEKIT })
  await app.listen({ port: 0, host: '127.0.0.1' })
  base = `http://127.0.0.1:${String((app.server.address() as AddressInfo).port)}`
})
after(async () => {
  await app.close()
  await pool.end()
  await db.drop()
})

const project = () => seedProject(db.ownerUrl, { admin: A, editors: [E], viewers: [V] })
const missionOf = async (projectId: string, as = A) =>
  parseMissionContext((await call(`/api/v1/projects/${projectId}/mission`, { as })).json)

const typed = (projectId: string, as: string, body: unknown, key = randomUUID()) =>
  call(`/api/v1/projects/${projectId}/mission/entries`, { as, body, key })

describe('who wrote a note and who decided, as the brief shows it (e2e brief «A member»)', () => {
  // A note and a decision keep their authors' names from the tokens that wrote them, so the brief names them outside a
  // call; the client cannot name itself (the requests have no such field).
  it('keeps each author’s name with the note and the decision, and refuses a name sent by the client', async () => {
    const { projectId } = await project()
    const note = { kind: 'observation', epistemic: 'observed', text: 'Three of five got lost at the door.' }
    const noted = parseMissionReceipt((await typed(projectId, E, note)).json)
    const propose = (statement: string) =>
      call(`/api/v1/projects/${projectId}/mission/proposals`, {
        as: E,
        key: randomUUID(),
        body: { kind: 'constraint', statement },
      }).then((r) => parseMissionReceipt(r.json))
    const decided = await propose('Signs at the door.')
    const waiting = await propose('A host at the door.')
    const decisionPath = `/api/v1/projects/${projectId}/mission/proposals/${String(decided.decisionId)}/decision`
    const decision = await call(decisionPath, {
      as: A,
      key: randomUUID(),
      body: { decision: 'accept', expectedRevision: 1 },
    })
    assert.equal(decision.status, 202)
    // A Studio that reads names asks for them (Codex P1 on #336).
    const ctx = parseMissionContext((await call(`/api/v1/projects/${projectId}/mission?names=1`, { as: V })).json)
    const entry = ctx.entries.find((e) => e.id === noted.entryId)
    assert.deepEqual([entry?.actorId, entry?.authorName], [E, named(E)])
    const agreed = [...ctx.constraints, ...ctx.decided].find((d) => d.id === decided.decisionId)
    assert.deepEqual(
      [agreed?.proposedBy, agreed?.proposedByName, agreed?.decidedBy, agreed?.decidedByName],
      [E, named(E), A, named(A)],
    )
    const pending = ctx.pending.find((d) => d.id === waiting.decisionId)
    assert.deepEqual([pending?.proposedByName, pending?.decidedByName ?? null], [named(E), null])
    assert.equal((await typed(projectId, E, { ...note, authorName: 'Luis' })).status, 422)
    const spoofed = await call(`/api/v1/projects/${projectId}/mission/proposals`, {
      as: E,
      key: randomUUID(),
      body: { kind: 'constraint', statement: 'Spoofed', proposedByName: 'Luis' },
    })
    assert.equal(spoofed.status, 422)
  })

  it('names no one to a reader that doesn’t ask: a Studio still open from before reads the brief it always read', async () => {
    // Codex P1 on #336: the previous Studio's validator refuses a property it doesn't know, so the names are sent only
    // to a reader that asks for them (`names=1`), as the media bridge names its guide version.
    const { projectId } = await project()
    await typed(projectId, E, { kind: 'observation', epistemic: 'observed', text: 'The door sign is small.' })
    await call(`/api/v1/projects/${projectId}/mission/proposals`, {
      as: E,
      key: randomUUID(),
      body: { kind: 'constraint', statement: 'A bigger sign.' },
    })
    const unasked = (await call(`/api/v1/projects/${projectId}/mission`, { as: V })).json
    const keys = [...unasked.entries, ...unasked.pending].flatMap((r: Record<string, unknown>) => Object.keys(r))
    assert.deepEqual(
      keys.filter((k) => k.endsWith('Name')),
      [],
    )
    assert.equal((await call(`/api/v1/projects/${projectId}/mission?names=yes`, { as: V })).status, 422)
  })
})

describe('mission routes for members (A08)', () => {
  it('a member reads the mission context; an outsider is refused', async () => {
    const { projectId } = await project()
    const ctx = await missionOf(projectId, V)
    assert.deepEqual([ctx.readState, ctx.mission, ctx.capabilities.recordNote.available], ['present', null, false])
    assert.equal((await call(`/api/v1/projects/${projectId}/mission`, { as: O })).status, 403)
  })

  it('a typed note is recorded once per key; a changed request under the same key is a conflict; a viewer is refused', async () => {
    const { projectId } = await project()
    const body = { kind: 'observation', epistemic: 'observed', text: 'Five people tried it; three got lost.' }
    const key = randomUUID()
    const first = await typed(projectId, E, body, key)
    assert.equal(first.status, 202)
    const receipt = parseMissionReceipt(first.json)
    assert.deepEqual((await typed(projectId, E, body, key)).json, first.json)
    const reused = await typed(projectId, E, { ...body, text: 'Different' }, key)
    assert.deepEqual([reused.status, reused.json.code], [409, 'idempotency_conflict'])
    const viewer = await typed(projectId, V, body)
    assert.deepEqual([viewer.status, viewer.json.code], [403, 'forbidden'])
    const ctx = await missionOf(projectId)
    assert.deepEqual(
      ctx.entries.map((e) => [e.id, e.textKind, e.actorId]),
      [[receipt.entryId, 'member_text', E]],
    )
  })

  it('a correction supersedes; a withdrawal forgets every version of the note; neither repeats', async () => {
    const { projectId } = await project()
    const n = parseMissionReceipt(
      (await typed(projectId, E, { kind: 'blocker', epistemic: 'reported', text: 'Waiting on the venue list.' })).json,
    )
    const fixed = await call(`/api/v1/projects/${projectId}/mission/entries/${String(n.entryId)}/correction`, {
      as: E,
      key: randomUUID(),
      body: { kind: 'blocker', epistemic: 'reported', text: 'Waiting on the venue list from the city.' },
    })
    assert.equal(fixed.status, 202)
    const corrected = parseMissionReceipt(fixed.json)
    const path = `/api/v1/projects/${projectId}/mission/entries/${String(corrected.entryId)}/withdrawal`
    const shown = shownReach(parseMissionWithdrawalPreview((await call(path, { as: E })).json))
    const gone = await call(path, { as: E, key: randomUUID(), body: shown })
    assert.equal(gone.status, 202)
    assert.equal(parseMissionReceipt(gone.json).eligibilityRevision, corrected.eligibilityRevision + 1)
    const again = await call(path, { as: E, key: randomUUID(), body: shown })
    assert.deepEqual([again.status, again.json.code], [409, 'stale_revision'])
    const ctx = await missionOf(projectId)
    assert.equal(ctx.entries.length, 0)
    // The earlier wording was the same member's: forgetting the note forgets it too (CX-0004 F2).
    assert.deepEqual(
      ctx.history.map((e) => [e.state, e.text]),
      [
        ['withdrawn', null],
        ['withdrawn', null],
      ],
    )
  })

  it('before forgetting, a member sees exactly what goes with the note; only its author or an admin may ask', async () => {
    const { projectId } = await project()
    const n = parseMissionReceipt(
      (
        await typed(projectId, E, {
          kind: 'observation',
          epistemic: 'reported',
          text: 'Saturday mornings suit the families best.',
        })
      ).json,
    )
    // The proposal repeats six of the note's words in a row without naming it: it cites it all the same.
    const proposed = parseMissionReceipt(
      (
        await call(`/api/v1/projects/${projectId}/mission/proposals`, {
          as: A,
          key: randomUUID(),
          body: { kind: 'constraint', statement: 'Hold sessions when Saturday mornings suit the families best.' },
        })
      ).json,
    )
    const path = `/api/v1/projects/${projectId}/mission/entries/${String(n.entryId)}/withdrawal`
    const asked = await call(path, { as: E })
    assert.equal(asked.status, 200)
    const preview = parseMissionWithdrawalPreview(asked.json)
    assert.deepEqual(
      preview.entries.map((e) => [e.id, e.state, e.text]),
      [[n.entryId, 'current', 'Saturday mornings suit the families best.']],
    )
    assert.deepEqual(
      preview.decisions.map((d) => [d.id, d.kind, d.state, d.revision, d.statement, d.purpose]),
      [
        [
          proposed.decisionId,
          'constraint',
          'proposed',
          1,
          'Hold sessions when Saturday mornings suit the families best.',
          null,
        ],
      ],
    )
    const viewer = await call(path, { as: V })
    assert.deepEqual([viewer.status, viewer.json.code], [403, 'forbidden'])
    // A withdrawal must carry what was shown and the preview's proof (CX-0007 F4, CX-0008 F1): none, an empty list,
    // the earlier flat list, the list without its proof, or the list with a made-up proof is refused.
    const shown = shownReach(preview)
    const madeUp = `v1.9999999999.${'0'.repeat(64)}`
    const unnamed = await Promise.all(
      [
        {},
        { expectedAffected: {}, previewToken: shown.previewToken },
        { expectedAffected: [n.entryId, proposed.decisionId], previewToken: shown.previewToken },
        { expectedAffected: shown.expectedAffected },
        { ...shown, previewToken: madeUp },
      ].map(async (body) => {
        const res = await call(path, { as: E, key: randomUUID(), body })
        return `${String(res.status)} ${String(res.json.code)}`
      }),
    )
    assert.deepEqual(unnamed, [
      '422 invalid_request',
      '422 invalid_request',
      '422 invalid_request',
      '422 invalid_request',
      '422 invalid_request',
    ])
    // A list that no longer matches is refused, the one shown is erased.
    const wrong = await call(path, {
      as: E,
      key: randomUUID(),
      body: { ...shown, expectedAffected: { ...shown.expectedAffected, decisions: [] } },
    })
    assert.deepEqual([wrong.status, wrong.json.code], [409, 'stale_revision'])
    const gone = parseMissionReceipt((await call(path, { as: E, key: randomUUID(), body: shown })).json)
    assert.deepEqual(gone.affected, [n.entryId, proposed.decisionId])
    const again = await call(path, { as: E })
    assert.deepEqual([again.status, again.json.code], [409, 'stale_revision'], 'nothing left to forget')
  })

  it('a proposal waits; a member’s decision accepts it at its revision; a second decision is a conflict', async () => {
    const { projectId } = await project()
    const proposed = parseMissionReceipt(
      (
        await call(`/api/v1/projects/${projectId}/mission/proposals`, {
          as: E,
          key: randomUUID(),
          body: { kind: 'mission', statement: 'Workshops for beginners, nearby.', purpose: 'First steps feel safe.' },
        })
      ).json,
    )
    assert.equal(proposed.status, 'proposed')
    const decisionPath = `/api/v1/projects/${projectId}/mission/proposals/${String(proposed.decisionId)}/decision`
    const viewer = await call(decisionPath, {
      as: V,
      key: randomUUID(),
      body: { decision: 'accept', expectedRevision: 1 },
    })
    assert.equal(viewer.status, 403)
    const accepted = await call(decisionPath, {
      as: A,
      key: randomUUID(),
      body: { decision: 'accept', expectedRevision: 1 },
    })
    assert.equal(accepted.status, 202)
    assert.equal(parseMissionReceipt(accepted.json).missionRevision, 2)
    const twice = await call(decisionPath, {
      as: E,
      key: randomUUID(),
      body: { decision: 'reject', expectedRevision: 1 },
    })
    assert.deepEqual([twice.status, twice.json.code], [409, 'stale_revision'])
    const ctx = await missionOf(projectId, V)
    assert.deepEqual([ctx.mission?.statement, ctx.mission?.acceptedBy], ['Workshops for beginners, nearby.', A])
  })

  it('only an admin sets note capture; any member sets their own consent', async () => {
    const { projectId } = await project()
    const policyPath = `/api/v1/projects/${projectId}/mission/note-policy`
    const editor = await call(policyPath, { method: 'PUT', as: E, body: { capture: 'automatic', expectedRevision: 0 } })
    assert.equal(editor.status, 403)
    const on = await call(policyPath, { method: 'PUT', as: A, body: { capture: 'automatic', expectedRevision: 0 } })
    assert.equal(parseMissionNotePolicy(on.json).capture, 'automatic')
    const stale = await call(policyPath, { method: 'PUT', as: A, body: { capture: 'off', expectedRevision: 0 } })
    assert.equal(stale.status, 409)
    const mine = await call(`/api/v1/projects/${projectId}/mission/note-consent`, {
      method: 'PUT',
      as: V,
      body: { state: 'declined' },
    })
    assert.deepEqual(
      [parseMissionNotePolicy(mine.json).consent, parseMissionNotePolicy(mine.json).capture],
      ['declined', 'automatic'],
    )
  })
})

describe('the brief ritual is retired, and history stays (T14)', () => {
  it('new admission answers 410 before any write; an existing brief is still readable', async () => {
    const { projectId } = await project()
    await registerRuntime(db.ownerUrl, { projectId, admin: A })
    const said = await withActor(pool, E, 'write', (c) =>
      submitContribution(c, projectId, randomUUID(), {
        source: null,
        text: 'Old point',
        threadId: null,
        artifactVersionId: null,
        intent: 'discuss',
      }),
    )
    // A brief admitted before M01, created through the database function that production already ran.
    const request: NativeTaskRequest = {
      kind: 'draft_brief',
      instruction: 'An old brief',
      contributionIds: [said.contributionId],
      expectedMissionRevision: 1,
    }
    const old = await withActor(pool, E, 'write', (c) => admitNativeTask(c, projectId, randomUUID(), request))
    const retired = await call(`/api/v1/projects/${projectId}/native-tasks`, {
      as: E,
      key: randomUUID(),
      body: request,
    })
    assert.deepEqual([retired.status, retired.json.code, retired.json.retry], [410, 'native_task_retired', 'never'])
    assert.match(retired.json.message, /talk the idea through with Sophia/)
    const jobs = await withActor(pool, E, 'read', (c) => readSnapshot(c, projectId))
    assert.deepEqual(
      jobs?.work.map((t) => t.id),
      [old.taskId],
      'nothing new was admitted',
    )
    const read = await call(`/api/v1/projects/${projectId}/native-tasks/${old.taskId}`, { as: V })
    assert.equal(read.status, 200)
    assert.equal(read.json.task.id, old.taskId)
  })
})

describe('the guide’s voice operations over /v1/media/tool-calls', () => {
  /** Open the room's exchange with `actor` holding the floor (the room presence check is the exchange suite's). */
  async function openedBy(actor: string, projectId: string) {
    const snap = await withActor(pool, actor, 'read', (c) => readSnapshot(c, projectId))
    assert.ok(snap)
    const receipt = await withActor(pool, actor, 'write', (c) =>
      startExchange(c, snap.room.id, randomUUID(), { expectedRoomRevision: snap.room.revision, allowVision: false }),
    )
    return receipt.exchangeId
  }
  let n = 0
  const voice = async (
    exchangeId: string,
    actorId: string,
    name: MediaToolCall['name'],
    args: object,
    turn: number | { utterance: number; inputMode: 'voice' | 'text' } = 1,
  ) => {
    n += 1
    const body = {
      exchangeId,
      connectionGeneration: 3,
      callId: `c-${String(n)}`,
      name,
      args,
      inputEpoch: 1,
      actorId,
      utterance: typeof turn === 'number' ? turn : turn.utterance,
      inputMode: typeof turn === 'number' ? 'voice' : turn.inputMode,
    }
    const res = await call('/v1/media/tool-calls', { as: MEDIA_TOKEN, body })
    assert.equal(res.status, 200, JSON.stringify(res.json))
    return res.json as { status: string; output: ResponseBody }
  }

  it('names the speaker by their display name: a note, a proposal and a decision by voice', async () => {
    // The follow-up of #336: a voice write keeps a name too. The bridge names no one; a voice write takes the speaker's
    // display name (0062), and the brief reads their current one, so a note spoken before they joined through the
    // Studio is named as well.
    const { projectId } = await project()
    const consent = { method: 'PUT', as: E, body: { state: 'accepted' } }
    await call(`/api/v1/projects/${projectId}/mission/note-policy`, {
      method: 'PUT',
      as: A,
      body: { capture: 'automatic', expectedRevision: 0 },
    })
    await call(`/api/v1/projects/${projectId}/mission/note-consent`, consent)
    const exchangeId = await openedBy(E, projectId)
    const said = (text: string, utterance: number) =>
      voice(
        exchangeId,
        E,
        'record_mission_note',
        { kind: 'observation', epistemic: 'reported', text },
        {
          utterance,
          inputMode: 'text',
        },
      )
    const unjoined = await said('Said before joining through the Studio.', 1)
    const snap = await withActor(pool, E, 'read', (c) => readSnapshot(c, projectId))
    assert.ok(snap)
    const joined = await call(`/api/v1/projects/${projectId}/room-token`, {
      as: E,
      key: randomUUID(),
      body: { roomId: snap.room.id, expectedAudienceRevision: snap.audienceRevision },
    })
    assert.equal(joined.status, 200, JSON.stringify(joined.json))
    const noted = await said('Said once in the call.', 2)
    const proposal = await voice(
      exchangeId,
      E,
      'propose_mission_change',
      { kind: 'constraint', statement: 'Spoken rule.' },
      {
        utterance: 3,
        inputMode: 'text',
      },
    )
    const decision = await voice(
      exchangeId,
      E,
      'decide_mission_change',
      { proposalId: proposal.output.proposalId, proposalRevision: 1, decision: 'accept' },
      { utterance: 4, inputMode: 'text' },
    )
    assert.deepEqual(
      [unjoined.status, noted.status, proposal.status, decision.status],
      ['committed', 'committed', 'proposed', 'committed'],
    )
    const ctx = parseMissionContext((await call(`/api/v1/projects/${projectId}/mission?names=1`, { as: V })).json)
    const nameOf = (id: string) => ctx.entries.find((e) => e.id === id)?.authorName ?? null
    // Both name the speaker by their current display name (0062), the note spoken before joining too.
    assert.deepEqual([nameOf(unjoined.output.entryId), nameOf(noted.output.entryId)], [named(E), named(E)])
    const agreed = [...ctx.constraints, ...ctx.decided].find((d) => d.id === proposal.output.proposalId)
    assert.deepEqual([agreed?.proposedByName, agreed?.decidedByName], [named(E), named(E)])
  })

  it('project_status tells an empty project from one with history, and reports an outage as unavailable (T02)', async () => {
    const created = await call('/api/v1/projects', { as: A, key: randomUUID(), body: { title: 'Blank' } })
    const projectId: string = created.json.projectId
    const exchangeId = await openedBy(A, projectId)
    const empty = await voice(exchangeId, A, 'project_status', {})
    assert.deepEqual([empty.status, empty.output.readState, empty.output.mission.state], ['ok', 'empty', 'absent'])
    await typed(projectId, A, { kind: 'continuity', epistemic: 'reported', text: 'We started with a question.' })
    const present = await voice(exchangeId, A, 'project_status', {})
    assert.equal(present.output.readState, 'present')
    assert.equal(present.output.notes[0].about, 'speaker')

    const broken = createPool('postgres://nobody:nothing@127.0.0.1:9/none', { max: 1, onIdleError: () => undefined })
    const call0: MediaToolCall = {
      exchangeId,
      connectionGeneration: 3,
      callId: 'x',
      name: 'project_status',
      args: {},
      inputEpoch: 1,
      actorId: A,
    }
    const outage = await projectStatus({ pool: broken, projectId, actorId: A, key: 'k', call: call0, args: {} })
    await broken.end()
    assert.deepEqual([outage.status, (outage.output as ResponseBody).readState], ['error', 'unavailable'])
  })

  it('a voice note follows the note policy and is kept as the speaker’s paraphrase (T03, T09)', async () => {
    const { projectId } = await project()
    const exchangeId = await openedBy(E, projectId)
    const args = { kind: 'expectation', epistemic: 'inferred', text: 'They expect the list to be sorted by distance.' }
    await call(`/api/v1/projects/${projectId}/mission/note-policy`, {
      method: 'PUT',
      as: A,
      body: { capture: 'off', expectedRevision: 0 },
    })
    const off = await voice(exchangeId, E, 'record_mission_note', args)
    assert.deepEqual([off.status, off.output.reason], ['denied', 'Note capture is off for this project'])
    await call(`/api/v1/projects/${projectId}/mission/note-policy`, {
      method: 'PUT',
      as: A,
      body: { capture: 'automatic', expectedRevision: 1 },
    })
    await call(`/api/v1/projects/${projectId}/mission/note-consent`, {
      method: 'PUT',
      as: E,
      body: { state: 'accepted' },
    })
    const saved = await voice(exchangeId, E, 'record_mission_note', args)
    assert.equal(saved.status, 'committed')
    const status = await voice(exchangeId, E, 'project_status', {})
    const notes: Array<{ entryId: string; about: string; wording: string; kind: string }> = status.output.notes
    const note = notes.find((x) => x.entryId === saved.output.entryId)
    assert.ok(note)
    assert.deepEqual([note.about, note.wording, note.kind], ['speaker', 'sophia_paraphrase', 'expectation'])
    const read = await voice(exchangeId, E, 'read_selected_source', { entryId: saved.output.entryId })
    assert.deepEqual(
      [read.output.textKind, read.output.coverage, read.output.text],
      ['sophia_paraphrase', 'complete', args.text],
    )
  })

  it('typed chat notes retain text origin, require consent and ignore a model-supplied input mode', async () => {
    const { projectId } = await project()
    const exchangeId = await openedBy(E, projectId)
    const args = {
      kind: 'observation',
      epistemic: 'reported',
      text: 'Synthetic typed observation.',
      inputMode: 'studio',
    }
    const unset = await voice(exchangeId, E, 'record_mission_note', args, { utterance: 1, inputMode: 'text' })
    assert.equal(unset.status, 'denied')
    await call(`/api/v1/projects/${projectId}/mission/note-consent`, {
      method: 'PUT',
      as: E,
      body: { state: 'accepted' },
    })
    const saved = await voice(exchangeId, E, 'record_mission_note', args, { utterance: 1, inputMode: 'text' })
    assert.equal(saved.status, 'committed')
    const entry = (await missionOf(projectId)).entries.find((e) => e.id === saved.output.entryId)
    assert.deepEqual(
      [entry?.origin, entry?.actorId, entry?.textKind, entry?.exchangeId],
      ['text', E, 'sophia_paraphrase', exchangeId],
    )
    const proposal = await voice(
      exchangeId,
      E,
      'propose_mission_change',
      {
        kind: 'mission',
        statement: 'Synthetic typed direction.',
      },
      { utterance: 2, inputMode: 'text' },
    )
    assert.equal(proposal.status, 'proposed')
    const proposed = (await missionOf(projectId)).pending.find((d) => d.id === proposal.output.proposalId)
    assert.deepEqual([proposed?.proposedVia, proposed?.textKind], ['text', 'sophia_paraphrase'])
    const decision = await voice(
      exchangeId,
      E,
      'decide_mission_change',
      {
        proposalId: proposal.output.proposalId,
        proposalRevision: 1,
        decision: 'accept',
      },
      { utterance: 3, inputMode: 'text' },
    )
    assert.equal(decision.status, 'committed')
    assert.equal(
      (await missionOf(projectId)).decided.find((d) => d.id === proposal.output.proposalId)?.decidedVia,
      'text',
    )
  })

  it('a long source reads in pages marked partial, with a cursor to the rest (T13)', async () => {
    const { projectId } = await project()
    const exchangeId = await openedBy(E, projectId)
    const long = `${'Workshops near you. '.repeat(200)}The end.`
    const said = await withActor(pool, E, 'write', (c) =>
      submitContribution(c, projectId, randomUUID(), {
        source: null,
        text: long.slice(0, 4000),
        threadId: null,
        artifactVersionId: null,
        intent: 'discuss',
      }),
    )
    const first = await voice(exchangeId, E, 'read_selected_source', { contributionId: said.contributionId })
    assert.deepEqual(
      [first.output.coverage, first.output.locator.start, first.output.locator.total],
      ['partial', 0, 4000],
    )
    assert.equal(typeof first.output.nextCursor, 'string')
    const rest = await voice(exchangeId, E, 'read_selected_source', {
      contributionId: said.contributionId,
      cursor: first.output.nextCursor,
    })
    assert.deepEqual([rest.output.coverage, rest.output.nextCursor, rest.output.locator.end], ['partial', null, 4000])
    assert.equal(first.output.text + rest.output.text, long.slice(0, 4000))
    const both = await voice(exchangeId, E, 'read_selected_source', {
      contributionId: said.contributionId,
      entryId: said.contributionId,
    })
    assert.equal(both.status, 'clarify', 'one source at a time')
  })

  it('a proposal read back to the speaker becomes the target; their answer in a later utterance decides it (T08)', async () => {
    const { projectId } = await project()
    const exchangeId = await openedBy(E, projectId)
    await call(`/api/v1/projects/${projectId}/mission/note-consent`, {
      method: 'PUT',
      as: E,
      body: { state: 'accepted' },
    })
    const typedProposal = parseMissionReceipt(
      (
        await call(`/api/v1/projects/${projectId}/mission/proposals`, {
          as: A,
          key: randomUUID(),
          body: { kind: 'mission', statement: 'A map of workshops.' },
        })
      ).json,
    )
    const read = await voice(exchangeId, E, 'read_selected_source', { decisionId: typedProposal.decisionId }, 4)
    assert.deepEqual([read.output.putToSpeaker, read.output.proposalRevision], [true, 1])
    const status = await voice(exchangeId, E, 'project_status', {}, 4)
    assert.deepEqual(
      [status.output.confirmationTarget.proposalId, status.output.confirmationTarget.putTo],
      [typedProposal.decisionId, 'speaker'],
    )
    const answer = { proposalId: typedProposal.decisionId, proposalRevision: 1, decision: 'accept' }
    const early = await voice(exchangeId, E, 'decide_mission_change', answer, 4)
    assert.equal(early.status, 'clarify', 'no answer was heard after it was put')
    const decided = await voice(exchangeId, E, 'decide_mission_change', answer, 5)
    assert.deepEqual(
      [decided.status, decided.output.decision, decided.output.missionRevision],
      ['committed', 'accepted', 2],
    )
    const later = await voice(exchangeId, E, 'project_status', {}, 5)
    assert.deepEqual(
      [later.output.mission.statement, later.output.mission.acceptedBy],
      ['A map of workshops.', 'speaker'],
    )
  })

  it('an operation the contract does not name is refused at the door (T22)', async () => {
    const { projectId } = await project()
    const exchangeId = await openedBy(E, projectId)
    // start_research and render_research are the contract's since SMC-M03 (A11, guide v1.2); a v1.1 call to either
    // is refused by the guide check (research.db.test.ts). These are no guide's.
    for (const name of ['start_brief', 'export_pdf', 'assign_technical_lead']) {
      const body = { exchangeId, connectionGeneration: 1, callId: name, name, args: {}, inputEpoch: 1, actorId: E }
      assert.equal((await call('/v1/media/tool-calls', { as: MEDIA_TOKEN, body })).status, 422, name)
    }
  })
})

const projectPath = (p: string) => `/api/v1/projects/${p}`

describe('signed Room evidence for a Brief (A87)', () => {
  const mission = (p: string) => `${projectPath(p)}/mission`
  const room = (p: string) => `${projectPath(p)}/contributions`
  const savePath = (p: string, id: string) => `${mission(p)}/entries/from-room/${id}`
  const read = async (p: string) =>
    parseMissionContext((await call(`${mission(p)}?names=1&roomOrigins=1`, { as: E })).json)
  const save = (p: string, id: string, key = randomUUID(), expectedRevision = 1) =>
    call(savePath(p, id), { as: E, key, body: { expectedRevision } })
  const propose = (p: string, statement: string, supportingEntryIds: string[] = [], key = randomUUID()) =>
    call(`${mission(p)}/proposals`, {
      as: E,
      key,
      body: { kind: 'mission', statement, supportingEntryIds },
    })
  const decide = (p: string, id: string | null) =>
    call(`${mission(p)}/proposals/${id}/decision`, {
      as: A,
      key: randomUUID(),
      body: { decision: 'accept', expectedRevision: 1 },
    })
  async function say(p: string, words: string, as = V) {
    const res = await call(room(p), {
      as,
      key: randomUUID(),
      body: { intent: 'discuss', text: words, source: null, threadId: null, artifactVersionId: null },
    })
    assert.equal(res.status, 202, JSON.stringify(res.json))
    return parseContributionReceipt(res.json)
  }
  async function act(p: string, id: string, action: 'withdraw' | 'correct', as = V) {
    const message = `${room(p)}/${id}`
    const { json } = await call(`${message}/preview?action=${action}`, { as })
    const preview = parseContributionActPreview(json)
    const result = await call(`${message}/${action === 'correct' ? 'correction' : 'withdrawal'}`, {
      as,
      key: randomUUID(),
      body: {
        expectedRevision: preview.revision,
        reach: preview.reach,
        previewToken: preview.previewToken,
        ...(action === 'correct' ? { text: 'Replacement from the original author' } : {}),
      },
    })
    assert.equal(result.status, 200, JSON.stringify(result.json))
  }
  async function sql<T extends pg.QueryResultRow>(statement: string, params: unknown[]) {
    const client = new pg.Client(db.ownerUrl)
    await client.connect()
    try {
      return (await client.query<T>(statement, params)).rows
    } finally {
      await client.end()
    }
  }

  it('pins the chosen source, preserves the saver and author, and records the exact accepted dependency', async () => {
    const { projectId: p } = await project()
    const words = 'Two signed contributors report the same green lamp.'
    const other = await say(p, words, A)
    const chosen = await say(p, words)
    assert.equal(chosen.sha256, other.sha256)
    assert.notEqual(chosen.sourceId, other.sourceId)
    assert.deepEqual((await read(p)).entries, [], 'receiving a Room post never creates a note')

    const legacy = parseMissionReceipt(
      (
        await typed(p, E, {
          kind: 'observation',
          epistemic: 'reported',
          text: 'An independently entered legacy note.',
        })
      ).json,
    )
    const key = randomUUID()
    const results = await Promise.all([save(p, chosen.contributionId, key), save(p, chosen.contributionId, key)])
    assert.deepEqual(
      results.map((result) => result.status),
      [202, 202],
    )
    const saved = parseMissionReceipt(results[0]?.json)
    assert.ok(saved.entryId)
    assert.deepEqual(results[0]?.json, results[1]?.json)
    assert.deepEqual((await save(p, chosen.contributionId, key)).json, saved)
    assert.deepEqual((await save(p, other.contributionId, key)).json.code, 'idempotency_conflict')

    const ctx = await read(p)
    const entry = ctx.entries.find((note) => note.id === saved.entryId)
    assert.ok(entry)
    assert.deepEqual(
      [entry.actorId, entry.authorName, entry.sourceId, entry.sha256, entry.text],
      [E, named(E), chosen.sourceId, chosen.sha256, words],
    )
    assert.deepEqual(entry.roomOrigin, {
      projectId: p,
      contributionId: chosen.contributionId,
      revision: 1,
      sourceId: chosen.sourceId,
      sha256: chosen.sha256,
      authorId: V,
      authorName: named(V),
      state: 'current',
    })
    const updates = parseProjectUpdates((await call(`${projectPath(p)}/since`, { as: E })).json)
    assert.deepEqual(
      updates.noted.map((note) => [note.entryId, note.actorId]),
      [[legacy.entryId, E]],
    )
    assert.ok(!JSON.stringify(updates).includes(words), 'updates do not credit the original words to the saver')
    const search = parseSearchPage((await call(`${projectPath(p)}/search?q=green%20lamp`, { as: E })).json)
    assert.ok(!JSON.stringify(search).includes(entry.id), 'generic search retains the original message only')
    assert.ok(JSON.stringify(search).includes(chosen.contributionId))
    const old = await missionOf(p, E)
    assert.deepEqual(
      old.entries.map((note) => note.id),
      [legacy.entryId],
    )
    await withActor(pool, E, 'read', async (c) => {
      const voice = await readMissionContext(c, p, { channel: 'voice', actorId: E })
      assert.deepEqual(
        voice?.entries.map((note) => note.id),
        [legacy.entryId],
      )
      assert.equal(await readMissionSource(c, p, 'entry', entry.id), null)
    })

    const repeated = parseMissionReceipt((await propose(p, words)).json)
    const matched = (await read(p)).pending.find((decision) => decision.id === repeated.decisionId)
    assert.deepEqual(matched?.supportingEntryIds, [], 'identical words alone establish no Room lineage')
    assert.equal((await propose(p, words, [entry.id])).status, 422, 'keep revocable words in the selected source')
    assert.equal((await propose(p, 'Use the checked test result.', [chosen.contributionId])).status, 422)
    const proposed = parseMissionReceipt((await propose(p, 'Use the checked test result.', [entry.id])).json)
    assert.equal((await decide(p, proposed.decisionId)).status, 202)

    const accepted = await read(p)
    assert.ok(accepted.mission)
    assert.equal(accepted.mission.decisionId, proposed.decisionId)
    assert.deepEqual(accepted.decided.find((decision) => decision.id === proposed.decisionId)?.supportingEntryIds, [
      entry.id,
    ])
    const dependencies = await sql<{ source_id: string }>(
      'SELECT source_id FROM sophia.source_dependencies WHERE project_id=$1 AND derived_source_id=$2',
      [p, accepted.mission.sourceId],
    )
    assert.deepEqual(dependencies, [{ source_id: chosen.sourceId }])
    assert.deepEqual(
      await sql<{ count: string }>('SELECT count(*) FROM sophia.source_objects WHERE project_id=$1 AND sha256=$2', [
        p,
        chosen.sha256,
      ]),
      [{ count: '2' }],
      'the two original Room sources are the only copies',
    )
    const nativeBrief = await sql<{ brief: { sources: { sourceId: string; sha256: string }[] } }>(
      'SELECT sophia.native_static_design_current_brief($1,$2,$3) AS brief',
      [p, accepted.mission.revision, proposed.decisionId],
    )
    const nativeSources = nativeBrief[0]?.brief.sources
    assert.ok(nativeSources)
    assert.deepEqual(
      nativeSources.find((source) => source.sourceId === chosen.sourceId),
      { sourceId: chosen.sourceId, sha256: chosen.sha256 },
    )
    assert.ok(!nativeSources.some((source) => source.sourceId === other.sourceId))
    const frozen = [{ sourceId: chosen.sourceId, sha256: chosen.sha256 }]
    const visible = () =>
      sql<{ visible: boolean }>('SELECT sophia.native_static_design_sources_visible($1,$2) AS visible', [
        p,
        JSON.stringify(frozen),
      ])
    assert.deepEqual(await visible(), [{ visible: true }])
    await act(p, chosen.contributionId, 'withdraw')
    const afterWithdrawal = await read(p)
    assert.ok(afterWithdrawal.mission)
    assert.equal(afterWithdrawal.mission.statement, 'Use the checked test result.')
    const retired = afterWithdrawal.history.find((note) => note.id === entry.id)
    assert.equal(retired?.text, null)
    assert.deepEqual(retired?.roomOrigin, { ...entry.roomOrigin, sha256: null, state: 'unavailable' })
    assert.equal((await save(p, chosen.contributionId, key)).status, 409)
    assert.deepEqual(await visible(), [{ visible: false }])
    assert.deepEqual(
      await sql<{ brief: unknown }>('SELECT sophia.native_static_design_current_brief($1,$2,$3) AS brief', [
        p,
        afterWithdrawal.mission.revision,
        proposed.decisionId,
      ]),
      [{ brief: null }],
    )
    assert.deepEqual(
      await sql<{ jobs: string; outbox: string; usage: string }>(
        `SELECT (SELECT count(*) FROM sophia.jobs WHERE project_id=$1) AS jobs,
              (SELECT count(*) FROM sophia.outbox WHERE project_id=$1) AS outbox,
              (SELECT count(*) FROM sophia.usage_records WHERE project_id=$1) AS usage`,
        [p],
      ),
      [{ jobs: '0', outbox: '0', usage: '0' }],
    )
  })

  it('revalidates before save, proposal and acceptance, and drops the stale note from search and updates', async () => {
    const { projectId: p } = await project()
    for (const action of ['correct', 'withdraw'] as const) {
      const beforeSave = await say(p, `Before-save-${action}`)
      await act(p, beforeSave.contributionId, action)
      assert.equal((await save(p, beforeSave.contributionId)).json.code, 'stale_revision')

      const marker = `RoomEvidence${action}Unique`
      const message = await say(p, marker)
      const key = randomUUID()
      const note = parseMissionReceipt((await save(p, message.contributionId, key)).json)
      assert.ok(note.entryId)
      const proposalKey = randomUUID()
      const entryId = note.entryId
      const proposeWithNote = () => propose(p, 'Keep the signed review trail.', [entryId], proposalKey)
      const proposed = parseMissionReceipt((await proposeWithNote()).json)
      await act(p, message.contributionId, action)
      const ctx = await read(p)
      assert.equal(ctx.pending.find((d) => d.id === proposed.decisionId)?.stale, true)
      assert.equal(ctx.history.find((e) => e.id === note.entryId)?.text, null)
      assert.equal((await decide(p, proposed.decisionId)).json.code, 'stale_revision')
      assert.equal((await proposeWithNote()).json.code, 'stale_revision')
      assert.equal((await propose(p, 'A stale note must never be cited.', [note.entryId])).json.code, 'stale_revision')
      assert.equal((await save(p, message.contributionId, key)).json.code, 'stale_revision')
      const search = await call(`${projectPath(p)}/search?q=${marker}`, { as: E })
      const updates = await call(`${projectPath(p)}/since`, { as: E })
      assert.deepEqual([search.status, updates.status], [200, 200])
      assert.ok(!JSON.stringify(search.json).includes(marker))
      assert.ok(!JSON.stringify(updates.json).includes(marker))
      if (action === 'correct') {
        const newSave = parseMissionReceipt((await save(p, message.contributionId, randomUUID(), 2)).json)
        assert.notEqual(newSave.sourceId, note.sourceId)
        const replacement = (await read(p)).entries.find((e) => e.id === newSave.entryId)
        assert.equal(replacement?.roomOrigin?.revision, 2)
        assert.equal(replacement?.text, 'Replacement from the original author')
      }
    }
  })

  it('checks project, editor, guest and membership on replay', async () => {
    const { projectId: p } = await project()
    const { projectId: other } = await project()
    const posted = await say(p, 'The signed project chooses who can save this.')
    assert.equal((await save(other, posted.contributionId)).status, 422)
    const destination = savePath(p, posted.contributionId)
    const body = { expectedRevision: 1 }
    const key = randomUUID()
    assert.equal((await call(destination, { as: V, body, key })).status, 403)
    assert.equal((await call(destination, { as: O, body, key })).status, 403)
    assert.equal((await call(destination, { as: E, body, key, anonymous: true })).status, 403)
    assert.equal((await call(destination, { as: E, body: { ...body, actorId: A }, key })).status, 422)
    assert.equal((await save(p, posted.contributionId, key)).status, 202)
    await sql('UPDATE sophia.project_members SET active=false WHERE project_id=$1 AND actor_id=$2', [p, E])
    assert.equal((await save(p, posted.contributionId, key)).status, 403)
    assert.equal((await save(p, posted.contributionId)).status, 403)
  })

  it('keeps Room references out of a separate managed seed, including when the saver wrote the original', async () => {
    const { projectId: p } = await project()
    const own = await say(p, 'The same person wrote and saved this message.', E)
    const distinct = await say(p, 'A different person wrote this message.')
    const ownSaved = parseMissionReceipt((await save(p, own.contributionId)).json)
    const distinctSaved = parseMissionReceipt((await save(p, distinct.contributionId)).json)
    const legacy = parseMissionReceipt(
      (
        await typed(p, E, {
          kind: 'observation',
          epistemic: 'reported',
          text: 'A stand-alone note remains a possible seed.',
        })
      ).json,
    )
    const seeds = (entryId: string | null) =>
      sql<{ source_id: string }>('SELECT source_id FROM sophia.managed_explore_seed($1,$2,$3)', [p, E, entryId])
    assert.deepEqual(await seeds(ownSaved.entryId), [])
    assert.deepEqual(await seeds(distinctSaved.entryId), [])
    assert.deepEqual(await seeds(legacy.entryId), [{ source_id: legacy.sourceId }])
  })

  it('refuses shared sources and retires a note when its original loses project eligibility', async () => {
    const { projectId: p } = await project()
    const original = await say(p, 'Only the actual written message can be saved.')
    const key = randomUUID()
    const shared = await call(room(p), {
      as: A,
      key: randomUUID(),
      body: {
        intent: 'discuss',
        text: null,
        threadId: null,
        artifactVersionId: null,
        source: {
          sourceId: original.sourceId,
          sha256: original.sha256,
          eligibilityRevision: (await read(p)).eligibilityRevision,
        },
      },
    })
    assert.equal(shared.status, 202)
    const reference = parseContributionReceipt(shared.json)
    assert.equal((await save(p, reference.contributionId)).status, 422)
    const note = parseMissionReceipt((await save(p, original.contributionId, key)).json)
    await sql('UPDATE sophia.source_objects SET eligible=false WHERE project_id=$1 AND id=$2', [p, original.sourceId])
    assert.equal((await save(p, original.contributionId)).status, 409)
    assert.equal((await save(p, original.contributionId, key)).status, 409)
    assert.equal((await read(p)).history.find((e) => e.id === note.entryId)?.text, null)
  })

  it('removes just the Brief reference and its decision reach when the saver forgets it', async () => {
    const { projectId: p } = await project()
    const message = await say(p, 'Room words live independently of the saved reference.')
    const key = randomUUID()
    const saved = parseMissionReceipt((await save(p, message.contributionId, key)).json)
    assert.ok(saved.entryId)
    const copy = parseMissionReceipt(
      (
        await call(savePath(p, message.contributionId), {
          as: A,
          key: randomUUID(),
          body: { expectedRevision: 1 },
        })
      ).json,
    )
    const proposal = parseMissionReceipt((await propose(p, 'Confirm the result tomorrow.', [saved.entryId])).json)
    assert.equal((await decide(p, proposal.decisionId)).status, 202)
    const destination = `${mission(p)}/entries/${saved.entryId}/withdrawal`
    const preview = parseMissionWithdrawalPreview((await call(destination, { as: E })).json)
    assert.deepEqual(
      preview.decisions.map((decision) => decision.id),
      [proposal.decisionId],
    )
    const outcome = await call(destination, { as: E, key: randomUUID(), body: shownReach(preview) })
    assert.equal(outcome.status, 202)
    const ctx = await read(p)
    assert.equal(ctx.mission, null)
    assert.equal(ctx.history.find((n) => n.id === saved.entryId)?.text, null)
    assert.equal(ctx.entries.find((n) => n.id === copy.entryId)?.sha256, message.sha256)
    assert.equal((await save(p, message.contributionId, key)).status, 409)
    const live = await sql<{ state: string; sha256: string; body: string }>(
      `SELECT s.state, s.sha256, t.body FROM sophia.source_objects s JOIN sophia.source_texts t
        ON (t.project_id,t.source_id)=(s.project_id,s.id) WHERE s.project_id=$1 AND s.id=$2`,
      [p, message.sourceId],
    )
    assert.deepEqual(live, [
      { state: 'ready', sha256: message.sha256, body: 'Room words live independently of the saved reference.' },
    ])
    await act(p, message.contributionId, 'correct')
    assert.equal((await read(p)).history.find((n) => n.id === copy.entryId)?.text, null)
  })
})
