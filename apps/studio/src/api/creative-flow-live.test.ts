import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CreativeFlowLiveResourceView } from '@sophia/contracts'
import { liveWorkEnabled } from '../app/native-resources.ts'
import { sendConversationMessage } from './conversations.ts'
import { renewTokensWith } from './renew.ts'
import { eligibleLiveSelection, LiveAskRefusal, sendLiveAsk } from './creative-flow-live.ts'

const scope = {
  token: 'fictional bearer for this isolated transport test',
  subject: 'f1f10000-0000-4000-8000-000000000001',
  projectId: 'f1f10000-0000-4000-8000-000000000002',
}
const selection = {
  projectId: scope.projectId,
  resourceId: 'f1f10000-0000-4000-8000-000000000003',
  selectionRevision: '1:2',
}
const thread = 'f1f10000-0000-4000-8000-000000000004'
const question = 'What does fictional Finch acknowledge?'
const view: CreativeFlowLiveResourceView = {
  mode: 'live',
  projectId: scope.projectId,
  connectedResourceId: selection.resourceId,
  selectionRevision: selection.selectionRevision,
  resources: [
    {
      resourceId: selection.resourceId,
      organization: 'org-finch',
      providerProject: 'proj-finch',
      provider: 'openai',
      model: 'gpt-6-luna',
      payer: 'Finch fictional account',
      allowedTools: [],
      status: 'eligible',
      fundingEvidence: 'verified_no_cash',
      expiresAt: '2099-12-01T10:00:00Z',
      capMicros: 3000,
    },
  ],
}

test('live Work needs its own build flag and exclusive deployed-style composition', () => {
  const on = { VITE_SOPHIA_CREATIVE_FLOW_LIVE_WORK: '1' }
  assert.equal(liveWorkEnabled(undefined, true), false)
  assert.equal(liveWorkEnabled(on, false), false)
  assert.equal(liveWorkEnabled(on, true), true)
  for (const conflict of [
    { DEV: true },
    { VITE_SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-v1' },
    { VITE_SOPHIA_CREATIVE_FLOW_RESOURCE_SIMULATION: '1' },
    { VITE_SOPHIA_CREATIVE_FLOW_ASK_SIMULATION: '1' },
  ])
    assert.equal(liveWorkEnabled({ ...on, ...conflict }, true), false)
})

test('only a currently eligible connected live binding with verified terms can be sent', () => {
  assert.deepEqual(eligibleLiveSelection(view, Date.UTC(2026, 11, 14)), selection)
  assert.equal(eligibleLiveSelection(view, Date.parse('2099-12-01T10:00:00Z')), null)
  for (const changed of [{ status: 'revoked' }, { fundingEvidence: 'unknown' }, { capMicros: null }] as const) {
    const [resource] = view.resources
    assert.ok(resource)
    assert.equal(eligibleLiveSelection({ ...view, resources: [{ ...resource, ...changed }] }), null)
  }
})

test('live Ask refuses stale or other-project preflight without a POST or fallback', async (t) => {
  let response = { ...view, selectionRevision: '1:3' }
  const fetcher = t.mock.method(globalThis, 'fetch', () => Promise.resolve(Response.json(response)))
  await assert.rejects(sendLiveAsk(scope, thread, 'same-key', { text: question, selection }), {
    code: 'stale_revision',
  })
  response = { ...view, projectId: thread }
  await assert.rejects(sendLiveAsk(scope, thread, 'same-key', { text: question, selection }), {
    code: 'projection_unavailable',
  })
  await assert.rejects(
    sendConversationMessage(scope.token, thread, 'same-key', {
      text: question,
      askSophia: true,
      liveSelection: selection,
    }),
    { code: 'invalid_state' },
  )
  assert.equal(fetcher.mock.callCount(), 2)
})

test('a refused explicit live Ask uses the exact key and binding, with no ordinary dispatch', async (t) => {
  const calls: { url: string; method: string | undefined; body: BodyInit | null | undefined; key: string | null }[] = []
  t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => {
    const key = new Headers(init?.headers).get('idempotency-key')
    calls.push({ url, method: init?.method, body: init?.body, key })
    return Promise.resolve(
      init?.method === 'GET'
        ? Response.json(view)
        : Response.json(
            { code: 'invalid_state', retry: 'never', message: 'private canary', requestId: 'finite-request' },
            { status: 409 },
          ),
    )
  })
  await assert.rejects(
    sendLiveAsk(scope, thread, 'same-key', { text: question, selection }),
    (error: unknown) =>
      error instanceof LiveAskRefusal && error.status === 409 && !error.message.includes('private canary'),
  )
  assert.deepEqual(calls, [
    {
      url: `/api/v1/projects/${scope.projectId}/creative-flow-live-resources`,
      method: 'GET',
      body: undefined,
      key: null,
    },
    {
      url: `/api/v1/conversations/${thread}/creative-flow-live-ask`,
      method: 'POST',
      key: 'same-key',
      body: JSON.stringify({ text: question, resourceId: selection.resourceId, selectionRevision: '1:2' }),
    },
  ])
})

test('recovery sends the saved intent once without consulting the current binding', async (t) => {
  const fetcher = t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => {
    assert.equal(url, `/api/v1/conversations/${thread}/creative-flow-live-ask`)
    assert.equal(init?.method, 'POST')
    assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${scope.token}`)
    assert.equal(new Headers(init?.headers).get('idempotency-key'), 'same-key')
    assert.equal(
      init?.body,
      JSON.stringify({ text: question, resourceId: selection.resourceId, selectionRevision: '1:2' }),
    )
    return Promise.resolve(new Response('Temporarily unavailable', { status: 404 }))
  })

  await assert.rejects(sendLiveAsk(scope, thread, 'same-key', { text: question, selection, held: true }), {
    code: 'http_404',
    unstructuredHttp: true,
  })
  assert.equal(fetcher.mock.callCount(), 1)
})

test('recovery sends nothing outside the saved project or after the conversation was left', async (t) => {
  const fetcher = t.mock.method(globalThis, 'fetch')
  const aborted = AbortSignal.abort()
  for (const previous of [{ selection: { ...selection, projectId: thread } }, { selection, signal: aborted }]) {
    await assert.rejects(sendLiveAsk(scope, thread, 'same-key', { text: question, ...previous, held: true }), {
      code: 'projection_unavailable',
    })
  }
  assert.equal(fetcher.mock.callCount(), 0)
})

test('a late eligible binding cannot dispatch when the initiating grant is lost', async (t) => {
  const delayed = Promise.withResolvers<Response>()
  const fetcher = t.mock.method(globalThis, 'fetch', () => delayed.promise)
  let current = true
  const pending = sendLiveAsk(scope, thread, 'unused-key', {
    text: question,
    selection,
    mayDispatch: () => current,
  })
  assert.equal(fetcher.mock.callCount(), 1)
  current = false
  delayed.resolve(Response.json(view))
  await assert.rejects(pending, { code: 'invalid_state', retry: 'never' })
  assert.equal(fetcher.mock.callCount(), 1)
})

test('an authorization renewal cannot resend an Ask under a lost grant', async (t) => {
  const renewal = Promise.withResolvers<string>()
  const started = Promise.withResolvers<void>()
  renewTokensWith(() => {
    started.resolve()
    return renewal.promise
  })
  t.after(() => renewTokensWith(null))
  const fetcher = t.mock.method(globalThis, 'fetch', (_url: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(init?.method === 'GET' ? Response.json(view) : new Response(null, { status: 401 })),
  )
  let current = true
  const pending = sendLiveAsk(scope, thread, 'original-key', {
    text: question,
    selection,
    mayDispatch: () => current,
  })
  await started.promise
  current = false
  renewal.resolve('fictional renewed token')
  await assert.rejects(pending, { status: 401 })
  assert.equal(fetcher.mock.callCount(), 2)
})

test('a refused recovery cannot settle an earlier unanswered Ask', async (t) => {
  const fetcher = t.mock.method(globalThis, 'fetch', () => Promise.resolve(new Response(null, { status: 403 })))
  await assert.rejects(sendLiveAsk(scope, thread, 'original-key', { text: question, selection, held: true }), {
    code: 'projection_unavailable',
  })
  assert.equal(fetcher.mock.callCount(), 1)
})

test('a structured pilot-disabled 404 cannot settle an earlier Ask, but is definitive for a fresh Ask', async (t) => {
  const fetcher = t.mock.method(globalThis, 'fetch', (_url: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(
      init?.method === 'GET'
        ? Response.json(view)
        : Response.json(
            {
              code: 'not_found',
              message: 'Creative Flow pilot unavailable',
              retry: 'never',
              requestId: '00000000-0000-4000-8000-000000000317',
            },
            { status: 404 },
          ),
    ),
  )
  await assert.rejects(sendLiveAsk(scope, thread, 'original-key', { text: question, selection, held: true }), {
    code: 'projection_unavailable',
  })
  await assert.rejects(sendLiveAsk(scope, thread, 'fresh-key', { text: question, selection }), {
    status: 404,
    code: 'not_found',
    retry: 'never',
  })
  assert.equal(fetcher.mock.callCount(), 3)
})
