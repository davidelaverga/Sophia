import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { researchGateway } from './creative-flow-research-gateway.ts'
import { orderResearchRequests, superviseResearchReadiness } from './creative-flow-research-readiness.ts'

test(
  'a concurrent Research reserve waits for the upstream command poll, and polling resumes for Stop',
  {
    timeout: 8000,
  },
  async () => {
    const projectId = randomUUID()
    const attemptId = randomUUID()
    const taskId = randomUUID()
    const runtimeUnit = 'fictional-research-ordering'
    const generation = randomUUID()
    const token = randomBytes(32).toString('base64url')
    const active = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const arrivals: string[] = []
    const upstream = createServer((request, reply) => {
      const handle = async () => {
        request.resume()
        assert.equal(request.headers.authorization, 'Bearer ' + token)
        const path = request.url
        if (path === '/v1/runtime/hello') {
          reply.end(JSON.stringify({ projectId, bindings: [] }))
        } else if (path === '/v1/runtime/ready') {
          reply.writeHead(204).end()
        } else if (path === '/v1/runtime/research/context') {
          reply.writeHead(403).end()
        } else if (path === '/v1/runtime/commands?after=0&waitMs=100') {
          arrivals.push('poll')
          active.resolve()
          await release.promise
          arrivals.push('poll finished')
          reply.end(JSON.stringify({ commands: [], cursor: 0 }))
        } else if (path === '/v1/runtime/research/reserve') {
          arrivals.push('reserve')
          reply.end(JSON.stringify({ reservationId: randomUUID() }))
        } else if (path === '/v1/runtime/commands?after=1&waitMs=100') {
          arrivals.push('stop poll')
          reply.end(
            JSON.stringify({ commands: [{ seq: 2, command: { kind: 'stop', binding: { attemptId } } }], cursor: 2 }),
          )
        } else {
          reply.writeHead(404).end()
        }
      }
      void handle().catch(() => reply.writeHead(500).end())
    })
    upstream.listen(0, '127.0.0.1')
    await once(upstream, 'listening')
    const address = upstream.address()
    assert.ok(address && typeof address !== 'string')
    const supervisor = superviseResearchReadiness(runtimeUnit)
    const channel = await researchGateway(
      { baseUrl: 'http://127.0.0.1:' + address.port, token },
      projectId,
      () => ({ taskId, attemptId, maxCalls: 1 }),
      {
        stop: AbortSignal.timeout(6000),
        finished() {},
        fencePaidWork() {},
        readiness: supervisor.channel,
        order: orderResearchRequests(),
        failed: () => assert.fail('Unexpected failure of the private runtime relay'),
      },
    )
    const call = (path: string, body?: object) =>
      fetch(channel.service.baseUrl + '/v1/runtime/' + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: 'Bearer ' + token,
          'x-sophia-runtime-unit': runtimeUnit,
          'x-sophia-bridge-instance': generation,
          'x-sophia-bridge-protocol': '1',
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(4500),
      })
    try {
      assert.equal((await call('hello', {})).status, 200)
      assert.equal((await call('ready', { state: 'ready' })).status, 204)
      assert.equal((await call('research/context', { attemptId })).status, 403)
      const poll = call('commands?after=0&waitMs=100')
      await active.promise
      const reserve = call('research/reserve', { attemptId })
      await pause(120)
      release.resolve()
      const results = await Promise.all([poll, reserve])
      assert.deepEqual(
        results.map(({ status }) => status),
        [200, 200],
      )
      assert.deepEqual(arrivals, ['poll', 'poll finished', 'reserve'])
      const stop = await call('commands?after=1&waitMs=100')
      assert.equal(stop.status, 200)
      assert.deepEqual(await stop.json(), {
        commands: [{ seq: 2, command: { kind: 'stop', binding: { attemptId } } }],
        cursor: 2,
      })
      assert.equal(await supervisor.close(), 'retired')
    } finally {
      release.resolve()
      await channel.close()
      await supervisor.close()
      upstream.closeAllConnections()
      await new Promise<void>((resolve) => upstream.close(() => resolve()))
    }
  },
)

test('a published Research run admits only checked cleanup before normal exit', { timeout: 8000 }, async () => {
  const projectId = randomUUID()
  const attemptId = randomUUID()
  const taskId = randomUUID()
  const stopId = randomUUID()
  const sessionId = `sophia-${attemptId}`
  const token = randomBytes(32).toString('base64url')
  const generation = randomUUID()
  const runtimeUnit = 'fictional-research-completion'
  const publication = Promise.withResolvers<void>()
  const publish = Promise.withResolvers<void>()
  const finished = Promise.withResolvers<void>()
  const paths: string[] = []
  let paidFences = 0
  let exits = 0
  let stopStatus = 403
  const stopCommand = { commandId: stopId, kind: 'stop', binding: { attemptId } }
  const upstream = createServer((request, reply) => {
    const handle = async () => {
      request.resume()
      const path = request.url ?? ''
      paths.push(path)
      if (path === '/v1/runtime/hello') return reply.end(JSON.stringify({ projectId, bindings: [] }))
      if (path === '/v1/runtime/research/submit') {
        publication.resolve()
        await publish.promise
        return reply.end(JSON.stringify({ taskId, outcome: 'published' }))
      }
      if (path === '/v1/runtime/commands?after=0&waitMs=100')
        return reply.end(
          JSON.stringify({ commands: [{ seq: 1, command: { ...stopCommand, kind: 'create' } }], cursor: 1 }),
        )
      if (path === '/v1/runtime/commands?after=1&waitMs=100')
        return reply.end(JSON.stringify({ commands: [{ seq: 2, command: stopCommand }], cursor: 2 }))
      if (path === '/v1/runtime/receipts') return reply.writeHead(stopStatus).end()
      return reply.writeHead(204).end()
    }
    void handle().catch(() => reply.writeHead(500).end())
  })
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  const address = upstream.address()
  assert.ok(address && typeof address !== 'string')
  const supervisor = superviseResearchReadiness(runtimeUnit)
  const channel = await researchGateway(
    { baseUrl: 'http://127.0.0.1:' + address.port, token },
    projectId,
    () => ({ taskId, attemptId, maxCalls: 1 }),
    {
      stop: AbortSignal.timeout(6000),
      finished() {
        exits++
        finished.resolve()
      },
      fencePaidWork: () => {
        paidFences++
      },
      readiness: supervisor.channel,
      order: orderResearchRequests(),
      failed: () => assert.fail('Unexpected failure of the private runtime relay'),
    },
  )
  const call = (path: string, body?: object) =>
    fetch(channel.service.baseUrl + '/v1/runtime/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        authorization: 'Bearer ' + token,
        'x-sophia-runtime-unit': runtimeUnit,
        'x-sophia-bridge-instance': generation,
        'x-sophia-bridge-protocol': '1',
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(4000),
    })
  const receipt = { commandId: stopId, attemptId, nativeSessionId: sessionId, stage: 'checked' }
  try {
    assert.equal((await call('hello', {})).status, 200)
    assert.equal((await call('ready', { state: 'ready' })).status, 204)
    const submit = call('research/submit', { attemptId, nativeSessionId: sessionId })
    await publication.promise
    const lateReserve = call('research/reserve', { attemptId })
    publish.resolve()
    assert.equal((await submit).status, 200)
    assert.equal(paidFences, 1)
    assert.equal((await lateReserve).status, 403)
    assert.equal((await call('research/draft', { attemptId })).status, 403)
    assert.equal((await call('research/submit', { attemptId, nativeSessionId: sessionId })).status, 403)
    assert.equal(
      (await call('observations', { observations: [{ attemptId, nativeSessionId: sessionId, type: 'turn/end' }] }))
        .status,
      204,
    )
    assert.equal((await call('commands?after=0&waitMs=100')).status, 403)
    stopStatus = 204
    assert.equal((await call('receipts', { receipts: [receipt] })).status, 204)
    assert.equal((await call('commands?after=1&waitMs=100')).status, 200)
    assert.equal((await call('receipts', { receipts: [{ ...receipt, nativeSessionId: 'wrong-session' }] })).status, 204)
    assert.equal((await call('receipts', { receipts: [{ ...receipt, stage: 'outcome_unknown' }] })).status, 204)
    stopStatus = 503
    assert.equal((await call('receipts', { receipts: [receipt] })).status, 503)
    await pause(20)
    assert.equal(exits, 0)
    stopStatus = 204
    assert.equal((await call('receipts', { receipts: [receipt] })).status, 204)
    await Promise.race([finished.promise, pause(750)])
    assert.equal(exits, 1)
    assert.equal(paths.filter((path) => path.startsWith('/v1/runtime/research/')).length, 1)
    assert.equal(await supervisor.close(), 'retired')
  } finally {
    publish.resolve()
    await channel.close()
    await supervisor.close()
    upstream.closeAllConnections()
    await new Promise<void>((resolve) => upstream.close(() => resolve()))
  }
})
