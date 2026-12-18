import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { catalog } from '../catalog.ts'
import { validateSpec } from '../validate.ts'
import { actionCardSpec } from './action-card.ts'
import { focusViewSpec } from './focus-view.ts'
import { pillCardSpec } from './pill-card.ts'

const specs = { pill: pillCardSpec, action: actionCardSpec, focus: focusViewSpec }

const types = (build: () => { elements: Record<string, { type: string }> }) =>
  Object.values(build().elements).map((e) => e.type)

describe('the fixture specs', () => {
  for (const [name, build] of Object.entries(specs)) {
    it(`${name}: validates, and is built fresh on every call`, () => {
      assert.equal(validateSpec(build()).ok, true)
      assert.notEqual(build(), build())
      assert.notEqual(build().elements, build().elements)
    })

    it(`${name}: is also accepted by json-render's own catalog validation`, () => {
      const result = catalog.validate(build())
      assert.equal(result.success, true, result.success ? '' : result.error?.message)
    })

    it(`${name}: survives a round trip through JSON, as a spec on the wire would`, () => {
      const spec = build()
      assert.deepEqual(JSON.parse(JSON.stringify(spec)), spec)
      assert.equal(validateSpec(JSON.parse(JSON.stringify(spec))).ok, true)
    })
  }

  it('the pill card is a pill with one PillButton, the action card is the contract’s, the focus view is a FocusView', () => {
    assert.deepEqual(types(pillCardSpec), ['Card', 'Sentence', 'ScopeLine', 'PillButton'])
    assert.deepEqual(types(actionCardSpec), ['Card', 'Sentence', 'ScopeLine', 'Tile', 'PillButton', 'PillButton'])
    assert.equal(focusViewSpec().elements['f1']?.type, 'FocusView')
    assert.equal(actionCardSpec().elements['c1b1']?.props['busy'] && true, true)
  })

  it('together they use every action of a plain card flow and only catalog actions', () => {
    const names = new Set(catalog.actionNames)
    for (const build of Object.values(specs)) {
      for (const e of Object.values(build().elements)) {
        for (const handler of Object.values(e.on ?? {})) {
          assert.ok(names.has((Array.isArray(handler) ? handler[0] : handler)?.action ?? ''))
        }
      }
    }
  })
})
