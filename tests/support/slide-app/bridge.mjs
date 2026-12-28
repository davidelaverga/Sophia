import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { suite, unit } from '../harness.mjs'
import { researchRouteOverlay, startMockResponses } from '../mock-responses.mjs'
import { designer, proposal } from '../../../renderers/web/deck/host.ts'
import { digest } from '../../../renderers/web/deck/outline.ts'
import { replay } from './standin.mjs'
const route = 'research-sol-medium-v1'
export function installed(provider = null) {
  const patch = read('packages/dsh-bundle/cordis.patch.yml', 'utf8')
  const { world, cleanup } = suite('sc1-local-work', {
    model: {
      start: provider?.start ?? startMockResponses,
      overlay: (url) => researchRouteOverlay(patch, url),
      env: { OPENAI_RESEARCH_API_KEY: provider?.access ?? 'local-simulation-only' },
    },
  })
  const events = []
  async function delegate(grant, request) {
    let close
    const w = await world({ after: (fn) => (close = fn) })
    try {
      await w.start()
      const role = w.service.hellos[0].roles.find((r) => r.id === designer)
      assert(role?.presetDigest)
      const task = provider ? provider.bind(w, request, role.presetDigest) : JSON.stringify(request)
      let recorded
      w.service.onDesign('design/record', (body) => {
        assert(!recorded)
        recorded = proposal({ ...grant, attempt: w.attemptId }, body, request.facts)
        return { entries: 1, replayed: false }
      })
      const outline = provider ? null : replay(request)
      if (!provider)
        w.llm.script({ toolCall: { name: 'design_propose_slides', arguments: { outline } } }, { text: 'Local record.' })
      w.send(w.cmd('create', { role: designer, route, text: task }))
      await w.service.waitFor(() => w.turnEnds().length > 0, provider?.live ? 590000 : 60000, 'local slide request')
      assert.equal(w.turnEnds()[0].data.reason.kind, 'completed')
      assert.equal(w.llm.requests.length, 2)
      const { body } = w.llm.requests[0]
      assert.equal(body.model, unit.model_routes[route].model)
      assert.equal(body.input.find((i) => i.role === 'user').content[0].text, task)
      assert(body.input[0].content.includes('optional-exhibits'))
      assert.deepEqual(body.tools.map((t) => t.name).sort(), ['design_inspect_render', 'design_propose_slides'])
      if (provider) provider.verify(recorded)
      else assert.deepEqual(JSON.parse(outline), recorded.slides)
      assert.equal(w.service.design.filter((x) => x.op === 'design/record').length, 1)
      events.push({
        role: designer,
        preset: role.presetDigest,
        archive: unit.sophia_bundle.archive_sha256,
        route,
        model: body.model,
        attempt: digest(w.attemptId),
        operation: request.operation,
        deck: request.deck,
        parent: request.parent,
        task: digest(request),
        revision: digest(recorded),
        events: w.service.design.map((x) => x.op),
        provider: provider?.label ?? 'scripted loopback',
      })
      return recorded
    } finally {
      await close()
    }
  }
  return { delegate, events, cleanup }
}
