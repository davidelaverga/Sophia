import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DOCK, herState, offersFloor, PILOT, TODAY } from './dock-words.ts'
import type { FloorView } from './room-view.ts'
import { sophiaView, type SophiaContext, type SophiaSignal } from './sophia-view.ts'

const floor = (more: Partial<FloorView> = {}): FloorView => ({
  holder: null,
  mine: false,
  canTake: true,
  passTargets: [],
  ...more,
})
const marco = floor({ holder: { identity: 'm', name: 'Marco Ruiz', present: true }, canTake: false })

describe('what the room’s controls are called', () => {
  it('is today’s unless the pilot is on', () => {
    assert.equal(DOCK, TODAY)
    assert.equal(TODAY.ask(floor()), 'Speak with Sophia')
    assert.equal(TODAY.said, false)
  })

  it('on the pilot says whom Sophia would hear: whoever has the floor, or whoever asks', () => {
    assert.equal(PILOT.ask(floor()), 'Let Sophia hear you')
    assert.equal(
      PILOT.ask(floor({ holder: { identity: 'me', name: 'Mara', present: true }, mine: true })),
      'Let Sophia hear you',
    )
    assert.equal(PILOT.ask(marco), 'Let Sophia hear Marco')
    assert.equal(PILOT.pass('Marco'), PILOT.ask(marco))
    assert.equal(PILOT.askTip(marco), 'Of everyone here she’ll hear only Marco. Everyone hears her answers')
  })

  it('on the pilot doesn’t offer the floor by itself while she isn’t in, but for one that somebody left with it', () => {
    assert.equal(offersFloor(floor(), 'none', true), false)
    assert.equal(offersFloor(floor(), 'open', true), true)
    // Somebody else has it: there is nothing to press.
    assert.equal(offersFloor(marco, 'open', true), false)
    const left = floor({ holder: { identity: 'm', name: 'Marco', present: false } })
    assert.equal(offersFloor(left, 'none', true), true)
    assert.equal(offersFloor(floor(), 'none', false), true)
  })

  it('on the pilot says what one joins, and with whom', () => {
    assert.equal(TODAY.join(['Lucía']), 'Join the room')
    assert.equal(PILOT.join(null), 'Join the call')
    assert.equal(PILOT.join([]), 'Join the call')
    assert.equal(PILOT.join(['Lucía Ortega']), 'Join the call with Lucía')
    assert.equal(PILOT.join(['Lucía', 'Tomás']), 'Join the call with Lucía and Tomás')
    assert.equal(PILOT.join(['Lucía', 'Tomás', 'Noor', 'Inés']), 'Join the call with Lucía and 3 more')
    // Where that has no room, how many they are; one by name has it.
    assert.equal(PILOT.joinShort(['Lucía', 'Tomás', 'Noor', 'Inés']), 'Join the call with 4 people')
    assert.deepEqual([null, [], ['Lucía']].map(PILOT.joinShort), [null, null, null])
  })
})

const NONE = {
  exchangeId: null,
  exchange: 'none',
  pauseReason: null,
  voice: 'not_connected',
  inputActorId: null,
  inputEpoch: null,
  playbackEpoch: null,
  observationEpoch: null,
  allowVision: false,
  looking: null,
  reason: null,
  reportedAt: null,
} as const
const OPEN = { ...NONE, exchangeId: 'e', exchange: 'open', voice: 'ready' } as const
const context = (more: Partial<SophiaContext> = {}): SophiaContext => ({
  inCall: true,
  reconnecting: false,
  audioBlocked: false,
  holderName: 'Marco',
  holderIsMe: false,
  myMicOn: true,
  working: false,
  nameOf: (id) => id,
  ...more,
})
const signal = (more: Partial<SophiaSignal> = {}): SophiaSignal => ({
  input: 'admitted',
  output: undefined,
  audible: false,
  ...more,
})
type Presence = Parameters<typeof sophiaView>[0]
const state = (presence: Presence, heard: SophiaSignal | null, more: Partial<SophiaContext> = {}) =>
  herState(sophiaView(presence, heard, context(more)))

/** What is said while she hears nobody. */
const says = (is: ReturnType<typeof state>) => {
  assert.equal(is.hears, false)
  return is.says
}

describe('what is said of Sophia beside her name', () => {
  it('is that she isn’t listening until she is asked in, and whom she hears from then on', () => {
    assert.deepEqual(state(NONE, null), { says: 'not listening', hears: false })
    // Whoever isn't heard is told so: three readers of three thought they were.
    assert.deepEqual(state(OPEN, signal()), { says: 'hears Marco, not you', hears: true })
    assert.deepEqual(state(OPEN, signal(), { holderIsMe: true }), { says: 'hears only you', hears: true })
  })

  it('never says that she hears someone whose microphone is off', () => {
    const muted = state(OPEN, signal(), { holderIsMe: true, myMicOn: false })
    assert.deepEqual(muted, { says: 'can’t hear you: your mic is off', hears: false })
  })

  it('has words for every other way she can be, and she hears nobody in any of them', () => {
    assert.equal(says(state(OPEN, signal({ output: 'playing', audible: true }))), 'speaking')
    assert.equal(says(state(OPEN, signal({ output: 'responding' }))), 'answering…')
    assert.equal(says(state(OPEN, null)), 'joining…')
    assert.equal(says(state(OPEN, signal({ input: 'settling' }))), 'about to hear Marco')
    assert.equal(says(state(OPEN, signal({ input: undefined }))), 'not listening yet')
    assert.equal(says(state(OPEN, signal({ input: undefined }), { holderName: null })), 'not listening yet')
    assert.equal(
      says(state({ ...OPEN, exchange: 'paused', pauseReason: 'guest' }, signal())),
      'paused while a guest is here',
    )
    assert.equal(says(state({ ...OPEN, exchange: 'paused', pauseReason: 'holder_left' }, signal())), 'paused')
    assert.equal(says(state({ ...OPEN, voice: 'unavailable' }, signal())), 'can’t hear anyone now')
    assert.equal(says(state({ ...OPEN, voice: 'recovering' }, signal())), 'reconnecting…')
    assert.equal(says(state(OPEN, signal(), { inCall: false })), 'in the conversation')
  })
})
