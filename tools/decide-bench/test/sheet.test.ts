import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadCases } from '../src/cases.ts'
import { AGREED, CorrectionError, HEADER, applySheet, parseCsv, toSheet } from '../src/sheet.ts'

const CASES = loadCases(join(import.meta.dirname, '..', 'cases'))
const one = (use: string) => CASES.find((c) => c.use === use)!
const filled = (id: string, correction: string) => `${HEADER.join(',')}\n${id},x,x,x,x,x,"${correction}"\n`

test('the sheet has one row per case, readable back, with an empty correction column', () => {
  const rows = parseCsv(toSheet(CASES))
  assert.deepEqual(rows[0], HEADER)
  assert.equal(rows.length, CASES.length + 1)
  assert.ok(rows.slice(1).every((r) => r.length === HEADER.length && r[6] === ''))
  assert.deepEqual(
    rows.slice(1).map((r) => r[0]),
    CASES.map((c) => c.id),
  )
  const order = rows.find((r) => r[0] === one('order').id)
  assert.match(order?.[2] ?? '', /^Lead: .+ Waiting, in the rules order: /)
})

test('the second-pass sheet shows neither the draft nor its reason', () => {
  const rows = parseCsv(toSheet(CASES.slice(0, 5), true))
  assert.ok(rows.slice(1).every((r) => r[4] === '' && r[5] === ''))
})

test('csv: quotes, doubled quotes, commas and line breaks inside a cell are read', () => {
  assert.deepEqual(parseCsv('a,"b,1","say ""hi""","two\nlines"\r\nc,d\n'), [
    ['a', 'b,1', 'say "hi"', 'two\nlines'],
    ['c', 'd'],
  ])
})

test('a correction confirms or replaces a draft; an empty one leaves it a draft', () => {
  const w = one('weight')
  const f = one('followup')
  const o = one('order')
  if (o.use !== 'order') throw new Error('unreachable')
  assert.equal(applySheet(CASES, toSheet(CASES)).changed, 0)
  const confirmed = applySheet(CASES, filled(w.id, AGREED)).cases.find((c) => c.id === w.id)
  assert.deepEqual(confirmed?.label, { ...w.label, status: 'corrected' })
  const flipped = applySheet(CASES, filled(f.id, f.label.value ? 'No offer' : 'offer')).cases.find((c) => c.id === f.id)
  assert.deepEqual(flipped?.label, { value: !f.label.value, status: 'corrected', reason: 'Corrected by the owner.' })
  const reversed = [...o.label.value].toReversed()
  const reordered = applySheet(CASES, filled(o.id, reversed.join(' > '))).cases.find((c) => c.id === o.id)
  assert.deepEqual(reordered?.label.value, reversed)
  assert.equal(applySheet(CASES, filled(w.id, AGREED)).cases.filter((c) => c.label.status === 'corrected').length, 1)
})

test('a correction that cannot be read is reported and changes nothing', () => {
  const o = one('order')
  for (const [id, words] of [
    [one('weight').id, 'large'],
    [one('followup').id, 'yes'],
    [o.id, 'mention:999'],
    [o.id, ''.concat(...(o.use === 'order' ? [o.label.value[0] ?? '', ' > ', o.label.value[0] ?? ''] : []))],
    ['no-such-case', AGREED],
  ] as const) {
    assert.throws(() => applySheet(CASES, filled(id, words)), CorrectionError, `${id}: ${words}`)
  }
})
