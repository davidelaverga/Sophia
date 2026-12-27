import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import type { Room } from 'livekit-client'
import { figureOf, keepFigure, seeFigure } from './kept.ts'
import type { Look } from './look.ts'
import { decodeFigure, encodeFigure, FIGURE_TOPIC, figureSignal } from './told.ts'

// Another tab's changes are listened for: there is none here.
Object.assign(globalThis, { window: { addEventListener: () => undefined, removeEventListener: () => undefined } })

const MINE: Look = { skin: 1, hair: 'long', hairColour: 1, top: 'blazer', colour: 5, glasses: 'none', beard: false }
const THEIRS: Look = { skin: 5, hair: 'curls', hairColour: 0, top: 'hood', colour: 5, glasses: 'round', beard: true }
const LUCIA = { identity: 'lucia', metadata: '{"role":"editor"}' }
const bytes = (is: unknown) => new TextEncoder().encode(JSON.stringify(is))

/** A call as the signal has it: what it listens for can be said to it, and what it sends is kept. */
function call({ state = 'connected', refuses = 0 } = {}) {
  const heard = new Map<string, ((...args: unknown[]) => void)[]>()
  const on = (event: string, fn: (...args: unknown[]) => void) => heard.set(event, [...(heard.get(event) ?? []), fn])
  const room = { on, state, localParticipant: { identity: 'mara' } }
  const sent: { is: unknown; to: string[] | undefined }[] = []
  let left = refuses
  figureSignal(room as unknown as Room, (data, to) => {
    if ((left -= 1) >= 0) return Promise.reject(new Error('not yet'))
    sent.push({ is: JSON.parse(new TextDecoder().decode(data)), to })
    return Promise.resolve()
  })
  const say = (event: string, ...args: unknown[]) => heard.get(event)?.forEach((fn) => fn(...args))
  const data = (is: unknown, who: object = LUCIA, topic = FIGURE_TOPIC) => say('dataReceived', bytes(is), who, 0, topic)
  return { sent, say, data }
}

describe('the figure of whoever is in the call', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
  afterEach(() => {
    mock.timers.reset()
    for (const id of ['mara', 'lucia', 'ana', 'sophia']) keepFigure(id, null)
  })

  it('is whole or it is nothing', () => {
    assert.deepEqual(decodeFigure(encodeFigure(THEIRS)), { figure: THEIRS })
    assert.deepEqual(decodeFigure(encodeFigure(null)), { figure: null })
    assert.deepEqual(decodeFigure(bytes({ ask: true })), { ask: true })
    for (const no of [4, null, {}, { ask: 1 }, { figure: 2 }, { figure: { ...THEIRS, skin: 99 } }, { figure: {} }])
      assert.equal(decodeFigure(bytes(no)), undefined, JSON.stringify(no))
    // What else comes with it goes no further.
    assert.deepEqual(decodeFigure(bytes({ figure: { ...THEIRS, name: 'Ana' } })), { figure: THEIRS })
  })
  it('is said as one comes in, and the others are asked for theirs', () => {
    keepFigure('mara', MINE)
    const { sent } = call()
    assert.deepEqual(sent, [
      { is: { figure: MINE }, to: undefined },
      { is: { ask: true }, to: undefined },
    ])
  })
  it('waits for the call to be there', () => {
    const { sent, say } = call({ state: 'connecting' })
    assert.deepEqual(sent, [])
    say('connected')
    assert.equal(sent.length, 2)
  })
  it('is known by who said it: a member, of themselves, and nobody else', () => {
    const { data } = call()
    data({ figure: THEIRS })
    assert.deepEqual(figureOf('lucia'), THEIRS)
    data({ figure: THEIRS }, { identity: 'ana', metadata: '{"guest":true}' })
    data({ figure: THEIRS }, { identity: 'sophia', metadata: '{"sophia":true}' })
    data({ figure: MINE }, LUCIA, 'another')
    assert.deepEqual([figureOf('ana'), figureOf('sophia'), figureOf('lucia')], [null, null, THEIRS])
    // Put away, they are their light again; changed over and over, the last of it is what is seen, a moment later.
    for (const figure of [MINE, THEIRS, null]) data({ figure })
    assert.deepEqual(figureOf('lucia'), THEIRS)
    mock.timers.tick(400)
    assert.equal(figureOf('lucia'), null)
  })
  it('answers whoever asks, them alone, and no more than once a second', () => {
    keepFigure('mara', MINE)
    const { sent, data } = call()
    sent.length = 0
    data({ ask: true })
    data({ ask: true })
    assert.deepEqual(sent, [{ is: { figure: MINE }, to: ['lucia'] }])
  })
  it('is told to a guest who comes, who can’t ask for it; and not to Sophia', () => {
    keepFigure('mara', MINE)
    const { sent, say } = call()
    sent.length = 0
    say('participantConnected', { identity: 'guest:1', metadata: '{"guest":true}' })
    say('participantConnected', { identity: 'sophia', metadata: '{"sophia":true}' })
    assert.deepEqual(sent, [{ is: { figure: MINE }, to: ['guest:1'] }])
  })
  it('is asked of a member who comes: what they said first may have come before they did', () => {
    const { sent, say } = call()
    sent.length = 0
    say('participantConnected', LUCIA)
    assert.deepEqual(sent, [{ is: { ask: true }, to: ['lucia'] }])
  })
  it('made, changed or put away in the call, everyone is told, once', () => {
    const { sent, say } = call()
    sent.length = 0
    keepFigure('mara', MINE)
    // Someone else's being heard of is no change of one's own.
    seeFigure('lucia', THEIRS)
    keepFigure('mara', null)
    assert.deepEqual(
      sent.map(({ is }) => is),
      [{ figure: MINE }, { figure: null }],
    )
    say('disconnected')
    keepFigure('mara', MINE)
    assert.equal(sent.length, 2, 'and nobody once one is out of it')
  })
  it('asks again where it wasn’t taken, a few times, and never once out of the call', async () => {
    // The figure and the ask of the beginning are refused, and the first time it is asked again.
    const { sent, say } = call({ refuses: 3 })
    for (const n of [0, 1]) {
      await Promise.resolve()
      await Promise.resolve()
      assert.equal(sent.length, 0, String(n))
      mock.timers.tick(2000)
    }
    assert.deepEqual(sent, [{ is: { ask: true }, to: undefined }])
    const gone = call({ refuses: 9 })
    gone.say('disconnected')
    await Promise.resolve()
    await Promise.resolve()
    mock.timers.tick(20_000)
    assert.equal(gone.sent.length, 0)
    say('disconnected')
  })
})
