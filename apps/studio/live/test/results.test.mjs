// The service of results on one's own computer (live/results.mjs), asked over HTTP by the page's own code (src/next/self/results/over-http.ts).
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, it } from 'node:test'
import { blocksOf, resultsOver } from '../../src/next/self/results/over-http.ts'
import { Refused } from '../../src/next/self/results/port.ts'
import { ResultsService, touchedBy } from '../results.mjs'

const folder = new URL('../../fixtures/records/', import.meta.url)
const PAGES = 'http://localhost:5194/v1/records'
const sample = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, folder), 'utf8').replaceAll('PAGES', PAGES))
const touch = (thing, did, more = {}) => ({
  thing,
  version: 0,
  ref: null,
  seq: 1,
  by: 'you',
  at: '2026-12-30T12:00:00Z',
  did,
  state: null,
  ...more,
})

let service
let server
let results
const over = () => `http://127.0.0.1:${String(server.address().port)}/results`
before(async () => {
  server = createServer((req, res) => {
    void service.handles(req, res, req.url.slice('/results'.length)).then((is) => is || res.writeHead(404).end())
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  results = resultsOver({ base: over(), fetch, mends: true })
})
after(() => {
  server.closeAllConnections()
  server.close()
})
beforeEach(() => {
  service = new ResultsService()
  service.puts(sample('lamps'))
  service.puts(sample('steep'))
})

/** All that is heard, until `ends`; `heard(n)` once there are so many. */
function follows() {
  const [all, over] = [[], new AbortController()]
  let wakes = () => undefined
  const hears = (kind) => (is) => {
    all.push([kind, is])
    wakes()
  }
  const isOver = results
    .follows({ all: hears('all'), record: hears('record'), gone: hears('gone'), goals: hears('goals') }, over.signal)
    .catch(() => 'broke off')
  const heard = async (n) => {
    while (all.length < n) await new Promise((done) => (wakes = done))
    return all
  }
  return { heard, isOver, ends: () => over.abort() }
}

describe('a service of results over HTTP', () => {
  it('has every sample there is, and each is a record', () => {
    for (const file of readdirSync(folder).filter((name) => name.endsWith('.json')))
      service.puts(sample(file.slice(0, -5)))
    assert.ok(service.all.size >= 8)
    assert.throws(() => service.puts({ ...sample('lamps'), kind: 'lamp' }), /lamps/u)
  })

  it('says all there is as one joins, and then what is another', async () => {
    const one = follows()
    await one.heard(2)
    service.puts({ ...sample('lamps'), name: 'Lamps for the chair' })
    service.throws('steep')
    service.goes([{ id: 'g', what: 'Lamps', dependsOn: [] }], [])
    const all = await one.heard(5)
    one.ends()
    assert.deepEqual(
      all.map(([kind]) => kind),
      ['all', 'goals', 'record', 'gone', 'goals'],
    )
    assert.deepEqual(
      all[0][1].map(({ record, sequence }) => [record.id, sequence]),
      [
        ['lamps', 1],
        ['steep', 2],
      ],
    )
    assert.deepEqual([all[2][1].record.name, all[2][1].sequence, all[3][1]], ['Lamps for the chair', 3, 'steep'])
  })

  it('has what is chosen in one window in the other', async () => {
    const [one, other] = [follows(), follows()]
    await Promise.all([one.heard(2), other.heard(2)])
    const sequence = await results.tells(touch('lamps', { is: 'choose', option: 'pebble' }), 'a')
    for (const all of await Promise.all([one.heard(3), other.heard(3)]))
      assert.deepEqual([all[2][1].record.versions[0].is.taken, all[2][1].sequence], ['pebble', sequence])
    one.ends()
    other.ends()
  })

  it('keeps once what comes twice under one key', async () => {
    const back = sample('lamps')
    service.puts({ ...back, versions: [...back.versions, { ...back.versions[0], what: 'Cheaper ones' }] })
    const goesBack = touch('lamps', { is: 'back', to: 0 }, { version: 1 })
    const both = [await results.tells(goesBack, 'k'), await results.tells(goesBack, 'k')]
    assert.equal(both[0], both[1])
    const { versions } = service.of('lamps')
    assert.deepEqual(
      [versions.length, versions[2].what, versions[2].by, service.told.length],
      [3, 'You went back to version 1', 'you', 1],
    )
  })

  it('refuses, and says why, what can’t be kept', async () => {
    const why = (is) =>
      results.tells(is, crypto.randomUUID()).then(
        () => 'kept',
        (e) => (e instanceof Refused ? e.message : 'again'),
      )
    assert.equal(await why(touch('kite', { is: 'choose', option: 'red' })), 'It isn’t there any more.')
    assert.equal(
      await why(touch('lamps', { is: 'choose', option: 'arc' }, { version: 4 })),
      'There is a newer version of it now.',
    )
    assert.equal(await why(touch('lamps', { is: 'choose', option: 'candle' })), 'That can’t be done with it.')
    assert.equal(await why(touch('lamps', { is: 'back', to: 7 })), 'That version isn’t there any more.')
    assert.equal(service.told.length, 0)
    assert.equal(resultsOver({ base: over(), fetch }).mends, undefined, 'it isn’t offered where nobody does it')
    await assert.rejects(results.mends('lamps', 0, 'check'), Refused)
  })

  it('keeps how a lesson stands, and refuses what was done on how it stood before', () => {
    const steep = sample('steep')
    const { state } = steep.versions[0].is
    const { record } = touchedBy(
      steep,
      touch('steep', { is: 'set', control: 'minutes', value: state.step + 1, was: state.step }, { state }),
    )
    assert.deepEqual(
      [record.versions[0].is.state.sequence, record.versions[0].is.state.step],
      [state.sequence + 1, state.step + 1],
    )
    assert.equal(steep.versions[0].is.state.step, state.step, 'the one that is given isn’t changed')
    assert.ok(touchedBy(record, touch('steep', { is: 'part', part: 'all' }, { state })).why)
  })

  it('has them after it was begun again, and goes on counting', () => {
    const at = mkdtempSync(join(tmpdir(), 'sophia-results-'))
    try {
      const file = join(at, 'not there yet', 'results.json')
      const first = new ResultsService({ file })
      first.puts(sample('lamps'))
      first.touched(touch('lamps', { is: 'choose', option: 'arc' }), 'a')
      const again = new ResultsService({ file })
      assert.deepEqual([again.of('lamps').versions[0].is.taken, again.sequence], ['arc', 2])
    } finally {
      rmSync(at, { recursive: true })
    }
  })

  it('doesn’t wait for ever for an answer', async () => {
    const asked = []
    const asks = (_, init) => (asked.push(init), Promise.resolve(new Response('{"sequence": 1}')))
    await resultsOver({ base: 'http://x', fetch: asks }).tells(touch('lamps', { is: 'back', to: 0 }), 'k')
    assert.ok(asked[0].signal instanceof AbortSignal)
  })

  it('is asked again where it didn’t answer, and not where it said no', async () => {
    const as = (status) =>
      resultsOver({ base: 'http://x', fetch: () => Promise.resolve(new Response('{"why":"No."}', { status })) })
    for (const [status, isRefused] of [
      [400, true],
      [403, true],
      [409, true],
      [413, true],
      [401, false],
      [429, false],
      [500, false],
      [503, false],
    ])
      await assert.rejects(
        as(status).tells(touch('lamps', { is: 'back', to: 0 }), 'k'),
        (e) => e instanceof Refused === isRefused,
        String(status),
      )
  })
})

describe('the stream, piece by piece', () => {
  it('leaves out what isn’t known, or isn’t whole, and hears the rest', async () => {
    const said = [
      { is: 'weather' },
      { is: 'all' },
      { is: 'record', record: {} },
      { is: 'gone' },
      4,
      { is: 'gone', id: 'a' },
    ]
    const heard = []
    const hears = (kind) => (is) => heard.push([kind, is])
    const body = said.map((one) => `data: ${JSON.stringify(one)}\n\n`).join('')
    await resultsOver({ base: 'http://x', fetch: () => Promise.resolve(new Response(body)) }).follows(
      { all: hears('all'), record: hears('record'), gone: hears('gone'), goals: hears('goals') },
      new AbortController().signal,
    )
    assert.deepEqual(heard, [['gone', 'a']])
  })

  it('waits for the end of what was said', () => {
    assert.deepEqual(blocksOf('data: {"is":"all"}\n\n: ping\n\ndata: {"is'), {
      all: ['{"is":"all"}'],
      rest: 'data: {"is',
    })
    assert.deepEqual(blocksOf('id: 4\r\ndata: a\r\ndata: b\r\n\r\n'), { all: ['a\nb'], rest: '' })
  })
})
