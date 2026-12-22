import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadRuntimeUnit, RUNTIME_DIR } from '../../scripts/lib/common.mjs'
import { homeLayout } from '../../scripts/lib/profile.mjs'
import {
  launchPrivateResearchRuntime,
  measurePrivateResearchRuntime,
} from '../../apps/worker/src/creative-flow-research-run.ts'
import { stageRecordedProfile } from './recorded-profile.mjs'
import { admitResearch, researchFixture } from '../../apps/worker/src/creative-flow-research-fixture.ts'

const unit = loadRuntimeUnit()
const role = 'sophia-research-md-v1'
const route = 'creative-flow-research-model-v1'
const pgEntry = pathToFileURL(fileURLToPath(import.meta.resolve('pg')))
export const artifacts = existsSync(join(RUNTIME_DIR, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))

/** Local adapter for the trusted bootstrap contract. Only the provider boundary is deterministic. */
function fixtureBootstrap() {
  return String.raw`
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { once } from 'node:events'
import http from 'node:http'
import https from 'node:https'
import { setTimeout as pause } from 'node:timers/promises'
import pg from ${JSON.stringify(pgEntry.href)}

const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
export async function openPrivateResearchRuntime(identity, stop) {
  const { lease, unitId, service, trace, proceed, approval, selection, privateSenderUrl, scopedApiUrl, publish, failure } =
    json(new URL('./bootstrap.json', import.meta.url))
  assert.equal(identity.executorDigest, lease.policy.executorDigest)
  const privateSender = new pg.Pool({ connectionString: privateSenderUrl, max: 1 })
  const scopedApi = new pg.Pool({ connectionString: scopedApiUrl, max: 1 })
  const record = (phase) => appendFileSync(trace, phase + '\n')
  let turns = 0
  let inputs
  const passages = []
  let citations
  function providerResponse(bytes, authorization) {
    record('provider:' + createHash('sha256').update(bytes).digest('hex') + ':' + bytes.length)
    assert.equal(authorization, 'Bearer fictional-finch-fixture-token')
    const body = JSON.parse(bytes.toString('utf8'))
    assert.equal(body.model, lease.policy.model)
    assert.equal(body.service_tier, 'default')
    assert.equal(body.max_output_tokens, 64)
    assert.equal(body.tools.length, 4)
    const toolOutputs = body.input.filter(({ type }) => type === 'function_call_output')
    let name = 'research_report_blocker'
    let args = { reason: 'One-shot fictional fixture ends here.', remainingWork: 'Retain the cited question.' }
    if (publish) {
      if (turns === 0) {
        name = 'research_read_context'
        args = {}
      } else if (turns === 1) {
        const context = JSON.parse(toolOutputs.at(-1).output)
        assert.match(context.question, /fictional Finch handoff/i)
        assert.equal(context.inputs.length, publish === 'pair' ? 3 : 2)
        inputs = context.inputs.map(({ sourceId }) => sourceId)
        name = 'research_read_context'
        args = { sourceId: inputs[0] }
      } else if (turns <= inputs.length + 1) {
        const passage = toolOutputs.at(-1).output
        assert.ok(passage.includes(inputs[turns - 2]))
        passages.push(passage)
        if (turns <= inputs.length) {
          name = 'research_read_context'
          args = { sourceId: inputs[turns - 1] }
        } else {
          const facts = publish === 'pair'
            ? [
                [/shore analyst assigning/i, 'In A, shore assigns first'],
                [/requires vessel acknowledgement before shore assigns/i, 'In B, vessel acknowledgement precedes shore assignment'],
              ]
            : [[/shore team assigns first in option A/i, 'The shore team assigns first in option A']]
          citations = facts.map(([pattern]) => {
            const index = passages.findIndex((evidence) => pattern.test(evidence))
            assert.notEqual(index, -1)
            return inputs[index]
          })
          assert.equal(new Set(citations).size, facts.length)
          const findings = facts.map(([, fact], index) => fact + ' [' + (index + 1) + '](' + citations[index] + ').')
          const limit = publish === 'pair' ? 'The notes describe fictional workflows only.' : 'The note covers option A.'
          name = 'research_write_draft'
          args = { text: '# Fictional Finch handoff\n\n## Findings\n' + findings.join('\n\n') +
              '\n\n## Limitations\n' + limit + '\n', expectedSha256: null }
        }
      } else {
        assert.equal(turns, inputs.length + 2)
        const draft = JSON.parse(toolOutputs.at(-1).output)
        assert.match(draft.sha256, /^[0-9a-f]{64}$/)
        name = 'research_submit_result'
        args = { draftSha256: draft.sha256, title: 'Fictional Finch handoff',
          summary: publish === 'pair' ? 'The two workflows start with different roles.' : 'The shore team assigns first in option A.',
          resultSummary: publish === 'pair' ? 'The reviewed notes distinguish shore-first and vessel-first workflows.' : 'The reviewed note identifies the shore team.',
          limitations: [publish === 'pair' ? 'The notes describe fictional workflows only.' : 'The note covers option A.'], citations }
      }
    }
    turns++
    return {
      id: 'resp_cf_fictional_research' + (publish ? '_' + turns : ''),
      model: body.model, status: 'completed', service_tier: 'default',
      output: [{ type: 'function_call', status: 'completed', call_id: 'cf_fictional_' + turns,
        name, arguments: JSON.stringify(args) }],
      usage: { input_tokens: 321, output_tokens: 22, total_tokens: 343,
        input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 } },
    }
  }
  const provider = http.createServer((request, response) => {
    assert.equal(request.url, '/v1/responses')
    assert.equal(request.method, 'POST')
    const bytes = []
    request.on('data', (chunk) => bytes.push(chunk))
    request.on('end', () => {
      try {
        const result = providerResponse(Buffer.concat(bytes), request.headers.authorization)
        if (failure === 'lost-second' && turns === 2) {
          response.writeHead(200, { 'content-type': 'application/json' })
          response.write('{', () => response.destroy())
          return
        }
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result))
      } catch {
        response.writeHead(500).end()
      }
    })
  })
  provider.listen(0, '127.0.0.1')
  await once(provider, 'listening')
  const port = provider.address().port
  const originalRequest = https.request
  const originalNow = Date.now
  https.request = (options, receive) => {
    assert.equal(options.hostname, 'api.openai.com')
    assert.equal(options.servername, 'api.openai.com')
    assert.equal(options.port, 443)
    assert.equal(options.rejectUnauthorized, true)
    return http.request({
      hostname: '127.0.0.1', port, path: options.path, method: options.method,
      signal: options.signal, headers: options.headers, agent: false,
    }, receive)
  }
  return {
    service,
    policy: lease.policy,
    operation: () => existsSync(selection) ? json(selection) : undefined,
    openSender: () => ({
      privateSender, scopedApi, promotionalCutoff: '2027-01-09T23:00:00Z',
      lease: { ...lease, stop, policy: { ...lease.policy, ...json(approval) } },
      vault: {
        name: lease.vaultSource,
        async read(locator, signal) {
          record('vault-after-claim')
          while (!existsSync(proceed)) await pause(20, undefined, { signal })
          const { runtimeUnitId, expiresAt, ...pin } = locator
          assert.equal(runtimeUnitId, unitId)
          assert.equal(expiresAt, lease.expiresAt)
          if (failure === 'short-second' && turns === 1)
            Date.now = () => Date.parse(lease.expiresAt) - lease.policy.timeoutMs + 1
          return { ...pin, sourceName: lease.vaultSource, credential: 'fictional-finch-fixture-token' }
        },
      },
    }),
    close: () => {
      https.request = originalRequest
      Date.now = originalNow
      provider.closeAllConnections()
      return Promise.allSettled([
        privateSender.end(), scopedApi.end(), new Promise((resolve) => provider.close(resolve)),
      ])
    },
  }
}
`
}

/**
 * @template T
 * @param {() => Promise<T | false>} read
 * @param {string} description
 */
export async function until(read, description, timeoutMs = 14_000) {
  const deadline = performance.now() + timeoutMs
  while (performance.now() < deadline) {
    const result = await read()
    if (result) return result
    await pause(30)
  }
  throw new Error(description)
}

export async function installedFixture(t, root, drift = '', publish = false, failure = '') {
  root = realpathSync(root)
  const layout = homeLayout(root)
  stageRecordedProfile(unit, layout, { fixturePeerLinks: true })
  const modulePath = join(root, 'bootstrap.mjs')
  const bootstrap = join(root, 'bootstrap.json')
  writeFileSync(modulePath, fixtureBootstrap(), { mode: 0o600 })
  const { executorDigest } = measurePrivateResearchRuntime(root, modulePath)
  const world = await researchFixture(t, {
    installed: true,
    runtimeUnitId: unit.id,
    limits: { executorDigest, model: 'finch-fixture-snapshot', timeoutMs: 15_000 },
  })
  const trace = join(root, 'fixture-trace.txt')
  const proceed = join(root, 'vault-reviewed')
  const approval = join(root, 'meter-policy.sha256')
  const selection = join(root, 'admitted-operation.json')
  const expiresAt = new Date(Date.now() + 55_000).toISOString()
  const url = await world.listen()
  writeFileSync(
    bootstrap,
    JSON.stringify({
      unitId: unit.id,
      service: { baseUrl: url, token: world.token },
      trace,
      proceed,
      approval,
      selection,
      publish,
      failure,
      privateSenderUrl: world.privateSenderUrl,
      scopedApiUrl: world.scopedApiUrl,
      lease: {
        id: randomUUID(),
        runtimeUnitId: unit.id,
        expiresAt,
        vaultSource: 'fictional-finch-vault',
        policy: {
          ...world.policy,
          ...(drift === 'model' && { model: 'finch-unapproved-snapshot' }),
          ...(drift === 'rates' && { prices: { ...world.policy.prices, input: 1 } }),
          nativeResourceId: world.nativeResourceId,
        },
      },
    }),
    { mode: 0o600 },
  )
  const runtime = launchPrivateResearchRuntime({
    root,
    bootstrapPath: modulePath,
    expiresAt,
    expectedDigest: executorDigest,
  })
  const maxCalls = publish === 'pair' ? 6 : publish ? 5 : 1
  const selectOperation = ({ taskId, attemptId }) =>
    writeFileSync(selection, JSON.stringify({ taskId, attemptId, maxCalls }), { mode: 0o600 })
  const admit = () => admitResearch(world, true, selectOperation)
  return { world, runtime, trace, proceed, approval, admit, selectOperation }
}

/**
 * @param {Awaited<ReturnType<typeof researchFixture>>} world
 * @param {ReturnType<typeof launchPrivateResearchRuntime>} runtime
 */
export async function awaitReady({ owner, runtimeId }, runtime) {
  await until(async () => {
    const { rows } = await owner.query('SELECT roles,ready_state FROM sophia.runtime_instances WHERE id=$1', [
      runtimeId,
    ])
    const ready = /** @type {{ ready_state: string, roles: { id: string, route: string }[] } | undefined} */ (rows[0])
    if (ready?.ready_state !== 'ready') return false
    assert.deepEqual(
      ready.roles.map(({ id, route: selected }) => [id, selected]),
      [[role, route]],
    )
    return true
  }, 'Installed isolated Research did not become ready').catch(() => {
    const known = [
      'ERR_MODULE_NOT_FOUND',
      'failed to load',
      'does not provide an export',
      'Private Research runtime launch unavailable',
      'Private Research runtime channel unavailable',
      'Private Research bridge unavailable',
      'Private Research executor pin differs',
      'SyntaxError',
      'Error:',
      'RangeError',
      'ERR_INVALID_ARG_TYPE',
      'request failed',
      'startup failed',
    ]
    const startup = runtime.stderr()
    throw new Error(
      'Installed isolated Research did not become ready [' +
        known.filter((label) => startup.includes(label)).join(', ') +
        ']',
    )
  })
}

/**
 * @param {Awaited<ReturnType<typeof researchFixture>>} world
 * @param {Awaited<ReturnType<typeof admitResearch>>} attempt
 */
export async function readMeter(world, attempt) {
  const { rows } = await world.owner.query(
    `SELECT r.id,r.state,r.reserved_usd::text,r.settled_usd::text,r.usage,r.provider_request_id,
       (SELECT row_to_json(s) FROM sophia.creative_flow_research_sends s
        WHERE (s.project_id,s.reservation_id)=(t.project_id,r.id)) AS metering,
       (SELECT count(*)::int FROM sophia.creative_flow_research_sends s
        WHERE (s.project_id,s.task_id)=(t.project_id,t.job_id)) AS claims,
       (SELECT count(*)::int FROM sophia.runtime_receipts rr
        JOIN sophia.runtime_commands cmd ON (cmd.project_id,cmd.id)=(rr.project_id,rr.runtime_command_id)
        WHERE (cmd.project_id,cmd.attempt_id,rr.stage)=(t.project_id,$2,'delivered')) AS delivered,
       EXISTS(SELECT 1 FROM sophia.native_observations n
        JOIN sophia.execution_bindings b ON (b.project_id,b.id)=(n.project_id,n.binding_id)
        WHERE (b.project_id,b.attempt_id,n.type)=(t.project_id,$2,'turn/end')) AS ended
     FROM sophia.research_tasks t
     LEFT JOIN sophia.research_reservations r ON (r.project_id,r.allowance_id)=(t.project_id,t.allowance_id)
     WHERE (t.project_id,t.job_id)=($1,$3)`,
    [world.policy.projectId, attempt.attemptId, attempt.taskId],
  )
  return /** @type {{id: string, state: string, reserved_usd: string, settled_usd: string | null, provider_request_id: string | null, metering: { policy_sha256: string, request_sha256: string, request_bytes: number, input_cap: number, output_cap: number, metered_response: object | null }, usage: { model: string, outputTokens: number }, claims: number, delivered: number, ended: boolean}[]} */ (
    rows
  )
}

/**
 * @param {Awaited<ReturnType<typeof researchFixture>>} world
 * @param {string} taskId
 * @returns {Promise<import('../../packages/contracts/src/generated-types.ts').NativeTaskDetail>}
 */
export async function signedTask(world, taskId) {
  const reply = await world.read(`/api/v1/projects/${world.policy.projectId}/native-tasks/${taskId}`)
  assert.equal(reply.statusCode, 200, reply.body)
  return reply.json()
}
