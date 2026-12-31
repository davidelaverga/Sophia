// What is said of each thing that was asked, by what the service keeps of it (goals.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { goingOf, type GoalEvent, type GoalSeen } from './goals.ts'

const SEARCH: GoalSeen = { id: 'g1', what: 'The search', dependsOn: [] }
const PLAN: GoalSeen = { id: 'g2', what: 'The plan', dependsOn: ['g1'] }
const events = (...all: [goal: string, ...types: string[]][]): GoalEvent[] => {
  let at = 1000
  return all.flatMap(([goal, ...types]) => types.map((type) => ({ goal, type, at: (at += 100) })))
}
const steps = (goals: readonly GoalSeen[], ...all: Parameters<typeof events>) =>
  goingOf(goals, events(...all), 0).works.map(({ says, step }) => `${says}: ${step}`)

describe('what she is at', () => {
  it('says what a thing waits for, until that is done', () => {
    assert.deepEqual(steps([SEARCH, PLAN], ['g1', 'accepted', 'ack', 'running'], ['g2', 'accepted']), [
      'The search: ',
      'The plan: waits for “The search”',
    ])
    assert.deepEqual(steps([SEARCH, PLAN], ['g1', 'accepted', 'complete'], ['g2', 'accepted', 'running']), [
      'The plan: ',
    ])
  })
  it('says that a change was heard, and only once it is in it that it is', () => {
    const until = ['accepted', 'running', 'partial'] as const
    assert.deepEqual(steps([SEARCH], ['g1', ...until]), ['The search: some of it is there'])
    assert.deepEqual(steps([SEARCH], ['g1', ...until, 'steer.received']), ['The search: your change goes in next'])
    // That it goes on is no sign that the change is in it.
    assert.deepEqual(steps([SEARCH], ['g1', ...until, 'steer.received', 'tool', 'partial', 'submitted']), [
      'The search: your change goes in next',
    ])
    assert.deepEqual(steps([SEARCH], ['g1', ...until, 'steer.received', 'steer.incorporated']), [
      'The search: with your change',
    ])
  })
  it('is being checked until the service says that it is done, and not when it is handed in', () => {
    for (const type of ['submitted', 'verified'])
      assert.deepEqual(steps([SEARCH], ['g1', 'accepted', 'running', type]), ['The search: being checked'])
    const { works, ended } = goingOf(
      [SEARCH],
      events(['g1', 'accepted', 'running', 'submitted', 'verified', 'complete']),
      0,
    )
    assert.deepEqual([works, ended.get('g1')?.what, ended.get('g1')?.how], [[], 'The search is done', 'ok'])
  })
  it('says how each ended, and nothing of what was only spent or looked at', () => {
    const how = (type: string) => {
      const is = goingOf([SEARCH], events(['g1', 'accepted', type]), 0).ended.get('g1')
      return is && [is.what, is.how]
    }
    assert.deepEqual(how('stopped'), ['The search was stopped', 'stop'])
    assert.deepEqual(how('failed'), ['The search didn’t work', 'no'])
    assert.deepEqual(how('lost'), ['The search broke off', 'no'])
    assert.equal(how('superseded'), undefined)
    assert.deepEqual(steps([SEARCH], ['g1', 'accepted', 'running', 'usage', 'settlement', 'ui', 'focus']), [
      'The search: ',
    ])
  })
  it('began when it was asked, by the page’s own clock', () => {
    const { works } = goingOf(
      [SEARCH],
      [
        { goal: 'g1', type: 'accepted', at: 5000 },
        { goal: 'g1', type: 'running', at: 9000 },
      ],
      4000,
    )
    assert.equal(works[0]?.since, 1000)
  })
})
