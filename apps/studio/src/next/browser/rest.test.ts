import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { UNKNOWN, type Known } from './driver.ts'
import { AWAKE, keptUp, saysAll, toSleep, UNSEEN, type Stayed } from './rest.ts'
import { saidOf, type Said } from './said.ts'

const NOW = 10_000_000
const page = (id: string, title: string, ago = 0, is: Partial<Known> = {}): Stayed => ({
  id,
  title,
  seen: NOW - ago,
  is: { ...UNKNOWN, ...is },
})
const none = new Set<string>()

describe('which pages go to sleep', () => {
  it('are those that nobody saw for long', () => {
    const all = [page('a', 'A'), page('b', 'B', UNSEEN + 1), page('c', 'C', UNSEEN - 1)]
    assert.deepEqual(toSleep(all, new Set(['a']), NOW), ['b'])
  })
  it('and, with too many awake, the longest unseen', () => {
    const all = Array.from({ length: AWAKE + 2 }, (_, i) => page(String(i), String(i), i * 1000))
    assert.deepEqual(toSleep(all, none, NOW), [String(AWAKE), String(AWAKE + 1)])
  })
  it('never one that would lose something or is still at something, and it is said why', () => {
    const old = UNSEEN * 3
    const all = [
      page('w', 'W', old, { isWritten: true }),
      page('s', 'S', old, { sound: 'on' }),
      page('q', 'Q', old, { asks: 'know where you are' }),
      page('l', 'L', old, { loads: true }),
      page('h', 'H', old),
      page('z', 'Z', old, { asleep: true }),
    ]
    assert.deepEqual(toSleep(all, new Set(['h']), NOW), [])
    for (const one of all.slice(0, 5)) assert.ok(keptUp(one, new Set(['h'])))
    assert.equal(keptUp(page('x', 'X'), none), null)
  })
})
describe('what is said of all of them', () => {
  it('is how many, how many sleep, and what they use; and which one uses the most, where one does', () => {
    assert.equal(
      saysAll([page('a', 'A', 0, { uses: 90 }), page('b', 'B', 0, { uses: 110 })]),
      '2 pages open. They use 200 MB.',
    )
    assert.equal(
      saysAll([page('a', 'Atlas', 0, { uses: 1240 }), page('b', 'B', 0, { asleep: true })]),
      '2 pages open, 1 asleep. Atlas uses 1.2 GB.',
    )
    assert.equal(saysAll([page('a', 'A')]), '1 page open.')
  })
})

const ALL = [
  page('guide', 'Évora, Wikivoyage', 0, { about: 'Évora' }),
  page('calvario', 'Albergaria do Calvário', 0, { about: 'Évora' }),
  page('map', 'OpenStreetMap', 0, { about: 'Évora' }),
  page('vega', 'Hotel Vega', 0, { about: 'Where to stay' }),
  page('mill', 'The Mill House', 0, { about: 'Where to stay' }),
]
const at = { all: ALL, here: 'guide' }
const is = (does: Said['does'], some: Partial<Said> = {}): Said => ({ ids: [], text: '', by: 0, ...some, does })
describe('what is said about the pages', () => {
  it('goes back to one by its name, with or without its marks', () => {
    assert.deepEqual(saidOf('Go back to the Calvario.', at), is('goes', { ids: ['calvario'] }))
    assert.deepEqual(saidOf('Show me the map', at), is('goes', { ids: ['map'] }))
    assert.equal(saidOf('go back to the moon', at), null)
  })
  it('has some of them side by side', () => {
    assert.deepEqual(
      saidOf('Put the Calvário and the mill side by side', at),
      is('side', { ids: ['calvario', 'mill'] }),
    )
  })
  it('puts to sleep or closes those that are named, or all but some', () => {
    assert.deepEqual(saidOf('Put the others to sleep', at), is('sleeps', { ids: ['calvario', 'map', 'vega', 'mill'] }))
    assert.deepEqual(saidOf('close everything except the map', at), is('shuts', { ids: ['calvario', 'vega', 'mill'] }))
    assert.deepEqual(saidOf('Close the ones for where to stay', at), is('shuts', { ids: ['vega', 'mill'] }))
    assert.deepEqual(saidOf('close this page', at), is('shuts', { ids: ['guide'] }))
  })
  it('asks what is open, brings back, looks for something and makes it larger', () => {
    assert.deepEqual(saidOf('What do I have open?', at), is('says'))
    assert.deepEqual(saidOf('Bring them back', at), is('back'))
    assert.deepEqual(saidOf('Find breakfast on this page', at), is('finds', { text: 'breakfast' }))
    assert.deepEqual(saidOf('make it larger', at), is('zooms', { by: 1 }))
  })
  it('leaves her what is hers', () => {
    for (const text of ['Find me somewhere quiet to stay near Inés', 'Which one has breakfast?', 'Thank you'])
      assert.equal(saidOf(text, at), null)
  })
})
