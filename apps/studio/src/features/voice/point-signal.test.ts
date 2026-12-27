import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import type { Room } from 'livekit-client'
import { decodePoint, encodePoint, POINT_TOPIC, POINTS_FOR, pointSignal } from './point-signal.ts'

const AT = { on: 'marco', x: 0.25, y: 0.5 }
const MEMBER = { identity: 'lucia', metadata: '{"role":"editor"}' }

/** The room as the signal has it: what it listens for can be said to it. */
function call() {
  const heard = new Map<string, ((...args: unknown[]) => void)[]>()
  const room = {
    on: (event: string, fn: (...args: unknown[]) => void) => heard.set(event, [...(heard.get(event) ?? []), fn]),
  }
  const sent: (string | null)[] = []
  let changes = 0
  const publish = (data: Uint8Array) => {
    sent.push(new TextDecoder().decode(data))
    return Promise.resolve()
  }
  const signal = pointSignal(
    room as unknown as Pick<Room, 'on'>,
    () => 'mara',
    publish,
    () => (changes += 1),
  )
  const say = (event: string, ...args: unknown[]) => heard.get(event)?.forEach((fn) => fn(...args))
  const data = (bytes: Uint8Array, who: object = MEMBER, topic = POINT_TOPIC) =>
    say('dataReceived', bytes, who, 0, topic)
  return { signal, sent, say, data, changes: () => changes }
}

describe('where someone points', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
  afterEach(() => mock.timers.reset())

  it('is a place on the picture and nothing else', () => {
    assert.deepEqual(decodePoint(encodePoint(AT)), AT)
    assert.equal(decodePoint(encodePoint(null)), null)
    for (const no of ['{}', '4', '{"on":"a","x":2,"y":0}', '{"on":"","x":0,"y":0}', '{"on":"a","x":"0","y":0}', 'no'])
      assert.equal(decodePoint(new TextEncoder().encode(no)), undefined, no)
  })
  it('is kept by who said it, a member and nobody else', () => {
    const { signal, data } = call()
    data(encodePoint(AT))
    data(encodePoint(AT), { identity: 'ana', metadata: '{"guest":true}' })
    data(encodePoint(AT), { identity: 'sophia', metadata: '{"sophia":true}' })
    data(encodePoint(AT), MEMBER, 'another')
    assert.deepEqual([...signal.all()], [['lucia', AT]])
  })
  it('goes by itself, when they say so, and when they leave', () => {
    const { signal, data, say } = call()
    data(encodePoint(AT))
    mock.timers.tick(POINTS_FOR)
    assert.equal(signal.all().size, 0)
    data(encodePoint(AT))
    data(encodePoint(null))
    assert.equal(signal.all().size, 0)
    data(encodePoint(AT))
    say('participantDisconnected', MEMBER)
    assert.equal(signal.all().size, 0)
  })
  it('this person’s is seen here at once and said to the rest', () => {
    const { signal, sent, changes } = call()
    signal.set(AT)
    assert.deepEqual(signal.all().get('mara'), AT)
    assert.deepEqual(sent, [JSON.stringify(AT)])
    assert.equal(changes(), 1)
  })
})
