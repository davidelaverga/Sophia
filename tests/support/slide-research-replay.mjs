// Private offline inputs only. No provider, session or installed runtime required.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { designer, SlideHost } from '../../renderers/web/deck/host.ts'
import { evaluate, projection } from '../../renderers/web/deck/continuation.ts'
import { digest } from '../../renderers/web/deck/outline.ts'
import { inspect } from './slide-observer.mjs'

const [directory, brief, rejected, revised, live] = process.argv.slice(2)
const kit = process.env.SC1_KIT
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const write = (name, value) =>
  writeFileSync(join(directory, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
const { sharedDigest, files } = read(join(kit, 'manifest.json'))
for (const [file, sha] of Object.entries(files)) assert.equal(digest(readFileSync(join(kit, file))), sha)
const { decide } = await import(join(kit, 'shared/continuation.mjs'))
const observations = read(join(kit, 'shared/vectors.json')).map(({ id, input }) => {
  try {
    return { id, observed: evaluate(decide, input) }
  } catch {
    return { id, observed: { reject: true } }
  }
})
write('observations.json', observations)

const goal = { revision: 1, request: read(brief) }
const grant = {
  scope: 'local-replay',
  actor: 'host',
  role: designer,
  attempt: 'one',
  audience: 'local',
  epoch: 1,
  remaining: 1,
  allowed: true,
}
// Check the workshop measurements independently of the supplied rows and the model text.
function workshop(bytes) {
  const report = inspect(bytes)
  const c = goal.request.conditions
  assert.equal(report.pages.length, 6)
  assert.equal(report.table.length, goal.request.facts.rows.length + 1)
  for (const [mass, draft, gap, dense] of report.table.slice(1)) {
    const depth = (rho) => (100 * Number(mass)) / (rho * c.waterplaneM2)
    assert.equal(Number(draft), depth(c.freshKgPerM3))
    assert.equal(Number(gap), c.rimHeightCm - Number(draft))
    assert.equal(dense, depth(c.denserKgPerM3).toFixed(2))
    assert(report.pages.some((p) => p.notes.includes(dense)))
  }
  assert.equal(c.freshWaterRimLimitKg, (c.waterplaneM2 * c.rimHeightCm * c.freshKgPerM3) / 100)
  assert(report.pages.some((p) => /predict/i.test(p.title + ' ' + p.lead)))
  assert(report.pages.some((p) => /stability/i.test(p.notes) && /seaworthiness/i.test(p.notes)))
  return report
}
const ports = { currentGoal: () => goal, policy: decide, inspect: workshop }
const open = () => new SlideHost(join(directory, 'private.sqlite'), () => grant, ports)
const operation = 'native-revision'
const host = open()
const original = read(rejected)
const claim = host.openResearch(operation, '', original)
const reserved = host.reserveResearch(operation)
assert.deepEqual(reserved.claim, claim)
host.close()
const recovered = open()
const pending = projection(recovered, operation, decide)
assert.equal(pending.work, 'reconcile')
// First access to the recorded response follows the durable choice and restart.
const pages = read(revised)
const packet = await recovered.completeResearch(operation, reserved.ticket, pages)
assert(packet, 'no independent result')
await assert.rejects(recovered.completeResearch(operation, reserved.ticket, pages))
recovered.close()
const check = open()
assert.deepEqual(check.packet(operation), packet)
const file = check.read(operation, packet.result.sha)
const originalFile = readFileSync(live)
const replayObservation = workshop(file)
const liveObservation = workshop(originalFile)
assert.deepEqual({ ...replayObservation, sha: liveObservation.sha }, liveObservation)
check.close()

const other = new SlideHost(':memory:', () => ({ ...grant, scope: 'counterexample' }), ports)
const mixed = structuredClone(original)
mixed[0].art[0][2] = 2000
const counter = other.openResearch(operation, '', mixed)
const alternate = projection(other, operation, decide)
assert.equal(alternate.work, 'blocked')
assert.throws(() => other.reserveResearch(operation))
other.close()
write('trace.json', {
  mode: 'local host replay of two recorded designer outputs, no live role selection',
  policy: {
    source: 'SC1 reference only',
    sharedDigest,
    module: files['shared/continuation.mjs'],
    vectors: observations.length,
  },
  source: {
    brief: digest(readFileSync(brief)),
    original: digest(readFileSync(rejected)),
    revision: digest(readFileSync(revised)),
    live: liveObservation.sha,
  },
  events: [
    { event: 'claim.objection', claim },
    { event: 'operation.reserved', decision: reserved.decision },
    { event: 'restart', pending },
    {
      event: 'revision.checked',
      lengths: claim.evidence.map((e) => ({ page: e.page, notes: pages[e.page - 1].notes.length })),
      duplicate: 'rejected',
      sameLiveObservations: true,
      method: 'ZIP, XML, linked workbook, recomputed drafts, freeboard and rim, prediction and limit terms in text',
    },
    { event: 'decision.required', packet },
  ],
  counterexample: {
    change: 'extra out-of-bounds shape',
    objection: counter.objection,
    next: counter.next,
    decision: alternate,
  },
})
console.log(JSON.stringify(packet))
