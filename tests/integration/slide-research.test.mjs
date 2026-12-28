import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SlideHost, designer, reviewer } from '../../renderers/web/deck/host.ts'
import { projection } from '../../renderers/web/deck/continuation.ts'
import { inspect } from '../support/slide-observer.mjs'

const kit = process.env.SC1_KIT
const native = process.env.SC1_NATIVE_REQUIRED === '1'
// Without the external kit exercise a fixed authorization stub, never assert policy parity.
const policy = kit
  ? (await import(join(kit, 'shared/continuation.mjs'))).decide
  : () => ({ work: 'reserve', focus: 'fix', attention: 'none' })
function setup() {
  const file = join(mkdtempSync(join(tmpdir(), 'slide-research-')), 'deck.sqlite')
  const goal = {
    revision: 3,
    request: {
      brief: 'Compare groups in six slides',
      conditions: {},
      styleReferences: [],
      facts: {
        source: 'example',
        headers: ['Group', 'Count'],
        rows: [
          { id: 'one', cells: ['A', 1] },
          { id: 'two', cells: ['B', 2] },
        ],
        series: 1,
        maximum: 5,
      },
    },
  }
  const good = ['cover', 'figure', 'figure', 'figure', 'data', 'close'].map((kind, i) => ({
    id: 'slide-' + i,
    kind,
    title: 'Compare ' + i,
    lead: 'Which group?',
    notes: 'Check {two:1}',
    ...(kind === 'data' ? {} : { art: [['legend', 'label', 30, 30, 300, 65, 'teal', 'Group', 20]] }),
  }))
  const bad = structuredClone(good)
  bad[1].notes = 'a'.repeat(851)
  const grant = {
    scope: 'local',
    actor: 'a',
    audience: 'private',
    role: designer,
    attempt: 'trial',
    epoch: 1,
    remaining: 2,
    allowed: true,
  }
  const ports = { currentGoal: () => goal, policy, inspect }
  const open = () => new SlideHost(file, () => grant, ports)
  const host = open()
  return { host, open, goal, grant, ports, bad, good }
}

test('isolate the measured defect, park mixed evidence or a clean proposal', () => {
  for (const kind of ['over', 'mixed', 'clean', 'expanded']) {
    const { host, bad, good, goal } = setup()
    if (kind === 'mixed') bad[2].art[0][2] = 2000
    if (kind === 'expanded') {
      goal.request.facts.rows[1].cells[0] = 'A longer name'
      bad[1].notes = 'a'.repeat(840) + '{two:0}'
    }
    const pages = kind === 'clean' ? good : bad
    const claim = host.openResearch('fix', '', pages)
    if (kind === 'over' || kind === 'expanded') {
      assert.equal(claim.next, 'revise-flagged-notes-only')
      assert.equal(claim.evidence[0].page, 2)
      assert.equal(claim.evidence[0].expanded, kind === 'over' ? 851 : 853)
    } else {
      assert.equal(host.status('fix').state, 'parked')
      assert.throws(() => host.reserveResearch('fix'))
      assert.throws(() => host.openResearch('again', '', pages), /already investigated/)
      if (kit) assert.equal(projection(host, 'fix', policy).work, 'blocked')
    }
    host.close()
  }
})
test('policy denial and ordinary render cannot bypass reservation, restart and stale authority', async () => {
  const { host, open, goal, bad, good, grant, ports } = setup()
  host.openResearch('fix', '', bad)
  assert.throws(
    () =>
      host.dispatch({ operation: 'fix', parent: '', input: { facts: goal.request.facts, slides: good, offsets: {} } }),
    /research/,
  )
  ports.policy = () => ({ work: 'queued', focus: 'fix' })
  assert.throws(() => host.reserveResearch('fix'), /policy/)
  ports.policy = policy
  host.control('fix', 'hold')
  assert.throws(() => host.reserveResearch('fix'))
  host.control('fix', 'resume')
  const { ticket } = host.reserveResearch('fix')
  host.close()
  const restored = open()
  assert.equal(restored.status('fix').wake, 'reconcile')
  assert.throws(() => restored.reserveResearch('fix'))
  grant.epoch++
  await assert.rejects(restored.completeResearch('fix', ticket, good))
  grant.epoch--
  goal.request.facts.rows[0].cells[1] = 3
  await assert.rejects(restored.completeResearch('fix', ticket, good), /stale/)
  assert.equal(restored.status('fix').sha, null)
  restored.close()
})
test('a change outside the selected fields spends the sole revision without an effect', async () => {
  const { host, bad, good } = setup()
  host.openResearch('fix', '', bad)
  const { ticket } = host.reserveResearch('fix')
  good[0].title = 'Other'
  await host.completeResearch('fix', ticket, good)
  assert.equal(host.status('fix').state, 'parked')
  await assert.rejects(host.completeResearch('fix', ticket, good))
  assert.throws(() => host.packet('fix'))
  host.close()
})
for (const action of ['hold', 'stop', 'revision', 'revoked']) {
  test('late render cannot apply after ' + action, { skip: !native }, async () => {
    const { host, bad, good, goal, grant } = setup()
    host.openResearch('fix', '', bad)
    const { ticket } = host.reserveResearch('fix')
    const late = host.completeResearch('fix', ticket, good)
    if (action === 'revision') goal.revision++
    else if (action === 'revoked') grant.allowed = false
    else host.control('fix', action)
    await assert.rejects(late)
    grant.allowed = true
    if (action === 'hold') {
      host.control('fix', 'resume')
      assert.equal(host.status('fix').state, 'parked')
    }
    if (action === 'stop') assert.throws(() => host.control('fix', 'resume'))
    assert.equal(host.status('fix').sha, null)
    assert.throws(() => host.packet('fix'))
    host.close()
  })
}
test('a differing workbook blocks the packet even with a genuine render', { skip: !native }, async () => {
  const { host, bad, good, ports } = setup()
  let observed = false
  ports.inspect = (bytes) => {
    const report = inspect(bytes)
    observed = true
    report.workbook[1][1]++
    return report
  }
  host.openResearch('fix', '', bad)
  const { ticket } = host.reserveResearch('fix')
  await host.completeResearch('fix', ticket, good)
  assert(observed)
  assert.equal(host.status('fix').state, 'parked')
  assert.equal(host.status('fix').sha, null)
  assert.throws(() => host.packet('fix'))
  host.close()
})
test(
  'SC1 return to owner once, retained proof survives restart, no duplicate or reviewer write',
  { skip: !kit || !native },
  async () => {
    const { host, open, bad, good, goal, grant } = setup()
    host.openResearch('fix', '', bad)
    const { ticket } = host.reserveResearch('fix')
    await assert.rejects(host.completeResearch('fix', 'other', good))
    const pending = host.completeResearch('fix', ticket, good)
    await assert.rejects(host.completeResearch('fix', ticket, good), /duplicate/)
    const packet = await pending
    assert.deepEqual(packet?.decision, { work: 'human', focus: 'slides', attention: 'decision' })
    assert.equal(packet.accepted, false)
    host.close()
    const next = open()
    await assert.rejects(next.completeResearch('fix', ticket, good))
    assert.deepEqual(next.packet('fix'), packet)
    grant.role = reviewer
    grant.candidate = packet.result.sha
    assert(next.read('fix', grant.candidate).length > 0)
    assert.throws(() => next.reserveResearch('fix'))
    grant.role = designer
    goal.revision++
    assert.throws(() => next.packet('fix'))
    assert.equal(projection(next, 'fix', policy).work, 'fence')
    next.close()
  },
)
