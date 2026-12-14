import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ControlBridge, costOfUsage, estimateCallUsd, RouteRefused } from '../../packages/dsh-bundle/dist/control-bridge.js'
import { wire } from '../../packages/dsh-bundle/dist/runtime-wire.generated.js'

const complete = { inputTokens: 321, outputTokens: 22, totalTokens: 343 }
const cases = [
  ['ordinary usage', complete, 0.000862],
  ['fully cache-written input', { ...complete, inputTokens: 0, cacheWriteTokens: 321 }, 0.001023],
  ['fully cached input', { ...complete, inputTokens: 0, cacheReadTokens: 321 }, 0.000253],
  ['measured overrun above the funding ceiling', { inputTokens: 1, outputTokens: 16_000_000, totalTokens: 16_000_001 }, 160.000002],
  ['missing output normalized to zero', { ...complete, outputTokens: 0 }],
  ['zero output with consistent total', { ...complete, outputTokens: 0, totalTokens: 321 }],
  ['zero input with consistent total', { ...complete, inputTokens: 0, totalTokens: 22 }],
  ['missing total', { ...complete, totalTokens: undefined }],
  ['inconsistent total', { ...complete, totalTokens: 342 }],
  ['impossible cache count', { ...complete, inputTokens: 0, cacheReadTokens: 322 }],
  ['negative cache with consistent total', { ...complete, inputTokens: 322, cacheWriteTokens: -1 }],
  ['fractional output with consistent total', { ...complete, inputTokens: 320.5, outputTokens: 22.5 }],
  ['unsafe sum', { inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 1, totalTokens: Number.MAX_SAFE_INTEGER + 1 }],
  ['charge above the wire ceiling', { inputTokens: 1, outputTokens: 100_000_000, totalTokens: 100_000_001 }, undefined, '1000000002'],
]
const attempt = { attemptId: 'attempt', sessionId: 'native-session', fence: 'active', epoch: 1 }
const options = { sessionId: 'native-session', messages: [] }
const route = { provider: 'openai-research', model: 'gpt-6.1-sol', maxTokens: 16000 }
const prices = { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }
const reservationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

test('model pricing sums decimal rates exactly and rounds the total up once', () => {
  assert.equal(costOfUsage({ inputTokens: 1, outputTokens: 3 }, { ...prices, input: 0.7, output: 0.1 }), 0.000001)
  assert.equal(costOfUsage({ inputTokens: 1, outputTokens: 3 }, { ...prices, input: 0.7, output: 1e-8 }), 0.000001)
  assert.equal(costOfUsage({ inputTokens: 100, outputTokens: 0 }, { ...prices, input: 0.14 }), 0.000014)
  assert.equal(costOfUsage({ inputTokens: 0, outputTokens: 1 }, { ...prices, output: 0.00001 }), 0.000001)
  assert.equal(costOfUsage({ inputTokens: 0, outputTokens: 1 }, { ...prices, output: 0 }), 0)
  assert.equal(costOfUsage({ inputTokens: 0, outputTokens: 100_000_000 }, prices), 1000)
  assert.equal(estimateCallUsd({ ...options, system: 'abc' }, prices, 1), 0.000023)
  assert.equal(estimateCallUsd(options, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, 1), 0.000001)
  assert.throws(() => estimateCallUsd(options, { ...prices, output: 1000 }, 1_000_000), RouteRefused)
})

for (const [meter, operation] of [['metered', 'research'], ['meteredDesign', 'design']]) {
  test(`${operation} settles only complete usage`, async () => {
    for (const [name, usage, costUsd, unsettledCostMicros] of cases) {
      const observed = []
      const logs = []
      const bridge = Object.assign(Object.create(ControlBridge.prototype), {
        stopping: new AbortController(),
        settings: { log: (line) => logs.push(line) },
        journal: { append: () => {} },
        transport: {
          [`${operation}Reserve`]: async (body) => {
            assert.equal(wire.ResearchReserveRequest(body), true)
            assert.equal(body.amountUsd, 0.160013)
            observed.push('reserve')
            return { reservationId, state: 'reserved', kind: 'model', purpose: 'call', amountUsd: body.amountUsd, target: null }
          },
          [`${operation}Settle`]: async (body) => {
            assert.equal(wire.ResearchSettleRequest(body), true)
            observed.push(body)
          },
        },
      })
      const next = async function* () {
        observed.push('dispatch')
        yield { type: 'usage', usage }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
      const chunks = await Array.fromAsync(bridge[meter](attempt, { ...options, system: 'abc' }, route, prices, next))
      assert.deepEqual(chunks.map((chunk) => chunk.type), ['usage', 'finish'], name)
      assert.equal(observed.length, 3, name)
      assert.deepEqual(observed.slice(0, 2), ['reserve', 'dispatch'], name)
      const settlement = observed[2]
      assert.equal(settlement.reservationId, reservationId, name)
      if (costUsd === undefined) {
        assert.equal(settlement.outcome, 'uncertain', name)
        assert.equal('costUsd' in settlement, false, name)
        if (unsettledCostMicros === undefined) assert.equal('usage' in settlement, false, name)
        else assert.equal(settlement.usage.unsettledCostMicros, unsettledCostMicros, name)
      } else {
        assert.equal(settlement.outcome, 'settled', name)
        assert.equal(settlement.costUsd, costUsd, name)
      }
      assert.equal(logs.length, unsettledCostMicros === undefined ? 0 : 1, name)
    }
  })

  test(`${operation} refuses an estimate above the accounting request limit`, async () => {
    const observed = []
    const bridge = Object.assign(Object.create(ControlBridge.prototype), {
      stopping: new AbortController(),
      settings: { log: assert.fail },
      journal: { append: (_session, type) => observed.push(type) },
      transport: {
        [`${operation}Reserve`]: async () => { observed.push('reserve') },
        [`${operation}Settle`]: async () => { observed.push('settle') },
      },
    })
    const next = () => { observed.push('dispatch'); return [] }
    const stream = bridge[meter](attempt, options, { ...route, maxTokens: 1_000_000 }, { ...prices, output: 1000 }, next)
    await assert.rejects(Array.fromAsync(stream), (error) => error instanceof RouteRefused && /exceeds the model accounting request limit/.test(error.message))
    assert.deepEqual(observed, ['sophia/spend-refused'])
  })
}
