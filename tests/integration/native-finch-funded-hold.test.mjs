/// <reference lib="es2024.promise" />
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import https from 'node:https'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { createFundedFinchAuthoringRelay } from '../../apps/execution-host/src/creative-flow-finch-authoring-relay.mjs'
import { b1Tools, b2Tools } from '../../apps/worker/src/creative-flow-finch-tool-vectors.ts'
import {
  finchModel,
  finchPhase,
  finchProvider,
  finchSha,
  finchToolSchemaDigest,
} from '../../apps/worker/src/creative-flow-finch-wire.ts'

const digest = (token) => createHash('sha256').update(token).digest('hex')

/**
 * @param {import('node:test').TestContext} t
 * @param {import('../../apps/worker/src/creative-flow-finch-wire.ts').FinchPhase} phase
 * @param {ReturnType<typeof deterministicSender>['bind']} [sender]
 */
function fixture(t, phase, sender) {
  const projectId = randomUUID()
  const actorId = randomUUID()
  const conversationId = randomUUID()
  const resourceId = randomUUID()
  const bridgeId = randomUUID()
  const leaseId = randomUUID()
  const runtimeUnitId = 'isolated-finch'
  const [runtimeToken, runtimeCapability, senderCapability] = Array.from({ length: 3 }, () =>
    randomBytes(32).toString('base64url'),
  )
  const authorization = 'Bearer fictional-owner'
  const api = 'http://127.0.0.1:8001'
  const origin = 'http://127.0.0.1:8002'
  const scope = {
    projectId,
    actorId,
    conversationId,
    nativeResourceId: resourceId,
    runtimeUnitId,
    bundle: '@sophia/dsh-bundle@0.1.0',
    dshVersion: '0.2.0-rc.2',
    roles: [],
    payerResourceId: randomUUID(),
    executorDigest: 'a'.repeat(64),
    expiresAt: '2027-01-01T00:00:00.000Z',
    [phase]: { maxCalls: 2, maxOutputTokens: 64 },
  }
  const stop = new AbortController()
  t.after(() => stop.abort())
  const queue = []
  const polls = []
  let gateReads = 0
  t.mock.method(globalThis, 'fetch', (address, options) => {
    const url = new URL(address)
    assert.equal(url.origin, api)
    if (url.pathname === `/api/v1/projects/${projectId}/creative-flow-pilot`) {
      assert.equal(options.headers.authorization, authorization)
      gateReads++
      return Response.json({ projectId, actorId, conversationId })
    }
    assert.equal(options.headers.authorization, 'Bearer ' + runtimeToken)
    assert.equal(options.headers['x-sophia-bridge-instance'], bridgeId)
    switch (url.pathname) {
      case '/v1/runtime/hello':
        return Response.json({ projectId, leaseId, cursor: 0, bindings: [] })
      case '/v1/runtime/ready':
        return new Response(null, { status: 204 })
      case '/v1/runtime/commands': {
        const after = Number(url.searchParams.get('after'))
        polls.push(after)
        const commands = queue.filter(({ seq }) => seq > after)
        return Response.json({ commands, cursor: commands.at(-1)?.seq ?? after })
      }
      default:
        return assert.fail('Unexpected upstream route')
    }
  })
  const { openAttempt, verifyAttempt, wire } = sender?.(scope, bridgeId, runtimeToken, runtimeCapability) ?? {}
  const relay = createFundedFinchAuthoringRelay({
    api,
    origin,
    scope,
    runtimeToken,
    runtimeCapability,
    senderCapability,
    authorization,
    stop: stop.signal,
    waitForProcess: () => Promise.resolve(),
    startState: () => ({ scopeDigest: 'sha256:' + 'a'.repeat(64) }),
    verifyAttempt: verifyAttempt ?? (() => assert.fail('No dispatch expected')),
    openAttempt: openAttempt ?? (() => assert.fail('No dispatch expected')),
  })
  function call(url, body, capability = runtimeCapability, incomingBridge = bridgeId) {
    const request = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
      method: body === undefined ? 'GET' : 'POST',
      url,
      headers: {
        host: new URL(origin).host,
        authorization: 'Bearer ' + capability,
        'x-sophia-bridge-instance': incomingBridge,
        'x-sophia-runtime-unit': runtimeUnitId,
        'x-sophia-bridge-protocol': '1',
      },
      socket: {},
    })
    /** @type {PromiseWithResolvers<{ status: number, body: unknown }>} */
    const response = Promise.withResolvers()
    const reply = Object.assign(new EventEmitter(), {
      writeHead(status) {
        this.statusCode = status
        return this
      },
      end(bytes) {
        response.resolve({ status: this.statusCode, body: bytes?.length ? JSON.parse(bytes) : null })
      },
    })
    relay.handle(request, reply)
    return response.promise
  }
  const add = (command) => queue.push({ seq: queue.length + 1, command })
  const goalBinding = {
    projectId,
    goalId: randomUUID(),
    goalRevision: 1,
    attemptId: randomUUID(),
    resourceId,
    runtimeUnitId,
  }
  const makeCommand = (kind, authorityEpoch, payload = {}, overrides = {}) => ({
    schema: 'sophia.runtime-command.v1',
    commandId: randomUUID(),
    kind,
    payload,
    binding: { ...goalBinding, authorityEpoch, ...overrides },
    contextPacketId: null,
    expectedNativeSessionId: null,
  })
  return {
    add,
    command: makeCommand,
    polls,
    gateReads: () => gateReads,
    poll: (after, bridge) => call('/v1/runtime/commands?waitMs=1&after=' + after, undefined, runtimeCapability, bridge),
    async ready() {
      assert.equal(
        (
          await call('/v1/runtime/hello', {
            protocolVersion: 1,
            bundle: scope.bundle,
            dshVersion: scope.dshVersion,
            roles: scope.roles,
          })
        ).status,
        200,
      )
      assert.equal((await call('/v1/runtime/ready', { state: 'ready', unrecovered: [] })).status, 204)
      assert.deepEqual(relay.readinessEvidence(), { leaseId, bridgeInstanceId: bridgeId })
    },
    dispatch: (command) => call('/v1/finch-private/dispatch', wire(command), senderCapability),
    settle: (command, extra = {}) => {
      const { body: _body, ...binding } = wire(command)
      return call('/v1/finch-private/settle', { ...binding, outcome: 'uncertain', ...extra }, senderCapability)
    },
  }
}

/**
 * @param {import('node:test').TestContext} t
 * @param {import('../../apps/worker/src/creative-flow-finch-wire.ts').FinchPhase} phase
 */
function deterministicSender(t, phase) {
  /** @type {PromiseWithResolvers<{ signal: AbortSignal, reply: () => void }>} */
  const sent = Promise.withResolvers()
  const journal = []
  const outcomes = []
  const claims = []
  const authorizations = []
  const tools = phase === 'b1' ? b1Tools : b2Tools
  const body = JSON.stringify({
    model: finchModel,
    input: [{ role: 'developer', content: 'Use only fictional Finch sources.' }],
    tools,
    reasoning: { effort: 'medium' },
    store: false,
    stream: false,
    parallel_tool_calls: false,
    service_tier: 'default',
    max_output_tokens: 64,
  })
  /** @param {{ hostname: string, path: string, signal: AbortSignal }} options
      @param {(response: Readable) => void} receive */
  function fakeHttpsRequest(options, receive) {
    assert.equal(options.hostname, 'api.openai.com')
    assert.equal(options.path, '/v1/responses')
    return Object.assign(new EventEmitter(), {
      end(bytes) {
        assert.equal(bytes, body)
        const reply = () =>
          receive(
            Object.assign(
              Readable.from([
                Buffer.from(
                  JSON.stringify({
                    id: 'resp_FictionalHold',
                    model: finchModel,
                    service_tier: 'default',
                    status: 'completed',
                    output: [
                      {
                        type: 'function_call',
                        status: 'completed',
                        name: 'interactive_read_input',
                        call_id: 'fc_fixture',
                        arguments: '{}',
                      },
                    ],
                    usage: {
                      input_tokens: 32,
                      output_tokens: 8,
                      total_tokens: 40,
                      input_tokens_details: { cached_tokens: 0, cache_write_tokens: 32 },
                    },
                  }),
                ),
              ]),
              { statusCode: 200, complete: true, headers: { 'content-type': 'application/json' } },
            ),
          )
        sent.resolve({ signal: options.signal, reply })
      },
    })
  }
  const dial = t.mock.method(https, 'request', fakeHttpsRequest)
  return {
    sent: sent.promise,
    dial,
    journal,
    claims,
    authorizations,
    outcomes,
    bind: (scope, bridgeInstanceId, runtimeToken, runtimeCapability) => {
      const payer = {
        approvalRef: randomUUID(),
        payerAccountId: randomUUID(),
        ownerId: scope.actorId,
        vaultRef: randomUUID(),
        providerOrg: 'org_fictional',
        providerProject: 'proj_fictional',
      }
      const processStop = new AbortController().signal
      const runtimeHash = digest(runtimeToken)
      const childHash = digest(runtimeCapability)
      /** @type {Map<string, import('../../apps/worker/src/creative-flow-finch-wire.ts').FundedFinchDispatchRequest>} */
      const calls = new Map()
      function wire(command) {
        if (!calls.has(command.commandId)) {
          calls.set(command.commandId, {
            tokenSha256: childHash,
            runtimeUnitId: scope.runtimeUnitId,
            bridgeInstanceId,
            executorDigest: scope.executorDigest,
            projectId: scope.projectId,
            nativeResourceId: scope.nativeResourceId,
            payerResourceId: scope.payerResourceId,
            attemptId: command.binding.attemptId,
            nativeSessionId: 'sophia-' + command.binding.attemptId,
            commandId: command.commandId,
            authorityEpoch: command.binding.authorityEpoch,
            stage: 'prototype',
            phase,
            routeId: finchPhase[phase].routeId,
            revisionBindingSha256: command.payload.interactiveRevisionBindingSha256 ?? null,
            provider: finchProvider,
            model: finchModel,
            expiresAt: scope.expiresAt,
            callId: 'llm-' + randomUUID(),
            ordinal: 1,
            maxCalls: 2,
            nativeReservationId: randomUUID(),
            requestSha256: finchSha(body),
            inputBound: 16_896,
            maxOutputTokens: 64,
            boundMicros: 42_880,
            body,
          })
        }
        return calls.get(command.commandId)
      }
      const approvalFor = (command) => {
        const {
          body: _body,
          stage: _stage,
          routeId: _route,
          provider: _provider,
          model: _model,
          callId: _call,
          ordinal: _ordinal,
          nativeReservationId: _reservation,
          requestSha256: _request,
          inputBound: _bound,
          boundMicros: _cost,
          ...attempt
        } = wire(command)
        return {
          ...attempt,
          tokenSha256: runtimeHash,
          ...payer,
          bundleSha256: 'b'.repeat(64),
          toolSchemaSha256: finchToolSchemaDigest(tools),
          senderLogin: 'fixture_finch',
          senderRoleOid: 123,
          maxInputBytes: 16_384,
          framingTokens: 512,
          timeoutMs: 2000,
          stop: processStop,
        }
      }
      const nativeGrantId = randomUUID()
      return {
        wire,
        verifyAttempt: ({ command }) => {
          const approval = approvalFor(command)
          return Promise.resolve({
            scope: approval,
            actorId: scope.actorId,
            nativeGrantId,
            delivered: true,
            stop: processStop,
            payerAccountId: payer.payerAccountId,
            approvalRef: payer.approvalRef,
            bundleSha256: approval.bundleSha256,
            toolSchemaSha256: approval.toolSchemaSha256,
            host: {
              proofSha256: 'a'.repeat(64),
              stop: processStop,
              expiresAt: scope.expiresAt,
              verifiedAt: new Date().toISOString(),
            },
          })
        },
        openAttempt: ({ command }) => {
          const approval = approvalFor(command)
          const {
            tokenSha256,
            runtimeUnitId,
            bridgeInstanceId: boundBridgeId,
            body: requestBody,
            ...binding
          } = wire(command)
          assert.equal(tokenSha256, childHash)
          const auth = [Buffer.from(runtimeHash, 'hex'), runtimeUnitId, boundBridgeId]
          const request = JSON.stringify({ ...binding, requestBytes: Buffer.byteLength(requestBody) })
          const identity = {
            callId: binding.callId,
            nativeReservationId: binding.nativeReservationId,
            requestSha256: binding.requestSha256,
          }
          const claimId = randomUUID()
          const client = {
            release() {},
            /** @param {string} sql */
            query(sql, args) {
              if (sql.includes('LEFT JOIN pg_proc')) return Promise.resolve({ rows: [{ ready: true }] })
              if (sql.includes('SELECT sophia.claim_creative_flow_finch_send(')) {
                assert.deepEqual(args, [...auth, request])
                claims.push(identity)
                return Promise.resolve({
                  rows: [
                    {
                      result: {
                        ...identity,
                        ...payer,
                        claimId,
                        operationId: randomUUID(),
                        taskId: randomUUID(),
                        projectId: scope.projectId,
                        payerResourceId: scope.payerResourceId,
                        expiresAt: scope.expiresAt,
                        boundMicros: binding.boundMicros,
                      },
                    },
                  ],
                })
              }
              if (sql.includes('SELECT sophia.authorize_creative_flow_finch_send(')) {
                assert.deepEqual(args, [...auth, claimId, request])
                authorizations.push(claimId)
                return Promise.resolve({ rows: [{ ready: true }] })
              }
              if (sql.includes('SELECT sophia.record_creative_flow_finch_outcome(')) {
                assert.deepEqual(args, [
                  claimId,
                  JSON.stringify({ outcome: 'uncertain', requestSha256: binding.requestSha256 }),
                ])
                const result = { ...identity, outcome: 'uncertain' }
                outcomes.push(result)
                return Promise.resolve({ rows: [{ result }] })
              }
              assert.match(sql, /^(BEGIN|COMMIT|ROLLBACK|SELECT set_config)/u)
              return Promise.resolve({ rows: [] })
            },
          }
          return Promise.resolve({
            nativeGrantId,
            hostProofSha256: 'a'.repeat(64),
            session: {
              approval,
              privateSender: { connect: () => Promise.resolve(client) },
              vaultSource: 'fictional',
              vault: {
                name: 'fictional',
                /** @param {Record<string, unknown>} vaultRequest */
                read: (vaultRequest) =>
                  Promise.resolve({ ...vaultRequest, sourceName: 'fictional', credential: 'fixture-only' }),
              },
              journal: {
                write: (entry) => {
                  journal.push(entry)
                  return Promise.resolve(true)
                },
              },
            },
          })
        },
      }
    },
  }
}

for (const phase of ['b1', 'b2'])
  test(
    `funded ${phase} relay forwards Hold and Stop and retains the original uncertainty`,
    {
      timeout: 5000,
    },
    async (t) => {
      t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-21T00:00:00.000Z') })
      const sender = deterministicSender(t, phase)
      const f = fixture(t, phase, sender.bind)
      await f.ready()
      const route = finchPhase[phase].routeId
      const create = f.command('create', 1, {
        role: 'sophia-' + route,
        route,
        ...(phase === 'b2' ? { interactiveRevisionBindingSha256: 'c'.repeat(64) } : {}),
      })
      const hold = f.command('hold', 2)
      const stop = f.command('stop', 3)
      f.add(create)
      const initial = await f.poll(0)
      assert.deepEqual(initial, { status: 200, body: { cursor: 1, commands: [{ seq: 1, command: create }] } })
      const pending = f.dispatch(create)
      const attempt = await Promise.race([
        sender.sent,
        pending.then(({ status }) => assert.fail('Early dispatch status ' + status)),
      ])
      assert.equal(attempt.signal.aborted, false)

      f.add(hold)
      const held = await f.poll(initial.body.cursor)
      assert.equal(held.status, 200, 'the queued Hold must not block the poll cursor')
      assert.deepEqual(held, { status: 200, body: { cursor: 2, commands: [{ seq: 2, command: hold }] } })
      assert.equal(attempt.signal.aborted, true, 'Hold must fence the send before acknowledging poll')
      attempt.reply()
      assert.equal((await pending).status, 403)
      assert.equal((await f.dispatch(create)).status, 403, 'a held attempt cannot start another send')
      assert.equal(
        (
          await f.settle(create, {
            outcome: 'settled',
            providerRequestId: 'resp_FictionalHold',
            costMicros: 4,
            usage: { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 32, outputTokens: 8, totalTokens: 40 },
          })
        ).status,
        403,
        'a late reply cannot settle as delivered',
      )
      assert.equal((await f.settle(create, { nativeReservationId: randomUUID() })).status, 403)
      const uncertainty = await f.settle(create)
      assert.equal(uncertainty.status, 200)
      assert.deepEqual(sender.claims, [
        {
          callId: uncertainty.body.callId,
          nativeReservationId: uncertainty.body.nativeReservationId,
          requestSha256: uncertainty.body.requestSha256,
        },
      ])
      assert.deepEqual(sender.outcomes, [{ ...sender.claims[0], outcome: 'uncertain' }])
      assert.equal(sender.journal.length, 1)
      assert.equal(sender.journal[0].observed, undefined)
      assert.equal(sender.authorizations.length, 1)
      assert.equal(f.gateReads(), 2)

      f.add(stop)
      assert.deepEqual(await f.poll(initial.body.cursor), {
        status: 200,
        body: {
          cursor: 3,
          commands: [
            { seq: 2, command: hold },
            { seq: 3, command: stop },
          ],
        },
      })
      const stopped = await f.poll(held.body.cursor)
      assert.deepEqual(stopped, { status: 200, body: { cursor: 3, commands: [{ seq: 3, command: stop }] } })
      assert.deepEqual(await f.poll(stopped.body.cursor), { status: 200, body: { cursor: 3, commands: [] } })
      assert.equal((await f.dispatch(create)).status, 403)
      assert.deepEqual(await f.settle(create), uncertainty)
      assert.equal(sender.outcomes.length, 1)
      assert.equal(sender.dial.mock.callCount(), 1)
      assert.deepEqual(f.polls, [0, 1, 1, 2, 3])
      const next = f.command('create', 1, create.payload, { attemptId: randomUUID(), goalId: randomUUID() })
      f.add(next)
      assert.deepEqual(await f.poll(stopped.body.cursor), {
        status: 200,
        body: { cursor: 4, commands: [{ seq: 4, command: next }] },
      })
      assert.equal((await f.dispatch(create)).status, 403, 'a new admitted attempt does not reopen the held one')
      assert.equal(sender.dial.mock.callCount(), 1)
    },
  )

test('funded Hold retains the bridge and scope checks and denies generic Resume', async (t) => {
  const f = fixture(t, 'b1')
  await f.ready()
  assert.equal((await f.poll(0, randomUUID())).status, 403)
  assert.deepEqual(f.polls, [])
  for (const [field, value] of [
    ['projectId', randomUUID()],
    ['resourceId', randomUUID()],
    ['runtimeUnitId', 'other'],
  ]) {
    f.add(f.command('hold', 2, {}, { [field]: value }))
    assert.equal((await f.poll(f.polls.length)).status, 403)
  }
  f.add(f.command('resume', 3))
  assert.equal((await f.poll(3)).status, 403)
})

test('the deterministic reply is accepted when the original attempt remains active', { timeout: 5000 }, async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-21T00:00:00.000Z') })
  const sender = deterministicSender(t, 'b1')
  const f = fixture(t, 'b1', sender.bind)
  await f.ready()
  const create = f.command('create', 1, { role: 'sophia-native-interactive-v1', route: 'native-interactive-v1' })
  f.add(create)
  assert.equal((await f.poll(0)).status, 200)
  const pending = f.dispatch(create)
  const attempt = await Promise.race([
    sender.sent,
    pending.then(({ status }) => assert.fail('Early dispatch status ' + status)),
  ])
  assert.equal(attempt.signal.aborted, false)
  attempt.reply()
  const result = await pending
  assert.equal(result.status, 200)
  assert.equal(result.body.response.id, 'resp_FictionalHold')
})
