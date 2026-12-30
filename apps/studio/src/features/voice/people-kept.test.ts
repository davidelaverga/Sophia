import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { VideoFeed } from './livekit-room.ts'
import { keptPeople, pointsNow, type People } from './people-kept.ts'
import type { RoomParticipant } from './room-view.ts'

const person = (identity: string, is: Partial<RoomParticipant> = {}): RoomParticipant => ({
  identity,
  name: identity,
  speaking: false,
  micOn: true,
  cameraOn: false,
  screenOn: false,
  local: false,
  standing: 'editor',
  ...is,
})
const nothing = () => undefined
const feed = (identity: string, attach = nothing): VideoFeed => ({
  key: `${identity}:camera`,
  identity,
  source: 'camera',
  local: false,
  attach,
  detach: nothing,
})
const call = (is: Partial<People> = {}): People => ({
  participants: [person('ana'), person('luca')],
  feeds: [feed('ana')],
  sophia: { input: 'a', output: 'b', audible: false },
  audioBlocked: false,
  ...is,
})

describe('the call as it was, where nothing of it changed', () => {
  it('is the very same thing, so nothing is drawn again', () => {
    const was = call()
    assert.equal(keptPeople(was, call()), was)
  })

  it('has only who changed anew, and the rest as they were', () => {
    const was = call()
    const is = keptPeople(was, call({ participants: [person('ana'), person('luca', { speaking: true })] }))
    assert.notEqual(is, was)
    assert.equal(is.participants[0], was.participants[0])
    assert.equal(is.participants[1]?.speaking, true)
    assert.equal(is.feeds, was.feeds)
    assert.equal(is.sophia, was.sophia)
  })

  it('tells who came, who left, and that they are in another order', () => {
    const was = call()
    for (const participants of [
      [person('ana')],
      [person('ana'), person('luca'), person('noor')],
      [person('luca'), person('ana')],
      // What wasn't said of someone before is a change too.
      [person('ana', { handRaised: true }), person('luca')],
    ])
      assert.notEqual(keptPeople(was, call({ participants })), was)
  })

  it('takes a video that is another one, though it is of the same person', () => {
    const was = call()
    const other = feed('ana', () => undefined)
    assert.equal(keptPeople(was, call({ feeds: [other] })).feeds[0], other)
  })
})

const at = (x: number) => new Map([['ana', { on: 'luca', x, y: 0.5 }]])

describe('where people point', () => {
  it('is told only when a hand is elsewhere, comes or goes', () => {
    const points = pointsNow()
    let told = 0
    const quiet = points.listen(() => (told += 1))
    points.is(at(0.1))
    points.is(at(0.1))
    assert.equal(told, 1)
    const was = points.now()
    points.is(at(0.1))
    assert.equal(points.now(), was)
    points.is(at(0.2))
    points.is(new Map())
    points.is(new Map())
    assert.deepEqual([told, points.now().size], [3, 0])
    quiet()
    points.is(at(0.3))
    assert.equal(told, 3)
  })
})
