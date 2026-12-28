// Local, scripted model only. One fresh installation and one private output directory per invocation.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { suite, unit } from './harness.mjs'
import { researchRouteOverlay, startMockResponses } from './mock-responses.mjs'
import { command } from './fixture-service.mjs'
import { designer, reviewer, proposal, SlideHost } from '../../renderers/web/deck/host.ts'
import { digest } from '../../renderers/web/deck/outline.ts'

const patch = readFileSync(new URL('../../packages/dsh-bundle/cordis.patch.yml', import.meta.url), 'utf8')
const model = {
  start: startMockResponses,
  overlay: (url) => researchRouteOverlay(patch, url),
  env: { OPENAI_RESEARCH_API_KEY: 'sk-local-slide-fixture' },
}
const { world, cleanup } = suite('sc1-slides', { model })
after(cleanup)
const route = 'research-sol-medium-v1'

test('installed author records the sole private outline and the host compiles it', async (t) => {
  const input = JSON.parse(readFileSync(process.env.SC1_INPUT, 'utf8'))
  const out = process.env.SC1_OUTPUT
  mkdirSync(out, { mode: 0o700 })
  const w = await world(t)
  await w.start()
  const roles = w.service.hellos[0].roles.filter((r) => [designer, reviewer].includes(r.id))
  assert.deepEqual(roles.map((r) => r.id).sort(), [designer, reviewer])
  const denied = w.send(
    command('create', { attemptId: 'att-no-route', runtimeUnitId: unit.id, role: designer, text: 'No route' }),
  )
  assert.equal((await w.service.waitForReceipt(denied.commandId)).stage, 'rejected')
  assert.equal(w.llm.requests.length, 0)
  const grant = {
    actor: 'owner',
    scope: digest(input.facts),
    audience: 'private',
    role: designer,
    attempt: w.attemptId,
    epoch: 1,
    remaining: 1,
    allowed: true,
  }
  const db = new SlideHost(join(out, 'local.sqlite'), () => grant)
  t.after(() => db.close())
  let job
  w.service.onDesign('design/record', (body) => {
    try {
      const snapshot = proposal(grant, body, input.facts)
      assert.throws(() => proposal({ ...grant, role: reviewer }, body, input.facts))
      job = { operation: body.callId, parent: '', input: snapshot }
      db.save(job)
      return { entries: 1, replayed: false }
    } catch (error) {
      console.error(error.message)
      return { status: 400, body: { error: 'invalid proposal' } }
    }
  })
  w.llm.script(
    { toolCall: { name: 'design_propose_slides', arguments: { outline: JSON.stringify(input.slides) } } },
    { text: 'Proposal recorded.' },
  )
  w.send(w.cmd('create', { role: designer, route, text: input.brief + '\n' + JSON.stringify(input.facts) }))
  await w.service.waitFor(() => w.turnEnds().length > 0, 60000, 'slide proposal')
  assert.equal(w.turnEnds()[0].data.reason.kind, 'completed')
  assert.equal(w.llm.requests.length, 2)
  const tools = w.llm.requests[0].body.tools.map((t) => t.name).sort()
  assert.deepEqual(tools, ['design_inspect_render', 'design_propose_slides'])
  assert.match(JSON.stringify(w.llm.requests[0].body.input), /Native workshop composition/)
  assert(job)
  const receipt = await db.produce(job)
  const bytes = db.read(job.operation, receipt.sha)
  writeFileSync(join(out, 'deck.pptx'), bytes, { flag: 'wx' })
  writeFileSync(
    join(out, 'receipt.json'),
    JSON.stringify(
      {
        receipt,
        roles,
        tools,
        mode: 'installed DSH, scripted loopback inference',
        input: digest(input),
        attempt: w.attemptId,
        ops: w.service.design.map((x) => x.op),
      },
      null,
      2,
    ),
  )
  console.log(receipt)
})
test('installed reviewer has exactly one read tool', async (t) => {
  const w = await world(t)
  await w.start()
  w.llm.script({ text: 'No render provided.' })
  w.send(w.cmd('create', { role: reviewer, route, text: 'Check scope.' }))
  await w.service.waitFor(() => w.turnEnds().length > 0, 60000, 'reviewer')
  assert.deepEqual(
    w.llm.requests[0].body.tools.map((t) => t.name),
    ['review_inspect_render'],
  )
})
