import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ACTION_NAMES } from './actions.ts'
import { BINDABLE, catalog, checkProps, COMPONENT_NAMES, componentInfo } from './catalog.ts'

const TWELVE = [
  'Card',
  'Sentence',
  'ScopeLine',
  'Tile',
  'Media',
  'PillButton',
  'FocusView',
  'StageList',
  'ChangeList',
  'PinNote',
  'Aside',
  'People',
]

describe('the catalog', () => {
  it('has exactly the twelve components of the contract', () => {
    assert.deepEqual([...COMPONENT_NAMES].toSorted(), [...TWELVE].toSorted())
    assert.deepEqual([...catalog.componentNames].toSorted(), [...TWELVE].toSorted())
  })

  it('has exactly the twelve actions, the same as actions.ts', () => {
    assert.equal(catalog.actionNames.length, 12)
    assert.deepEqual([...catalog.actionNames].toSorted(), [...ACTION_NAMES].toSorted())
  })

  it('gives every component a one-line description an agent can read', () => {
    for (const name of COMPONENT_NAMES) {
      const description = componentInfo(name)?.description ?? ''
      assert.ok(description.length >= 40, name)
      assert.ok(!description.includes('\n'), name)
      assert.ok(description.endsWith('.'), name)
    }
  })

  it('declares the slots and events of the contract', () => {
    assert.deepEqual(componentInfo('Card')?.slots, ['body', 'evidence', 'actions'])
    assert.deepEqual(componentInfo('FocusView')?.slots, ['body', 'evidence', 'actions'])
    assert.deepEqual(componentInfo('Card')?.events, ['open'])
    assert.deepEqual(componentInfo('FocusView')?.events, ['close'])
    assert.deepEqual(componentInfo('PillButton')?.events, ['press'])
    assert.deepEqual(componentInfo('ChangeList')?.events, ['openChange'])
    assert.deepEqual(componentInfo('PinNote')?.events, ['select'])
    assert.deepEqual(componentInfo('Sentence')?.slots, [])
  })

  it('allows state bindings only on busy, resolved and the due time word', () => {
    assert.deepEqual(BINDABLE, { PillButton: { busy: false }, PinNote: { resolved: false }, ScopeLine: { due: null } })
  })

  it('knows no component it was not given, even by a prototype name', () => {
    for (const name of ['constructor', 'toString', '__proto__', 'card', ''])
      assert.equal(componentInfo(name), null, name)
    assert.equal(checkProps('constructor', {})[0]?.words, 'No such component.')
  })

  it('judges props by the zod schema, strictly', () => {
    const good = { index: 1, text: 'Lower the logo.', author: 'Ines', versionLabel: 'B2', resolved: false }
    assert.deepEqual(checkProps('PinNote', good), [])
    assert.ok(checkProps('PinNote', { ...good, index: 0 }).some((i) => i.path === 'index'))
    assert.ok(checkProps('PinNote', { ...good, extra: 1 }).length > 0)
    assert.ok(checkProps('PinNote', null).length > 0)
  })

  it('exports a spec schema json-render can use to build a registry later', () => {
    assert.equal(typeof catalog.prompt, 'function')
    assert.ok(catalog.prompt().includes('PillButton'))
  })
})
