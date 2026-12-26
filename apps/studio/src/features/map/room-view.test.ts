import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { goClear, inMeeting, isClear, onRoomView, pulledTo, pullRoom, turnRoom } from './room-view.ts'

const kept = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, to: string) => void kept.set(key, to),
    removeItem: (key: string) => void kept.delete(key),
  },
})

describe('office or clear', () => {
  beforeEach(() => {
    inMeeting(false)
    goClear(true)
    inMeeting(true)
    goClear(false)
    inMeeting(false)
  })

  it('is clear out of a meeting and an office in one, and says so as it changes', () => {
    let told = 0
    const stop = onRoomView(() => (told += 1))
    assert.equal(isClear(), true)
    inMeeting(true)
    assert.equal(isClear(), false)
    inMeeting(true)
    assert.equal(told, 1)
    inMeeting(false)
    assert.equal(isClear(), true)
    stop()
  })

  it('keeps what is said in the meeting for meetings alone', () => {
    inMeeting(true)
    turnRoom()
    assert.equal(isClear(), true)
    inMeeting(false)
    turnRoom()
    assert.equal(isClear(), false)
    inMeeting(true)
    assert.equal(isClear(), true)
    assert.deepEqual(JSON.parse(kept.get('sophia.room.ways.v2') ?? ''), { meeting: true, rest: false })
  })

  it('is as far as a hand has it, and nothing is said until it lets go', () => {
    const seen: (number | null)[] = []
    const stop = onRoomView(() => seen.push(pulledTo()))
    pullRoom(0.4)
    pullRoom(0.4)
    pullRoom(0.7)
    assert.equal(isClear(), true)
    pullRoom(null)
    assert.deepEqual(seen, [0.4, 0.7, null])
    stop()
  })
})
