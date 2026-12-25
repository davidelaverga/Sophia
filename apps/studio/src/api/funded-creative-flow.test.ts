import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { LocalWorkResearchReceipt, SourcedExploreDirection, SourcedExplorePair } from '@sophia/contracts'
import { oneUseResearchEnabled, researchExploreEnabled } from '../app/native-resources.ts'
import { matchesSourcedSession, sourcedSelection, sourcedVersions } from '../features/explore/sourced-selection.ts'
import type { ExploreVersion } from './managed-explore.ts'
import { renewTokensWith } from './renew.ts'
import { readSourcedPair } from './sourced-explore.ts'
import { readWorkResearchReceipt, startWorkResearch } from './work-research.ts'

const id = (n: number) => `f1f10000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { projectId: id(1), conversationId: id(2), me: id(3), token: 'fictional', funded: true }
const request = { briefDecisionId: id(4), question: 'Where does fictional Finch hand work back?' }
const key = id(5)
const receipt: LocalWorkResearchReceipt = {
  scope: { conversationId: scope.conversationId, briefDecisionId: request.briefDecisionId },
  message: {
    id: id(6),
    seq: 1,
    author: 'member',
    actorId: scope.me,
    name: 'Fictional Finch owner',
    text: request.question,
    at: '2026-12-14T12:00:00Z',
    withdrawn: null,
    ask: null,
    replyTo: null,
  },
  input: { id: id(7), interactionContract: 'automatic_v1', contractVersion: 1, state: 'recorded', effect: 'none' },
  task: {
    projectId: scope.projectId,
    taskId: id(8),
    commandId: id(9),
    goalId: id(10),
    attemptId: id(11),
    kind: 'research',
    stage: 'admitted',
    cursor: '1',
    goalRevision: 1,
    authorityEpoch: 1,
    contextSourceId: id(12),
  },
}

test('the signed Research and Explore build switch defaults off and excludes simulation', () => {
  const on = { VITE_SOPHIA_CREATIVE_FLOW_RESEARCH_EXPLORE: '1' }
  assert.equal(researchExploreEnabled(undefined), false)
  assert.equal(researchExploreEnabled({ VITE_SOPHIA_CREATIVE_FLOW_LIVE_WORK: '1' }), false)
  assert.equal(researchExploreEnabled(on), true)
  for (const conflict of [
    { VITE_SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-v1' },
    { VITE_SOPHIA_CREATIVE_FLOW_RESOURCE_SIMULATION: '1' },
    { VITE_SOPHIA_CREATIVE_FLOW_ASK_SIMULATION: '1' },
  ])
    assert.equal(researchExploreEnabled({ ...on, ...conflict }), false)
})

test('one-use Research is off unless explicitly enabled in signed Research', () => {
  const research = { VITE_SOPHIA_CREATIVE_FLOW_RESEARCH_EXPLORE: '1' }
  const oneUse = { VITE_SOPHIA_CREATIVE_FLOW_RESEARCH_ONE_USE: '1' }
  assert.equal(oneUseResearchEnabled(undefined), false)
  assert.equal(oneUseResearchEnabled(research), false)
  assert.equal(oneUseResearchEnabled(oneUse), false)
  assert.equal(oneUseResearchEnabled({ ...research, ...oneUse }), true)
  assert.equal(oneUseResearchEnabled({ ...research, ...oneUse, VITE_SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-v1' }), false)
})

test('the original Research receipt uses one scoped GET and keeps the key out of the URL', async (t) => {
  const saved = { attemptId: receipt.task.attemptId, taskId: receipt.task.taskId }
  const fetcher = t.mock.method(globalThis, 'fetch', (path: string, init?: RequestInit) => {
    assert.equal(
      path,
      `/api/v1/conversations/${scope.conversationId}/research/qualified/receipt?briefDecisionId=${request.briefDecisionId}`,
    )
    assert.equal(init?.method, 'GET')
    assert.equal(init?.body, undefined)
    assert.equal(init?.cache, 'no-store')
    assert.equal(init?.redirect, 'error')
    const headers = new Headers(init?.headers)
    assert.equal(headers.get('authorization'), 'Bearer fictional')
    assert.equal(headers.get('idempotency-key'), key)
    return Promise.resolve(Response.json(saved, { headers: { 'cache-control': 'private, no-store' } }))
  })
  assert.deepEqual(
    await readWorkResearchReceipt(scope.token, scope.conversationId, request.briefDecisionId, key),
    saved,
  )
  assert.equal(fetcher.mock.callCount(), 1)
  assert.equal(await readWorkResearchReceipt(scope.token, scope.conversationId, request.briefDecisionId, 'wrong'), null)
  assert.equal(fetcher.mock.callCount(), 1)
})

test('denied, unqualified or malformed receipt reads never supply a task link or fall back to a writer', async (t) => {
  const saved = { attemptId: receipt.task.attemptId, taskId: receipt.task.taskId }
  const headers = { 'cache-control': 'private, no-store' }
  const closed = [
    new Response(null, { status: 401 }),
    new Response(null, { status: 403 }),
    new Response(null, { status: 404 }),
    Response.json(saved, { status: 202, headers }),
    Response.json(saved, { headers: { 'cache-control': 'no-store' } }),
    Response.json({ ...saved, key }, { headers }),
    Response.json({ ...saved, attemptId: 'wrong' }, { headers }),
    Response.json({ taskId: saved.taskId }, { headers }),
  ]
  const fetcher = t.mock.method(globalThis, 'fetch', (_path: string, init?: RequestInit) => {
    assert.equal(init?.method, 'GET')
    const reply = closed.shift()
    assert.ok(reply)
    return Promise.resolve(reply)
  })
  const cases = closed.length
  for (let n = 0; n < cases; n++)
    assert.equal(await readWorkResearchReceipt(scope.token, scope.conversationId, request.briefDecisionId, key), null)
  assert.equal(fetcher.mock.callCount(), cases)
})

test('funded Research sends the exact Brief and key, binds the receipt, and keeps denials on the same route', async (t) => {
  let answer = Response.json(receipt, { status: 202 })
  const fetcher = t.mock.method(globalThis, 'fetch', (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    assert.equal(path, `/api/v1/conversations/${scope.conversationId}/research/qualified`)
    assert.equal(init?.method, 'POST')
    assert.equal(headers.get('authorization'), 'Bearer fictional')
    assert.equal(headers.get('idempotency-key'), key)
    assert.equal(init?.body, JSON.stringify(request))
    return Promise.resolve(answer)
  })
  assert.deepEqual(await startWorkResearch(scope, key, request), receipt)
  answer = Response.json({ ...receipt, scope: { ...receipt.scope, briefDecisionId: id(13) } }, { status: 202 })
  await assert.rejects(startWorkResearch(scope, key, request), {
    code: 'contract_violation',
    retry: 'same_admission_key',
  })
  answer = Response.json(
    { code: 'forbidden', message: 'Research is unavailable here.', requestId: id(25), retry: 'never' },
    { status: 403 },
  )
  await assert.rejects(startWorkResearch(scope, key, request), { code: 'forbidden', retry: 'never' })
  assert.equal(fetcher.mock.callCount(), 3)
})

test('a funded Research 401 never renews or resends, including during explicit recovery', async (t) => {
  const renewal = t.mock.fn(() => Promise.resolve('renewed'))
  renewTokensWith(renewal)
  t.after(() => renewTokensWith(null))
  const fetcher = t.mock.method(globalThis, 'fetch', (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    assert.equal(path, `/api/v1/conversations/${scope.conversationId}/research/qualified`)
    assert.equal(init?.method, 'POST')
    assert.equal(headers.get('idempotency-key'), key)
    assert.equal(init?.body, JSON.stringify(request))
    return Promise.resolve(
      headers.get('authorization') === 'Bearer renewed'
        ? Response.json(receipt, { status: 202 })
        : Response.json(
            { code: 'actor_context_required', message: 'Fixture refusal', requestId: id(25), retry: 'reauthorize' },
            { status: 401 },
          ),
    )
  })
  await assert.rejects(startWorkResearch(scope, key, request), { status: 401, retry: 'reauthorize' })
  assert.equal(fetcher.mock.callCount(), 1)
  await assert.rejects(startWorkResearch(scope, key, request, { recovery: true }), {
    status: 401,
    retry: 'same_admission_key',
  })
  assert.equal(fetcher.mock.callCount(), 2)
  assert.equal(renewal.mock.callCount(), 0)
  assert.deepEqual(await startWorkResearch({ ...scope, token: 'renewed' }, key, request, { recovery: true }), receipt)
  assert.equal(fetcher.mock.callCount(), 3)
})

test('ordinary Research still renews a refused bearer and reuses the original key', async (t) => {
  const renewal = t.mock.fn(() => Promise.resolve('renewed'))
  renewTokensWith(renewal)
  t.after(() => renewTokensWith(null))
  const sent: (string | null)[] = []
  t.mock.method(globalThis, 'fetch', (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    assert.equal(path, `/api/v1/conversations/${scope.conversationId}/research`)
    assert.equal(init?.method, 'POST')
    assert.equal(headers.get('idempotency-key'), key)
    assert.equal(init?.body, JSON.stringify(request))
    sent.push(headers.get('authorization'))
    return Promise.resolve(
      sent.length === 1 ? new Response(null, { status: 401 }) : Response.json(receipt, { status: 202 }),
    )
  })
  assert.deepEqual(await startWorkResearch({ ...scope, funded: false }, key, request), receipt)
  assert.deepEqual(sent, ['Bearer fictional', 'Bearer renewed'])
  assert.equal(renewal.mock.callCount(), 1)
})

test('only funded Research recovery retains the key when access or receipt lookup is unavailable', async (t) => {
  const refusals = [
    { status: 401, code: 'actor_context_required', retry: 'reauthorize' },
    { status: 403, code: 'forbidden', retry: 'never' },
    { status: 404, code: 'not_found', retry: 'never' },
    { status: 404, code: 'http_404', retry: 'never' },
    { status: 422, code: 'not_found', retry: 'never' },
    { status: 503, code: 'native_capability_unavailable', retry: 'never' },
    { status: 503, code: 'unavailable', retry: 'safe_read' },
  ] as const
  let response = new Response(null, { status: 403 })
  const fetcher = t.mock.method(globalThis, 'fetch', () => Promise.resolve(response.clone()))
  for (const { status, code, retry } of refusals) {
    response =
      code === 'http_404'
        ? new Response('No route', { status })
        : Response.json({ code, message: 'Fixture refusal', retry, requestId: id(25) }, { status })
    await assert.rejects(startWorkResearch(scope, key, request, { recovery: true }), {
      status,
      code,
      retry: 'same_admission_key',
    })
    await assert.rejects(startWorkResearch(scope, key, request), { status, code, retry })
    await assert.rejects(startWorkResearch({ ...scope, funded: false }, key, request, { recovery: true }), {
      status,
      code,
      retry,
    })
  }
  assert.equal(fetcher.mock.callCount(), refusals.length * 3)
})

test('definitive funded Research replay refusals keep their original handling', async (t) => {
  let response = new Response(null, { status: 409 })
  t.mock.method(globalThis, 'fetch', () => Promise.resolve(response.clone()))
  for (const [status, code] of [
    [409, 'idempotency_conflict'],
    [422, 'invalid_request'],
  ] as const) {
    response = Response.json({ code, message: 'Fixture refusal', retry: 'never', requestId: id(25) }, { status })
    await assert.rejects(startWorkResearch(scope, key, request, { recovery: true }), { status, code, retry: 'never' })
  }
})

const hash = 'a'.repeat(64)
const research = { taskId: receipt.task.taskId, artifactId: id(14), versionId: id(15), sourceId: id(16), sha256: hash }
const preview = { versionId: id(17), number: 2, parentVersionId: id(18), entrySha256: hash, manifestSha256: hash }
const a: SourcedExploreDirection = {
  id: id(19),
  revision: 3,
  label: 'Shore leads',
  firstActor: 'Shore',
  nextStep: 'Assign',
  rationale: 'Shore can assign the handoff.',
  tradeoff: 'Shore must be available.',
  steps: [
    { id: 'shore', label: 'Assign', lane: 'shore' },
    { id: 'vessel', label: 'Accept', lane: 'vessel' },
  ],
  edges: [{ from: 'shore', to: 'vessel' }],
  research,
  preview,
}
const pair: SourcedExplorePair = {
  projectId: scope.projectId,
  sessionId: id(20),
  sessionRevision: 7,
  selectedDirectionId: null,
  brief: {
    decisionId: request.briefDecisionId,
    decisionRevision: 1,
    missionRevision: 2,
    sourceId: id(21),
    sha256: hash,
    sourceDigest: hash,
  },
  directions: [a, { ...a, id: id(22), label: 'Vessel leads', preview: null }],
}

test('the signed pair reader keeps the saved Research reference and fails closed on denial or a mismatch', async (t) => {
  let answer = Response.json(pair)
  const signal = new AbortController().signal
  t.mock.method(globalThis, 'fetch', (path: string, init?: RequestInit) => {
    assert.equal(path, `/api/v1/projects/${scope.projectId}/explore/sessions/${pair.sessionId}/sourced-pair`)
    assert.equal(init?.method, 'GET')
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer fictional')
    return Promise.resolve(answer)
  })
  assert.deepEqual(await readSourcedPair(scope, pair.sessionId, signal), pair)
  answer = Response.json({ ...pair, projectId: id(23) })
  await assert.rejects(readSourcedPair(scope, pair.sessionId, signal), { code: 'contract_violation' })
  answer = Response.json(
    { code: 'not_found', message: 'Sourced Explore pair not found', requestId: id(25), retry: 'never' },
    { status: 404 },
  )
  await assert.rejects(readSourcedPair(scope, pair.sessionId, signal), { status: 404, retry: 'never' })
})

test('reloading a signed native pair preserves the exact citation on each direction', async (t) => {
  const [first, second] = pair.directions
  assert.ok(first && second)
  const retained = {
    ...pair,
    selectedDirectionId: second.id,
    directions: [
      { ...first, research: { ...first.research, citationSourceId: id(26) } },
      { ...second, research: { ...second.research, citationSourceId: id(27) } },
    ],
  }
  const fetcher = t.mock.method(globalThis, 'fetch', () => Promise.resolve(Response.json(retained)))
  const read = () => readSourcedPair(scope, pair.sessionId, new AbortController().signal)
  assert.deepEqual(await read(), retained)
  assert.deepEqual(await read(), retained)
  assert.equal(fetcher.mock.callCount(), 2)
})

test('selection and preview use only the exact revisions in the sourced pair', () => {
  const session = {
    id: pair.sessionId,
    revision: pair.sessionRevision,
    selectedDirectionId: null,
    directions: pair.directions.map((direction) => ({
      ...direction,
      steps: [...direction.steps],
      edges: [...direction.edges],
    })),
  }
  assert.ok(matchesSourcedSession(pair, session))
  assert.equal(matchesSourcedSession(pair, { ...session, revision: 8 }), false)
  assert.deepEqual(sourcedSelection(pair, a.id), {
    type: 'select',
    body: { directionId: a.id, expectedDirectionRevision: 3, expectedSessionRevision: 7 },
  })
  assert.equal(sourcedSelection({ ...pair, selectedDirectionId: a.id }, a.id), null)
  const exact: ExploreVersion = {
    id: preview.versionId,
    number: preview.number,
    parentVersionId: preview.parentVersionId,
    directionId: a.id,
    entrySha256: preview.entrySha256,
    manifestSha256: preview.manifestSha256,
    changeSummary: 'Saved review',
    acceptanceCriteria: [],
    mockReplacements: [],
  }
  assert.deepEqual(sourcedVersions(pair, [{ ...exact, entrySha256: 'b'.repeat(64) }]), [])
  assert.deepEqual(sourcedVersions(pair, [exact, { ...exact, id: id(24), number: 3 }]), [exact])
})
