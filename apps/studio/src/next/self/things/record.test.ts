// Whether something a service keeps can be laid on the table, and what is said where it can't (docs/plans/real-results.md).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { checkSays, mendsOf } from './check.ts'
import { recordOf, wrongWith, type DeckRecord, type OptionsRecord, type WorksRecord } from './record.ts'
import { seenAs } from './seen-as.ts'

const SAMPLES = fileURLToPath(new URL('../../../../fixtures/records/', import.meta.url))
const read = (name: string): string => readFileSync(SAMPLES + name, 'utf8')
const sample = (name: string): unknown => JSON.parse(read(name).replaceAll('PAGES', 'http://localhost:5194/v1/records'))
const lamps = () => sample('lamps.json') as { versions: { is: Record<string, unknown> }[] } & Record<string, unknown>
const withIs = (more: Record<string, unknown>): unknown => {
  const one = lamps()
  return { ...one, versions: one.versions.map((v) => ({ ...v, is: { ...v.is, ...more } })) }
}

describe('a record', () => {
  it('is each of the samples, and each says which page is meant', () => {
    const all = readdirSync(SAMPLES).filter((name) => name.endsWith('.json'))
    assert.ok(all.length >= 2)
    for (const name of all) assert.deepEqual(wrongWith(sample(name)), [], name)
    for (const name of ['tea', 'bitter']) {
      const { versions } = sample(`${name}.json`) as WorksRecord
      const page = read(`${name}.html`).replaceAll('\r\n', '\n')
      assert.equal(versions[0]?.is.page.sha256, createHash('sha256').update(page).digest('hex'), name)
    }
  })
  it('names what is wrong by where it is', () => {
    assert.deepEqual(wrongWith(null), ['kind: one of options, works, explains, report, ready, deck, learning, ways'])
    assert.deepEqual(wrongWith({ kind: 'poem' }), [
      'kind: one of options, works, explains, report, ready, deck, learning, ways',
    ])
    assert.deepEqual(wrongWith(withIs({ asks: 'Price' })), ['versions[0].is.asks: a list, not string'])
    assert.deepEqual(wrongWith({ ...lamps(), schema: 2 }), ['schema: 1'])
    assert.deepEqual(wrongWith({ ...lamps(), versions: [] }), ['versions: 1 to 200 entries'])
    assert.throws(() => recordOf(withIs({ title: 7 })), /versions\[0\]\.is\.title: a string, not number/u)
  })
  it('answers each of its questions, and takes one of its own', () => {
    assert.deepEqual(wrongWith(withIs({ asks: ['Price'] })), [
      'versions[0].is.options[0].says: one for each of asks, or null',
      'versions[0].is.options[1].says: one for each of asks, or null',
      'versions[0].is.options[2].says: one for each of asks, or null',
    ])
    assert.deepEqual(wrongWith(withIs({ taken: 'sofa' })), ['versions[0].is.taken: the id of one of options'])
    const [first] = (sample('lamps.json') as OptionsRecord).versions[0]?.is.options ?? []
    assert.deepEqual(wrongWith(withIs({ options: [first, first] })), ['versions[0].is.options: each its own id'])
  })
  it('has no address that would run something here', () => {
    const [first] = (sample('lamps.json') as OptionsRecord).versions[0]?.is.options ?? []
    for (const picture of ['javascript:alert(1)', 'data:text/html,x', '//example.com/x.png'])
      assert.deepEqual(wrongWith(withIs({ options: [{ ...first, picture }] })), [
        'versions[0].is.options[0].picture: an address that begins with http',
      ])
  })
})

const is = (state: 'running' | 'passed' | 'partial' | 'failed', left: string[] = []) => ({ state, tried: [], left })
describe('the other kinds', () => {
  const change = (name: string, more: object): unknown => {
    const one = sample(name) as { versions: { is: object }[] }
    return { ...one, versions: one.versions.map((v) => ({ ...v, is: { ...v.is, ...more } })) }
  }
  it('name a part that is there, a text that says something, and pages one can go to', () => {
    assert.deepEqual(wrongWith(change('bitter.json', { part: 'cold' })), [
      'versions[0].is.part: the id of one of parts',
    ])
    assert.deepEqual(wrongWith(change('kettle.json', { text: '' })), ['versions[0].is.text: 1 to 60000 characters'])
    assert.deepEqual(
      wrongWith(change('kettle.json', { sources: [{ id: null, name: 'x', url: 'ftp://x', at: null }] })),
      ['versions[0].is.sources[0].url: an address that begins with http'],
    )
    assert.deepEqual(wrongWith(change('tea-package.json', { lists: [{ name: 'Nothing', items: [] }] })), [
      'versions[0].is.lists[0].items: 1 to 24 entries',
    ])
  })
})

describe('slides and lessons', () => {
  const change = (name: string, more: object): unknown => {
    const one = sample(name) as { versions: { is: object }[] }
    return { ...one, versions: one.versions.slice(-1).map((v) => ({ ...v, is: { ...v.is, ...more } })) }
  }
  it('name a slide twice, a step that isn’t there, and a part of no kind there is', () => {
    const [slide] = (sample('floor.json') as DeckRecord).versions[0]?.is.slides ?? []
    assert.deepEqual(wrongWith(change('floor.json', { slides: [slide, slide] })), [
      'versions[0].is.slides: each its own id',
    ])
    const state = { step: 9, visual: 'why', sequence: 0 }
    assert.deepEqual(wrongWith(change('steep.json', { state })), [
      'versions[0].is.state.step: one of the steps of its control',
      'versions[0].is.state.visual: the id of one of its visuals',
    ])
    assert.deepEqual(wrongWith(change('steep.json', { parts: [{ id: 'x', title: 'x', kind: 'game' }] })), [
      'versions[0].is.parts[0].kind: one of control, visual, lesson',
    ])
  })
  it('take a way it could look only where that is painted', () => {
    assert.deepEqual(wrongWith(change('shelf.json', { taken: 'low' })), [
      'versions[0].is.taken: the id of one of ways, which is painted',
    ])
    assert.deepEqual(wrongWith(change('shelf.json', { taken: 'tall' })), [])
  })
  it('say exactly which one a version is, by ids that are only that', () => {
    const one = sample('floor.json') as DeckRecord
    const as = (ref: object) => ({ ...one, versions: one.versions.slice(0, 1).map((v) => ({ ...v, ref })) })
    const ref = { id: 'deck:1/a', revision: '2', selection: null, sourceSha: null, candidateSha: 'ab12' }
    assert.deepEqual(wrongWith(as(ref)), [])
    assert.deepEqual(wrongWith(as({ ...ref, id: 'Mara’s deck' })), ['versions[0].ref.id: an id without spaces'])
    assert.deepEqual(wrongWith(as({ id: 'a', revision: '2' })), [
      'versions[0].ref.selection: missing',
      'versions[0].ref.sourceSha: missing',
      'versions[0].ref.candidateSha: missing',
    ])
  })
})

describe('whether it was tried', () => {
  it('is said as it is, and only what was tried is said to work', () => {
    assert.equal(checkSays(null), '')
    assert.equal(checkSays(is('passed')), 'Everything in it works.')
    assert.equal(
      checkSays(is('partial', ['the page was closed meanwhile'])),
      'You can try it. I couldn’t finish checking it.',
    )
    assert.equal(checkSays(is('failed')), 'Not all of it is right yet.')
    assert.equal(checkSays(is('failed', ['Stop does nothing.', 'x'])), 'Not all of it is right yet: Stop does nothing.')
  })
  it('is gone on with where something is left, and nowhere else', () => {
    assert.deepEqual(
      [null, is('running'), is('passed'), is('partial'), is('failed')].map((one) => mendsOf(one)?.does ?? null),
      [null, null, null, 'check', 'repair'],
    )
  })
})

describe('a page laid out for a computer', () => {
  const size = { width: 1280, height: 800 }
  it('is seen whole where there is room, and as high as there is room for on a phone', () => {
    assert.equal(seenAs(size, { width: 960, height: 600 }), 0.75)
    // Never wider than its sheet where that is a computer's.
    assert.equal(seenAs(size, { width: 800, height: 600 }), 0.625)
    assert.equal(seenAs(size, { width: 360, height: 440 }), 0.55)
  })
})
