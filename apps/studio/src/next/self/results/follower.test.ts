// A service of results that is followed (follower.ts): what comes, what one did, and every way the two can meet or fail (docs/plans/results-from-a-service.md).
import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'
import type { Touched } from '../things/record.ts'
import { Follower } from './follower.ts'
import { Refused, type Hears, type Results } from './port.ts'

mock.timers.enable({ apis: ['setTimeout'] })

/** All that the page was told, in its order. */
let told: string[] = []
/** What was sent, each by what was chosen; and how the next ones are answered. */
let sent: { what: string; key: string }[] = []
let answers: (() => Promise<number>)[] = []
let hears: Hears
let joins = 0
let breaks: () => void
const results: Results = {
  follows: (is) => {
    hears = is
    joins += 1
    return new Promise((_, no) => {
      breaks = () => no(new Error('it broke off'))
    })
  },
  tells: ({ thing, did }, key) => {
    sent.push({ what: `${thing} ${did.is === 'choose' ? did.option : did.is}`, key })
    return (answers.shift() ?? (() => Promise.resolve(100)))()
  },
}
const lamp = (id: string, sequence: number, name = `${id}, as of ${String(sequence)}`) => ({
  record: { id, name },
  sequence,
})
const nameOf = (is: unknown): string => (is as { name: string }).name
const chose = (thing: string, option: string): Touched => ({
  thing,
  version: 0,
  ref: null,
  seq: 1,
  by: 'you',
  at: '2026-12-30T12:00:00Z',
  did: { is: 'choose', option },
  state: null,
})
const soon = async () => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve()
}
const passes = async (ms: number) => {
  mock.timers.tick(ms)
  await soon()
}
/** One that is answered when that is called. */
function later(): { answers: (sequence: number) => Promise<void>; refuses: (why: Error) => Promise<void> } {
  const { promise, resolve, reject } = Promise.withResolvers<number>()
  answers.push(() => promise)
  return {
    answers: (sequence) => {
      resolve(sequence)
      return soon()
    },
    refuses: (why) => {
      reject(why)
      return soon()
    },
  }
}
let it1: Follower
let ends: () => void = () => undefined

describe('a service of results that is followed', () => {
  beforeEach(() => {
    ends()
    ;[told, sent, answers, joins] = [[], [], [], 0]
    it1 = new Follower(results, {
      all: (records, there) => told.push(`all: ${records.map(nameOf).join(', ')} of ${[...there].join(', ')}`),
      record: (is) => told.push(nameOf(is)),
      gone: (id) => told.push(`${id} is gone`),
      goals: () => undefined,
      waiting: (things) => told.push(`waits: ${[...things].join(', ')}`),
      refused: (thing, why) => told.push(`${thing} refused: ${why}`),
      there: (isThere) => told.push(isThere ? 'there' : 'away'),
    })
    ends = it1.begins()
  })

  it('lays all there is, and each that is another', () => {
    hears.all([lamp('arc', 1), lamp('post', 2)])
    hears.record(lamp('arc', 3))
    hears.gone('post')
    const all = told.filter((one) => !one.startsWith('waits') && one !== 'there')
    assert.deepEqual(all, ['all: arc, as of 1, post, as of 2 of arc, post', 'arc, as of 3', 'post is gone'])
  })

  it('joins again by itself, sooner at first, and says it only where it lasts', async () => {
    hears.all([])
    breaks()
    await soon()
    await passes(999)
    assert.equal(joins, 1)
    await passes(1)
    assert.equal(joins, 2)
    hears.all([])
    await passes(20_000)
    assert.ok(!told.includes('away'), 'it was back before one had to know')
    for (const wait of [1000, 2000, 4000]) {
      breaks()
      await soon()
      await passes(wait)
    }
    assert.equal(joins, 5)
    assert.ok(!told.includes('away'))
    await passes(1000)
    assert.equal(told.at(-1), 'away')
    hears.all([])
    assert.ok(told.includes('there'))
  })

  it('has a record wait while something one did with that thing waits, and no other', async () => {
    hears.all([lamp('arc', 1), lamp('post', 2)])
    const one = later()
    it1.tells(chose('arc', 'warm'))
    told = []
    hears.record(lamp('arc', 3, 'arc without what one did'))
    hears.record(lamp('post', 4))
    hears.record(lamp('arc', 5, 'arc with it'))
    assert.deepEqual(told, ['post, as of 4'])
    await one.answers(5)
    assert.deepEqual(told, ['post, as of 4', 'waits: ', 'arc with it'])
  })

  it('never lays one that is older than what was kept, however late it comes', async () => {
    hears.all([lamp('arc', 1)])
    const [one, two] = [later(), later()]
    it1.tells(chose('arc', 'warm'))
    it1.tells(chose('arc', 'cold'))
    await one.answers(2)
    hears.record(lamp('arc', 2, 'arc, warm'))
    told = []
    await two.answers(3)
    assert.deepEqual(told, ['waits: '], 'the first of the two is older than the second')
    hears.record(lamp('arc', 2, 'arc, warm'))
    assert.deepEqual(told, ['waits: '])
    hears.record(lamp('arc', 3, 'arc, cold'))
    assert.deepEqual(told, ['waits: ', 'arc, cold'])
  })

  it('tells one after another, and tries again under the same key', async () => {
    hears.all([lamp('arc', 1)])
    answers = [() => Promise.reject(new TypeError('Failed to fetch')), () => Promise.reject(new Error('503'))]
    it1.tells(chose('arc', 'warm'))
    it1.tells(chose('arc', 'cold'))
    await soon()
    assert.deepEqual(
      sent.map(({ what }) => what),
      ['arc warm'],
    )
    assert.equal(told.at(-1), 'waits: arc')
    await passes(1000)
    await passes(2000)
    assert.deepEqual(
      sent.map(({ what }) => what),
      ['arc warm', 'arc warm', 'arc warm', 'arc cold'],
    )
    assert.equal(new Set(sent.map(({ key }) => key)).size, 2)
    assert.equal(told.at(-1), 'waits: ')
  })

  it('says that it waits where no answer comes, though nothing failed', async () => {
    hears.all([lamp('arc', 1)])
    const one = later()
    it1.tells(chose('arc', 'warm'))
    await passes(2900)
    assert.ok(!told.includes('waits: arc'))
    await passes(100)
    assert.equal(told.at(-1), 'waits: arc')
    await one.answers(2)
    assert.equal(told.at(-1), 'waits: ')
    assert.equal(sent.length, 1)
  })

  it('tries at once where it may answer again', async () => {
    hears.all([lamp('arc', 1)])
    answers = [1, 2, 3, 4].map(() => () => Promise.reject(new TypeError('Failed to fetch')))
    it1.tells(chose('arc', 'warm'))
    await soon()
    for (const wait of [1000, 2000, 4000]) await passes(wait)
    assert.equal(sent.length, 4)
    it1.tries()
    await soon()
    assert.equal(sent.length, 5)
    assert.equal(told.at(-1), 'waits: ')
  })

  it('has it as it was last where it is refused, without what stood on it', async () => {
    hears.all([lamp('arc', 1), lamp('post', 2)])
    const one = later()
    it1.tells(chose('arc', 'warm'))
    it1.tells(chose('post', 'cold'))
    it1.tells(chose('arc', 'dim'))
    told = []
    await one.refuses(new Refused('It was sold.'))
    assert.deepEqual(told.slice(0, 3), ['arc refused: It was sold.', 'waits: ', 'arc, as of 1'])
    assert.deepEqual(
      sent.map(({ what }) => what),
      ['arc warm', 'post cold'],
    )
  })

  it('forgets what was done with one that was thrown away', async () => {
    hears.all([lamp('arc', 1), lamp('post', 2)])
    const one = later()
    it1.tells(chose('arc', 'warm'))
    it1.tells(chose('arc', 'cold'))
    it1.tells(chose('post', 'cold'))
    hears.gone('arc')
    told = []
    // The first had gone already, and was kept just before.
    await one.answers(3)
    assert.ok(!told.some((said) => said.includes('arc')), 'nobody is told of what is gone')
    assert.deepEqual(
      sent.map(({ what }) => what),
      ['arc warm', 'post cold'],
    )
  })

  it('does the same where it was thrown away while nobody was heard', async () => {
    hears.all([lamp('arc', 1), lamp('post', 2)])
    answers = [() => Promise.reject(new TypeError('Failed to fetch'))]
    it1.tells(chose('arc', 'warm'))
    await soon()
    told = []
    hears.all([lamp('post', 2)])
    await passes(1000)
    assert.equal(sent.length, 1)
    assert.deepEqual(told, ['there', 'all: post, as of 2 of post', 'waits: '])
  })

  it('leaves out of all there is what waits, and says it is there', async () => {
    hears.all([lamp('arc', 1), lamp('post', 2)])
    const one = later()
    it1.tells(chose('arc', 'warm'))
    told = []
    hears.all([lamp('arc', 1), lamp('post', 2)])
    assert.ok(told.includes('all: post, as of 2 of arc, post'))
    await one.answers(3)
    assert.ok(!told.includes('arc, as of 1'), 'it is older than what was kept')
  })

  it('is quiet once it is over', async () => {
    hears.all([lamp('arc', 1)])
    answers = [() => Promise.reject(new TypeError('Failed to fetch'))]
    it1.tells(chose('arc', 'warm'))
    await soon()
    ends()
    told = []
    await passes(60_000)
    assert.deepEqual([told, sent.length, joins], [[], 1, 1])
  })
})
