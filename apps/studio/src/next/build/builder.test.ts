import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  fromTransport,
  ownerWords,
  placeWords,
  quotaView,
  readBuilder,
  resourceWords,
  type Builder,
} from './builder.ts'

const NOW = Date.parse('2026-12-19T12:00:00Z')
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString()
const answer = (over: object = {}) => ({
  resource: { tool: 'claude-code', plan: 'subscription' },
  owner: { label: 'Marco Pereira', isYou: false },
  quota: { percentLeft: 62, resetsAt: at(3) },
  environment: 'cloud',
  ...over,
})
const known = (value: unknown): Builder => {
  const who = readBuilder(value)
  assert.ok(typeof who !== 'string')
  return who
}

test('a subscription says what is left and when it resets, with no warning while there is room', () => {
  const b = known(answer())
  assert.equal(resourceWords(b), 'Claude Code · subscription')
  assert.equal(ownerWords(b), 'Marco Pereira')
  assert.equal(placeWords(b), 'In the cloud')
  assert.deepEqual(quotaView(b, NOW), { level: 'ok', percent: 62, says: '62% left, resets in 3 h', warning: null })
  assert.equal(b.source, 'simulated')
})

test('a low quota warns, and a spent one says nothing is left until the reset', () => {
  const low = quotaView(known(answer({ quota: { percentLeft: 20, resetsAt: at(2) } })), NOW)
  assert.equal(low?.level, 'low')
  assert.match(low?.warning ?? '', /is low: 20% left/u)
  assert.equal(quotaView(known(answer({ quota: { percentLeft: 21, resetsAt: at(2) } })), NOW)?.level, 'ok')
  const out = quotaView(known(answer({ quota: { percentLeft: 0, resetsAt: at(2) } })), NOW)
  assert.equal(out?.says, 'None left, resets in 2 h')
  assert.match(out?.warning ?? '', /nothing left in this window/u)
})

test('what is not reported is said so: no quota, no reset time, a reset already due, a number out of range', () => {
  const none = quotaView(known(answer({ quota: null })), NOW)
  assert.deepEqual(none, { level: 'unknown', percent: null, says: 'Not reported', warning: null })
  assert.equal(quotaView(known(answer({ quota: { percentLeft: 40 } })), NOW)?.says, '40% left, reset time not reported')
  assert.equal(
    quotaView(known(answer({ quota: { percentLeft: 40, resetsAt: at(-1) } })), NOW)?.says,
    '40% left, its reset is due',
  )
  assert.equal(quotaView(known(answer({ quota: { percentLeft: 140, resetsAt: 'soon' } })), NOW)?.percent, 100)
  assert.equal(quotaView(known(answer({ quota: { percentLeft: 'lots' } })), NOW)?.level, 'unknown')
})

test('a resource that is not a subscription shows nothing about quota, whatever the answer carries', () => {
  const b = known(answer({ resource: { tool: 'claude-code', plan: 'metered' }, environment: 'vm' }))
  assert.equal(quotaView(b, NOW), null)
  assert.equal(b.quota, null)
  assert.equal(resourceWords(b), 'Claude Code · pay as you go')
  assert.equal(placeWords(b), 'A virtual machine')
  assert.equal(quotaView(known(answer({ resource: { tool: 'codex' } })), NOW), null)
})

test('the owner is you, a name, or an owner not named; their computer is said as theirs', () => {
  const mine = known(answer({ owner: { label: 'Mina', isYou: true }, environment: 'owner_computer' }))
  assert.equal(ownerWords(mine), 'You')
  assert.equal(placeWords(mine), 'Your computer')
  const theirs = known(answer({ environment: 'owner_computer' }))
  assert.equal(placeWords(theirs), 'Marco Pereira’s computer')
  const unnamed = known(answer({ owner: null, environment: 'somewhere' }))
  assert.equal(ownerWords(unnamed), 'An owner of this project')
  assert.equal(placeWords(unnamed), 'Not said')
})

test('no resource in the answer is «not picked yet», never an invented one', () => {
  assert.equal(readBuilder({ resource: null }), 'unpicked')
  assert.equal(readBuilder(null), 'unpicked')
  assert.equal(readBuilder({ resource: { tool: '  ' } }), 'unpicked')
  assert.equal(known(answer({ resource: { tool: 'cursor', name: 'Cursor' } })).name, 'Cursor')
})

test('the real record says only its transport: an owner’s own Codex on their computer, nothing about quota', () => {
  const b = fromTransport('manual_owner_codex')
  assert.ok(typeof b !== 'string')
  assert.equal(b.source, 'live')
  assert.equal(resourceWords(b), 'Codex')
  assert.equal(ownerWords(b), 'An owner of this project')
  assert.equal(placeWords(b), 'An owner’s computer')
  assert.equal(quotaView(b, NOW), null)
  assert.equal(fromTransport(undefined), 'unserved')
  assert.equal(fromTransport('something_new'), 'unserved')
})
