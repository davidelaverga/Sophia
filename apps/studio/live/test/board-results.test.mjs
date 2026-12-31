// What the board's program made, as records (live/board-results.mjs). The pieces are made up, with the fields the board keeps.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { wrongWith } from '../../src/next/self/things/record.ts'
import { followsBoard, goesOnFrom, Pages, recordsOf } from '../board-results.mjs'
import { ResultsService } from '../results.mjs'

const AT = Date.UTC(2026, 11, 30, 12)
const picture64 = Buffer.from('a picture').toString('base64')
const version = (more = {}) => ({
  said: 'Made it',
  at: AT,
  body: '<p>Tea</p>',
  shot: picture64,
  fresh: false,
  unchecked: null,
  ways: [],
  ...more,
})
const records = (...pieces) =>
  recordsOf(
    { at: AT, pieces },
    {
      pages: new Pages('http://localhost:4762/results/pages'),
      zips: () => Buffer.from('a folder'),
      builds: ({ body }) => body,
    },
  )
const design = (more = {}) => ({
  id: 'd',
  kind: 'page',
  title: 'Tea shop',
  picked: null,
  directions: [
    { name: 'Slate', idea: 'Dark and quiet', picture64 },
    { name: 'Linen', idea: 'Light', picture64: null, error: 'no picture' },
  ],
  ...more,
})
const proto = (...versions) => ({ id: 'p', kind: 'proto', title: 'Steeping', versions })

describe('what the board made', () => {
  it('is a record each, and only what is there', () => {
    const report = {
      id: 'r',
      kind: 'report',
      state: 'ready',
      title: 'How tea dries',
      text: '**In the sun.** Then it is rolled.',
      read: [{ title: 'Tea', url: 'https://example.com/tea' }],
    }
    const all = records(design(), proto(version()), report, { ...report, id: 'q', state: 'working' }, proto(), {
      id: 'x',
      kind: 'steps',
    })
    assert.deepEqual(
      all.map(({ kind }) => kind),
      ['ways', 'works', 'report'],
    )
    for (const one of all) assert.deepEqual(wrongWith(one), [], one.id)
  })

  it('has what another one can go on from, with what to do first and how each state looked', () => {
    const states = [{ id: 'on', name: 'Steeping', shot: picture64 }]
    const pack = {
      title: 'Steeping',
      name: 'steeping-1',
      goal: 'A timer',
      build: ['A dial'],
      checks: [],
      files: ['TASK.md'],
      version: 1,
    }
    const piece = { id: 'k', kind: 'package', state: 'ready', title: 'Package: Steeping', belongs: 'p', pack }
    const one = records(proto(version({ states })), piece).at(-1)
    assert.deepEqual(wrongWith(one), [])
    const { is } = one.versions[0]
    assert.deepEqual(
      [is.pictures.map(({ name }) => name), is.lists.map(({ name }) => name)],
      [['Steeping'], ['What has to exist at the end']],
    )
    assert.match(is.folder.url, /\.zip$/u)
  })

  it('says how it was checked', () => {
    const as = (more) => records(proto(version(more)))[0].versions[0].check
    const [ok, no] = [
      { name: 'Start', ok: true },
      { name: 'Stop', ok: false },
    ]
    assert.equal(as({}), null)
    assert.equal(as({ fresh: true }).state, 'running')
    assert.deepEqual(as({ ways: [ok] }), { state: 'passed', tried: ['Start'], left: [] })
    assert.deepEqual(as({ ways: [ok, no] }), { state: 'failed', tried: ['Start'], left: ['Stop'] })
    assert.equal(as({ unchecked: 'the page was closed' }).state, 'partial')
  })

  it('has one address for one page, and another for another', () => {
    const page = (body) => records(proto(version({ body })))[0].versions[0].is.page.url
    assert.equal(page('<p>a</p>'), page('<p>a</p>'))
    assert.notEqual(page('<p>a</p>'), page('<p>b</p>'))
  })

  it('leaves what one took until there is something new', () => {
    const [was] = records(design())
    const taken = { ...was, versions: [{ ...was.versions[0], is: { ...was.versions[0].is, taken: '0' } }] }
    assert.equal(goesOnFrom(records(design())[0], taken).versions[0].is.taken, '0')
    const [other] = records(design({ directions: [{ name: 'Moss', idea: 'Green', picture64 }] }))
    assert.equal(goesOnFrom(other, taken), other)
  })

  it('goes on from a version one went back to, with what was checked since', () => {
    const [was] = records(proto(version({ fresh: true }), version({ body: '<p>b</p>', fresh: true })))
    const back = { ...was, versions: [...was.versions, { ...was.versions[0], by: 'you' }] }
    const [now] = records(
      proto(version({ ways: [{ name: 'Start', ok: true }] }), version({ body: '<p>b</p>', fresh: true })),
    )
    assert.deepEqual(
      goesOnFrom(now, back).versions.map(({ by, check }) => [by, check.state]),
      [
        ['sophia', 'passed'],
        ['sophia', 'running'],
        ['you', 'passed'],
      ],
    )
    const [more] = records(proto(version(), version({ body: '<p>b</p>' }), version({ body: '<p>c</p>' })))
    assert.equal(goesOnFrom(more, back).versions.length, 3)
  })

  it('has what the board has now: what isn’t there any more is gone, and what one took stays', async () => {
    const board = mkdtempSync(join(tmpdir(), 'sophia-board-'))
    try {
      for (const folder of ['public', 'fonts', 'runs']) mkdirSync(join(board, folder))
      const puts = (name, text) => writeFileSync(join(board, name), text)
      puts('kit.mjs', 'export const is3d = () => false\nexport const frame = ({ body }) => body')
      puts('public/look.mjs', 'export const LOOK = ""')
      puts('fonts/list.json', '[]')
      const has = (...pieces) => puts('runs/last.json', JSON.stringify({ at: AT, pieces }))
      const service = new ResultsService()
      const looks = async () => (await followsBoard(board, service, new Pages('http://localhost:4762/results/pages')))()
      has(design(), proto(version()))
      await looks()
      service.touched({ thing: 'board-d', version: 0, did: { is: 'choose', option: '0' }, state: null }, 'k')
      has(design(), { ...design(), id: 'p' })
      await looks()
      const all = () => [...service.all.values()].map(({ record: { id, kind } }) => `${id} ${kind}`)
      assert.deepEqual(all(), ['board-d ways', 'board-p ways'])
      assert.equal(service.of('board-d').versions[0].is.taken, '0')
      // Half of it is written: what is there stays.
      puts('runs/last.json', '{"at": 1, "pie')
      await looks()
      assert.equal(all().length, 2)
      has(design())
      await looks()
      assert.deepEqual(all(), ['board-d ways'])
    } finally {
      rmSync(board, { recursive: true })
    }
  })
})
