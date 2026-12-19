import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  fromTransport,
  ownerWords,
  placeWords,
  quotaView,
  readBuilder,
  resourceWords,
  settleWho,
  UNKNOWN_PLACE,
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
  assert.equal(low?.says, 'Low: 20% left, resets in 2 h')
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
  for (const bad of [140, -5, Number.NaN, 'lots']) {
    const view = quotaView(known(answer({ quota: { percentLeft: bad, resetsAt: 'soon' } })), NOW)
    assert.deepEqual(view, { level: 'unknown', percent: null, says: 'Not reported', warning: null })
  }
  // A reset time is a whole timestamp with its zone: a bare number or date is not one.
  for (const bad of ['1', '2026-12-19', '2026-12-19T15:00:00']) {
    const says = quotaView(known(answer({ quota: { percentLeft: 40, resetsAt: bad } })), NOW)?.says
    assert.equal(says, '40% left, reset time not reported')
  }
})

test('a share is never rounded into a false statement: none only at nothing, a sliver is under 1%, 99.6 is 99', () => {
  const view = (percentLeft: number) => quotaView(known(answer({ quota: { percentLeft, resetsAt: at(3) } })), NOW)
  assert.equal(view(0.4)?.says, 'Low: Under 1% left, resets in 3 h')
  assert.equal(view(0.4)?.level, 'low')
  assert.equal(view(0.4)?.percent, 1)
  assert.match(view(0.4)?.warning ?? '', /is low: under 1% left/u)
  assert.equal(view(99.6)?.says, '99% left, resets in 3 h')
  assert.equal(view(100)?.says, '100% left, resets in 3 h')
  assert.equal(view(0)?.level, 'out')
})

test('reset words in minutes, hours and days; past its reset the figure is the old window’s and warns of nothing', () => {
  const view = (hours: number, percentLeft = 8) =>
    quotaView(known(answer({ quota: { percentLeft, resetsAt: at(hours) } })), NOW)
  assert.equal(view(0.5, 62)?.says, '62% left, resets in 30 min')
  assert.match(view(50, 62)?.says ?? '', /^62% left, resets in 2 d/u)
  assert.equal(view(0.005, 62)?.says, '62% left, resets in a moment')
  assert.deepEqual(view(-1), {
    level: 'unknown',
    percent: null,
    says: '8% was left before its reset, now due',
    warning: null,
  })
  assert.equal(view(-1, 0)?.says, 'None was left before its reset, now due')
  assert.equal(quotaView(known(answer({ quota: { resetsAt: at(-1) } })), NOW)?.says, 'Not reported, its reset is due')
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
  const unnamed = known(answer({ owner: null, environment: undefined }))
  assert.equal(ownerWords(unnamed), 'An owner of this project')
  assert.equal(placeWords(unnamed), 'Not said')
  // A kind this page does not know was still said: it is not called unsaid, and a plan not known keeps its word.
  assert.equal(placeWords(known(answer({ environment: 'container' }))), UNKNOWN_PLACE)
  const plan = known(answer({ resource: { tool: 'codex', plan: 'team' } }))
  assert.equal(resourceWords(plan), 'Codex · a plan this page does not know yet')
  assert.equal(quotaView(plan, NOW), null)
})

test('no resource in the answer is «not picked yet», never an invented one', () => {
  assert.equal(readBuilder({ resource: null }), 'unpicked')
  // Only an answer that says so: an error page, a list or another shape says nothing about Build's choice.
  for (const body of [null, [], '<html>', { error: 'x' }, { resource: { tool: '  ' } }, { resource: 'codex' }]) {
    assert.equal(readBuilder(body), 'unserved')
  }
  assert.equal(known(answer({ resource: { tool: 'cursor', name: 'Cursor' } })).name, 'Cursor')
  // A tool named like something every object has is a name, not that thing.
  for (const tool of ['constructor', 'toString', '__proto__']) {
    assert.equal(known(answer({ resource: { tool } })).name, tool)
  }
})

test('the record wins over a simulated answer: the same tool adds what it leaves out, another tool is not shown', () => {
  const live = fromTransport('manual_owner_codex')
  const codex = known(answer({ resource: { tool: 'codex', plan: 'subscription' } }))
  assert.equal(settleWho(codex, 'manual_owner_codex'), codex)
  assert.deepEqual(settleWho(known(answer()), 'manual_owner_codex'), live)
  assert.deepEqual(settleWho('unpicked', 'manual_owner_codex'), live)
  assert.deepEqual(settleWho(undefined, 'manual_owner_codex'), live)
  // Before a handoff there is no record to contradict: the answer stands, and a failed read says nothing.
  const before = known(answer())
  assert.equal(settleWho(before, undefined), before)
  assert.equal(settleWho('unpicked', undefined), 'unpicked')
  assert.equal(settleWho(undefined, undefined), 'unserved')
})

test('the real record says only its transport: an owner’s own Codex by hand, no machine and nothing about quota', () => {
  const b = fromTransport('manual_owner_codex')
  assert.ok(typeof b !== 'string')
  assert.equal(b.source, 'live')
  assert.equal(resourceWords(b), 'Codex')
  assert.equal(ownerWords(b), 'An owner of this project')
  assert.equal(b.place, null)
  assert.equal(placeWords(b), 'In an owner’s own checkout, by hand')
  assert.equal(quotaView(b, NOW), null)
  assert.equal(fromTransport(undefined), 'unserved')
  assert.equal(fromTransport('something_new'), 'unserved')
})
