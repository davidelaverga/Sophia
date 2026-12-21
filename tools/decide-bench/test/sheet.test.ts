import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadCases } from '../src/cases.ts'
import type { OrderCase } from '../src/cases.ts'
import { besideLead, movable } from '../src/play.ts'
import {
  AGREED,
  BLIND_HEADER,
  CorrectionError,
  DRAFTS_HEADER,
  applySheet,
  lettered,
  parseCsv,
  toBlindSheet,
  toDraftsSheet,
} from '../src/sheet.ts'

const CASES = loadCases(join(import.meta.dirname, '..', 'cases'))
const HELD = CASES.filter((c) => c.heldOut)
const TUNING = CASES.filter((c) => !c.heldOut)
const one = (use: string, heldOut: boolean) => CASES.find((c) => c.use === use && c.heldOut === heldOut)!
const order = (heldOut: boolean): OrderCase => {
  const c = one('order', heldOut)
  if (c.use !== 'order') throw new Error('unreachable')
  return c
}
const blind = (id: string, label: string) => `${BLIND_HEADER.join(',')}\n${id},x,x,x,"${label}"\n`
const drafts = (id: string, correction: string) => `${DRAFTS_HEADER.join(',')}\n${id},x,x,x,x,x,"${correction}"\n`

test('the blind sheet has one row per held-out case, an empty last column, and neither a draft nor a reason', () => {
  const text = toBlindSheet(HELD)
  const rows = parseCsv(text)
  assert.deepEqual(rows[0], BLIND_HEADER)
  assert.equal(rows.length, 65 + 1)
  assert.ok(rows.slice(1).every((r) => r.length === BLIND_HEADER.length && r[4] === ''))
  for (const c of HELD) {
    assert.ok(!text.includes(c.label.reason), c.id)
    // No id either: an id is not for a person, and the letters are dealt in the case's shuffled order.
    if (c.use === 'order') for (const s of c.input.candidates) assert.ok(!text.includes(s.id), c.id)
  }
  // An order row does not show what the rules or the draft would do with the movable items.
  const c = order(true)
  const row = rows.find((r) => r[0] === c.id)
  assert.match(row?.[2] ?? '', /^Lead card \(fixed\): .+ Yours to order, listed in no particular order: A = /)
  assert.ok(!/rules order/.test(text))
})

test('the letters of an order case follow the order the case holds its items in, not the rules order', () => {
  let differs = 0
  for (const c of CASES) {
    if (c.use !== 'order') continue
    const held = c.input.candidates.map((s) => s.id).filter((id) => movable(c).ids.includes(id))
    assert.deepEqual(
      lettered(c).map((l) => l.signals.id),
      held,
      c.id,
    )
    if (held.join() !== movable(c).ids.join()) differs += 1
  }
  assert.ok(differs > 80, String(differs))
})

test('the drafts sheet covers the tuning set, with the script’s guess and its reason, named as a script’s', () => {
  const rows = parseCsv(toDraftsSheet(TUNING))
  assert.deepEqual(rows[0], DRAFTS_HEADER)
  assert.equal(rows.length, 135 + 1)
  assert.match(DRAFTS_HEADER[4] ?? '', /script/)
  const c = order(false)
  const row = rows.find((r) => r[0] === c.id)
  assert.equal(row?.[5], c.label.reason)
  // The draft is shown in the sheet's letters, and writing it back gives the same label.
  const again = applySheet(CASES, drafts(c.id, row?.[4] ?? '')).cases.find((x) => x.id === c.id)
  assert.deepEqual(again?.label.value, c.label.value)
})

test('a reason never says the rules order is kept when the draft moved something', () => {
  let kept = 0
  for (const c of CASES) {
    // Only a draft carries the script's reason: the owner's own label may equal the rules order and says nothing of it.
    if (c.use !== 'order' || c.label.status !== 'draft') continue
    const same = besideLead(c, []).join() === c.label.value.join()
    assert.equal(c.label.reason.startsWith('The rules order is kept'), same, c.id)
    if (same) kept += 1
  }
  // Both sides must exist for the check to mean something. Under the owner's default order (19 December 2026) seven
  // drafts equal the rules order; under the order the drafts were made with it was twenty.
  assert.ok(kept > 3 && kept < 90, String(kept))
  assert.ok(CASES.some((c) => c.label.reason.includes('own-item rule')))
})

test('csv: quotes, doubled quotes, commas and line breaks inside a cell are read', () => {
  assert.deepEqual(parseCsv('a,"b,1","say ""hi""","two\nlines"\r\nc,d\n'), [
    ['a', 'b,1', 'say "hi"', 'two\nlines'],
    ['c', 'd'],
  ])
})

test('a blind label becomes the owner’s; an empty row leaves the case as it is', () => {
  assert.equal(applySheet(CASES, toBlindSheet(HELD)).changed, 0)
  assert.equal(applySheet(CASES, toDraftsSheet(TUNING)).changed, 0)
  const w = one('weight', true)
  const f = one('followup', true)
  const o = order(true)
  const weighed = applySheet(CASES, blind(w.id, 'Media')).cases.find((c) => c.id === w.id)
  assert.deepEqual(weighed?.label, { value: 'media', status: 'corrected', reason: 'Labelled by the owner.' })
  const offered = applySheet(CASES, blind(f.id, 'no offer')).cases.find((c) => c.id === f.id)
  assert.deepEqual(offered?.label, { value: false, status: 'corrected', reason: 'Labelled by the owner.' })
  // Letters, last first: the label is what the pilot would show for those picks, frozen items left in place.
  const places = movable(o).places
  const letters = lettered(o).toReversed().slice(0, places)
  const ordered = applySheet(CASES, blind(o.id, letters.map((l) => l.letter.toLowerCase()).join(' > '))).cases.find(
    (c) => c.id === o.id,
  )
  assert.deepEqual(
    ordered?.label.value,
    besideLead(
      o,
      letters.map((l) => l.signals.id),
    ),
  )
  assert.equal(ordered?.label.status, 'corrected')
  // One row touches one case: every other case keeps the label it had, the owner's or a draft.
  const others = applySheet(CASES, blind(w.id, 'media')).cases.filter((c) => c.id !== w.id)
  assert.deepEqual(
    others.map((c) => c.label),
    CASES.filter((c) => c.id !== w.id).map((c) => c.label),
  )
})

test('"ok" confirms a draft in the tuning set and is refused on a held-out case, on either sheet', () => {
  const t = one('weight', false)
  const confirmed = applySheet(CASES, drafts(t.id, AGREED)).cases.find((c) => c.id === t.id)
  assert.deepEqual(confirmed?.label, { ...t.label, status: 'corrected' })
  for (const use of ['order', 'weight', 'followup']) {
    const h = one(use, true)
    assert.throws(() => applySheet(CASES, drafts(h.id, AGREED)), /labelled blind/, use)
    assert.throws(() => applySheet(CASES, blind(h.id, AGREED)), /labelled blind/, use)
  }
})

test('an entry that cannot be read is reported and changes nothing', () => {
  const o = order(true)
  const first = lettered(o)[0]?.letter ?? 'A'
  for (const [id, words] of [
    [one('weight', true).id, 'large'],
    [one('followup', true).id, 'yes'],
    [o.id, 'Z'],
    [o.id, first],
    [o.id, Array.from({ length: movable(o).places }, () => first).join(' > ')],
    ['no-such-case', 'media'],
  ] as const) {
    assert.throws(() => applySheet(CASES, blind(id, words)), CorrectionError, `${id}: ${words}`)
  }
  assert.throws(() => applySheet(CASES, 'id,label\nweight-003,media\n'), /header is not one this benchmark writes/)
})
