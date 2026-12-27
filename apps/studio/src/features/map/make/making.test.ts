// What is said of something Sophia makes (making.ts): only what the records say, in every way it can stand.
import assert from 'node:assert/strict'
import type { Known } from '../set/knows.ts'
import { lineOf, withMade } from './lines.ts'
import { describe, it } from 'node:test'
import type { NativeTaskDetail } from '@sophia/contracts'
import {
  askFor,
  fromDesign,
  lasting,
  moreOf,
  pressesOf,
  saysOf,
  stepsOf,
  type Making,
  type Standing,
} from './making.ts'

const MINUTE = 60_000
const made = (over: Partial<Making> = {}): Making => ({
  id: 'one',
  kind: 'page',
  title: 'Time-off page',
  by: 'Mara',
  lines: [{ id: 'dates', text: 'Pick the dates' }],
  standing: 'making',
  step: 'design',
  began: 0,
  ended: null,
  heard: null,
  reason: null,
  again: { is: 'no' },
  version: null,
  size: { w: 1280, h: 800 },
  leaves: null,
  places: null,
  ways: [],
  reads: [],
  past: [],
  notes: [],
  hands: [],
  simulated: false,
  last: null,
  approved: null,
  may: { approve: true },
  kept: null,
  ...over,
})
const ALL: readonly Standing[] = ['asked', 'waiting', 'making', 'ready', 'failed', 'unknown', 'stopped', 'replaced']

const offers = (m: Making) => pressesOf(m).map(({ act }) => act)

describe('what is said of something she makes', () => {
  it('says who approved it or who can, and offers that only while nobody has', () => {
    const ready = made({ standing: 'ready', version: 2 })
    const done = made({ standing: 'ready', version: 2, approved: { version: 2, by: 'Mara' }, kept: 'r' })
    const older = made({ standing: 'ready', version: 3, approved: { version: 2, by: 'Mara' } })
    const theirs = made({ standing: 'ready', version: 1, may: { approve: false, who: 'Ana' } })
    assert.deepEqual(
      [ready, done, older, theirs].map((m) => saysOf(m, 0).more),
      [
        'Version 2 is only on this board. Approve it to keep it in Knowledge',
        'Approved by Mara. It is in Knowledge',
        'Version 2 is the approved one, and is in Knowledge',
        'It is only on this board. Ana can approve it',
      ],
    )
    assert.ok(offers(ready).includes('approve') && offers(older).includes('approve'))
    assert.ok(!offers(done).includes('approve') && !offers(made()).includes('approve'))
    assert.ok(offers(theirs).includes('tell') && !offers(theirs).includes('approve'))
    assert.match(askFor(theirs) ?? '', /^Ana, “Time-off page” is ready on the board\. Can you approve it\?$/u)
  })

  it('says how long it has taken, and never how much is left', () => {
    assert.equal(saysOf(made(), 80_000).is, 'Sophia is designing it, 1 min 20 s')
    assert.equal(saysOf(made({ step: 'check' }), 5 * MINUTE).is, 'Being checked, 5 min')
    for (const standing of ALL) {
      const { is, more } = saysOf(made({ standing }), 7 * MINUTE)
      assert.doesNotMatch(`${is} ${more ?? ''}`, /%|left|remaining|almost|soon/iu, standing)
    }
  })

  it('says how long the last one took, or that there has been no news', () => {
    assert.equal(saysOf(made({ last: 6 * MINUTE }), 1000).more, 'The last one took 6 min')
    assert.equal(saysOf(made({ last: 6 * MINUTE, heard: 0 }), 4 * MINUTE).more, 'Last news 4 min ago')
  })

  it('says where it stopped, why and what is kept', () => {
    const failed = saysOf(made({ standing: 'failed', reason: 'It ran out of time' }), MINUTE)
    assert.equal(failed.is, 'It stopped while designing it')
    assert.equal(failed.more, 'It ran out of time. Your brief is kept')
    assert.match(saysOf(made({ standing: 'failed', step: 'check', version: 2 }), 0).more ?? '', /Version 2 is kept/u)
  })

  it('never has it made twice where nobody knows how it went', () => {
    assert.deepEqual(pressesOf(made({ standing: 'unknown', again: { is: 'free' } })), [])
  })

  it('says what trying again takes before it can be pressed', () => {
    const waits = made({
      standing: 'failed',
      again: { is: 'needs', what: 'a new spend approval from the project’s owner' },
    })
    assert.deepEqual(
      pressesOf(waits).map((p) => p.act),
      ['tell'],
    )
    assert.match(askFor(waits) ?? '', /“Time-off page” stopped, and trying again needs a new spend approval/u)
    assert.match(moreOf(waits, 0) ?? '', /is kept\. Trying again needs a new spend approval from the project’s owner$/u)
    const free = made({ standing: 'failed', again: { is: 'free' } })
    assert.equal(pressesOf(free)[0]?.act, 'again')
    assert.match(moreOf(free, 0) ?? '', /Trying again needs no new approval$/u)
  })

  it('has one step it is at, and none ahead of that done', () => {
    assert.deepEqual(
      stepsOf(made({ step: 'check' })).map((s) => s.is),
      ['done', 'done', 'now', 'next'],
    )
    assert.deepEqual(
      stepsOf(made({ step: 'design', standing: 'failed' })).map((s) => s.is),
      ['done', 'broke', 'next', 'next'],
    )
    assert.ok(stepsOf(made({ step: 'ready', standing: 'ready' })).every((s) => s.is === 'done'))
  })

  it('says times as a person does', () => {
    assert.deepEqual([8000, 80_000, 6 * MINUTE + 4000, 72 * MINUTE, -5].map(lasting), [
      '8 s',
      '1 min 20 s',
      '6 min',
      '1 h 12 min',
      '0 s',
    ])
  })
})

type Design = NonNullable<NativeTaskDetail['design']>
const design = (over: Partial<Design>): Design => ({
  researchTaskId: 'r',
  artifactId: 'a',
  baseVersionId: 'v',
  state: 'designing',
  targets: [],
  revisions: 0,
  renders: 0,
  candidates: [],
  maxRepairs: 2,
  ...over,
})

describe('a design as the records have it today', () => {
  const at = '2026-12-24T10:00:00Z'
  const of = (over: Partial<Design>, phase: 'running' | 'queued' | 'outcome_unknown' = 'running') =>
    fromDesign({ phase, createdAt: at }, design(over))

  it('is told in every state there is', () => {
    const states = ['designing', 'reviewing', 'published', 'failed', 'cancelled', 'superseded'] as const
    assert.deepEqual(
      states.map((state) => of({ state }).standing),
      ['making', 'making', 'ready', 'failed', 'stopped', 'replaced'],
    )
    assert.equal(of({ state: 'reviewing' }).step, 'check')
    assert.equal(of({}, 'queued').standing, 'waiting')
    assert.equal(of({ state: 'failed' }, 'outcome_unknown').standing, 'unknown')
  })

  it('failed where it was: at the check once a second look had begun', () => {
    const candidate = { candidateId: 'c', round: 1, state: 'review_unresolved' } as const
    assert.equal(of({ state: 'failed', candidates: [candidate] }).step, 'check')
    assert.equal(of({ state: 'failed' }).step, 'design')
  })

  it('is tried again only as its owner allows', () => {
    const again = (approval: 'fresh' | 'stale' | 'closed') => of({ state: 'failed', retry: { approval } }).again.is
    assert.deepEqual([again('fresh'), again('stale'), again('closed')], ['free', 'needs', 'needs'])
  })
})

describe('its line among what the room knows', () => {
  const line = (key: string, says = ''): Known => ({
    ...lineOf(made()),
    key,
    says,
  })
  const [a, b, c] = [line('a'), line('b'), line('c')]
  const own = lineOf(made({ standing: 'asked' }))

  it('is there however little room there is', () => {
    assert.deepEqual(withMade([a, b], [a, b, c, own]), [a, own])
    assert.deepEqual(withMade([a, own], [a, own, b]), [a, own])
  })

  it('takes nobody’s once it is kept, or with room for one alone', () => {
    const kept = lineOf(made({ standing: 'ready', kept: 'r', approved: { version: 1, by: 'Mara' }, version: 1 }))
    assert.deepEqual(withMade([a, b], [a, b, kept]), [a, b])
    assert.deepEqual(withMade([a], [a, own]), [a])
  })
})
