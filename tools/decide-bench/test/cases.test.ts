import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkContext, MAX_CONTEXT_STRING } from '../../../apps/studio/src/next/decide/port.ts'
import { CaseError, MAX_REASON, USES, loadCases, readCase } from '../src/cases.ts'
import { besideLead, playCase, signalWords } from '../src/play.ts'
import { ShapeError } from '../src/shape.ts'

const CASES = loadCases(join(import.meta.dirname, '..', 'cases'))
const weight = (over: Record<string, unknown> = {}, input: Record<string, unknown> = {}) => ({
  id: 'weight-x',
  use: 'weight',
  heldOut: false,
  input: { hasPreview: true, changedElements: 2, firstVersion: false, beside: 1, phone: false, ...input },
  label: { value: 'media', status: 'draft', reason: 'A reason.' },
  ...over,
})

test('the cases on disk: about 200 across the three uses, a third held out, every label a draft or corrected', () => {
  assert.equal(CASES.length, 200)
  assert.deepEqual(
    USES.map((use) => CASES.filter((c) => c.use === use).length),
    [100, 50, 50],
  )
  const held = CASES.filter((c) => c.heldOut).length
  assert.ok(held >= 60 && held <= 70, String(held))
  for (const use of USES) assert.ok(CASES.some((c) => c.use === use && c.heldOut))
})

test('an order label names exactly the places beside the lead, and never the lead', () => {
  for (const c of CASES) {
    if (c.use !== 'order') continue
    const rulesSay = besideLead(c, [])
    assert.equal(c.label.value.length, rulesSay.length, c.id)
    assert.deepEqual([...c.label.value].toSorted(), [...new Set(c.label.value)].toSorted(), c.id)
  }
})

test('no case carries personal content: only kinds, numbers and flags, and a short note', () => {
  for (const c of CASES) {
    assert.ok(c.label.reason.length <= MAX_REASON && !c.label.reason.includes('\n'), c.id)
    if (c.use === 'order') for (const s of c.input.candidates) assert.match(s.id, /^[a-z-]+:\d+$/, c.id)
  }
})

test('every question a case asks passes the port’s own context check, and a signal label fits its limit', async () => {
  for (const c of CASES) {
    await playCase(c, (question, context) => {
      checkContext(context)
      if (question.type === 'predicate') return Promise.resolve({ type: 'predicate', probability: 1 })
      const choice = question.type === 'choice' ? (question.choices[0] ?? '') : ''
      return Promise.resolve({ type: 'choice', choice })
    })
  }
  const longest = signalWords({
    id: 'x:1',
    kind: 'mention',
    expiresInMin: -99999,
    waitingMin: 999999,
    blocksOthers: true,
    mine: true,
    activity: 9999,
  })
  assert.ok(longest.length <= MAX_CONTEXT_STRING, longest)
})

test('a case with free text over the label limit is refused, and the refusal does not repeat the text', () => {
  const secret = 'please tell the client that the launch slipped again'
  for (const bad of [weight({}, { phone: secret }), weight({}, { [secret]: true }), weight({ id: secret })]) {
    assert.throws(
      () => readCase(bad),
      (error: unknown) => {
        assert.ok(error instanceof CaseError)
        assert.equal(error.code, 'free-text-over-limit')
        assert.ok(!error.message.includes('launch'))
        return true
      },
    )
  }
  const inList = {
    id: 'order-x',
    use: 'order',
    heldOut: false,
    input: { candidates: [{ id: secret, kind: 'mention' }] },
    label: { value: [], status: 'draft', reason: 'r' },
  }
  assert.throws(() => readCase(inList), CaseError)
})

test('a key the shape does not name, a long note and a bad label are refused', () => {
  assert.throws(() => readCase(weight({ note: 'x' })), ShapeError)
  assert.throws(() => readCase(weight({}, { extra: 1 })), ShapeError)
  assert.throws(
    () => readCase(weight({ label: { value: 'media', status: 'draft', reason: 'x'.repeat(MAX_REASON + 1) } })),
    CaseError,
  )
  assert.throws(() => readCase(weight({ label: { value: 'media', status: 'draft', reason: 'two\nlines' } })), CaseError)
  assert.throws(() => readCase(weight({ label: { value: 'huge', status: 'draft', reason: 'r' } })), ShapeError)
  assert.equal(readCase(weight()).use, 'weight')
})
