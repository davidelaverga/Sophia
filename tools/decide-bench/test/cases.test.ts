import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkContext } from '../../../apps/studio/src/next/decide/port.ts'
import { CaseError, MAX_REASON, USES, loadCases, readCase } from '../src/cases.ts'
import { placeQuestion } from '../../../apps/studio/src/next/decide/ask-order.ts'
import { KIND_ORDER } from '../../../apps/studio/src/next/decide/rules.ts'
import type { OrderCase } from '../src/cases.ts'
import { besideLead, movable, playCase, rulesOrder } from '../src/play.ts'
import { signalsText } from '../src/adapters/wire.ts'
import { ShapeError } from '../src/shape.ts'

const CASES = loadCases(join(import.meta.dirname, '..', 'cases'))
const ORDER = CASES.flatMap((c) => (c.use === 'order' ? [c] : []))
const weight = (over: Record<string, unknown> = {}, input: Record<string, unknown> = {}) => ({
  id: 'weight-x',
  use: 'weight',
  heldOut: false,
  input: { hasPreview: true, changedElements: 2, firstVersion: false, beside: 1, phone: false, ...input },
  label: { value: 'media', status: 'draft', reason: 'A reason.' },
  ...over,
})

test('the cases on disk: about 200 across the three uses, a third held out, every label a draft or the owner’s', () => {
  assert.equal(CASES.length, 200)
  assert.deepEqual(
    USES.map((use) => CASES.filter((c) => c.use === use).length),
    [100, 50, 50],
  )
  assert.equal(CASES.filter((c) => c.heldOut).length, 65)
  for (const use of USES) assert.ok(CASES.some((c) => c.use === use && c.heldOut))
})

test('an order label is reachable by moving the tail only: it never names the lead and never moves a frozen item', () => {
  for (const c of ORDER) {
    const lead = rulesOrder(c)[0]?.id
    const free = new Set(movable(c).ids)
    assert.ok(lead !== undefined && !c.label.value.includes(lead), c.id)
    assert.equal(new Set(c.label.value).size, c.label.value.length, c.id)
    // Replaying the label's movable ids as picks must give the label back: frozen items are where the rules put them.
    assert.deepEqual(
      besideLead(
        c,
        c.label.value.filter((id) => free.has(id)),
      ),
      [...c.label.value],
      c.id,
    )
  }
})

test('order cases leave room to be wrong: most hold six or more, each has free places and something to move', () => {
  assert.ok(ORDER.filter((c) => c.input.candidates.length >= 6).length >= 80)
  for (const c of ORDER) {
    const { ids, places } = movable(c)
    assert.ok(ids.length >= 2 && places >= 1, c.id)
  }
  // Hard cases are hard: where the rules freeze an item beyond the lead’s default, the tail still has to move sometimes.
  const frozenAhead = ORDER.filter((c) =>
    c.input.candidates.some((s) => s.blocksOthers || (s.expiresInMin ?? 99999) <= 60),
  )
  assert.ok(frozenAhead.length >= 10)
  assert.ok(frozenAhead.some((c) => besideLead(c, []).join() !== c.label.value.join()))
})

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(strings)
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(strings)
  return []
}

test('no case carries personal content: every string in an input is a kind or an opaque id of that kind', () => {
  for (const c of CASES) {
    assert.ok(c.label.reason.length <= MAX_REASON && !c.label.reason.includes('\n'), c.id)
    // A note is a template sentence: no capitalised word after the first, apart from the product’s own "Build".
    assert.doesNotMatch(c.label.reason.replaceAll('Build', 'build').slice(1), /\s[A-Z][a-z]/, c.id)
    if (c.use !== 'order') {
      assert.deepEqual(strings(c.input), [], c.id)
      continue
    }
    for (const s of c.input.candidates) {
      assert.ok(KIND_ORDER.includes(s.kind), c.id)
      assert.match(s.id, /^[a-z-]+:[a-z0-9]{4}$/, c.id)
      assert.equal(s.id.split(':')[0], s.kind, c.id)
    }
    // The lead the labeller was shown is one of the case's own ids.
    assert.ok(c.input.lead === undefined || c.input.candidates.some((s) => s.id === c.input.lead), c.id)
    assert.equal(strings(c.input).length, c.input.candidates.length * 2 + (c.input.lead === undefined ? 0 : 1), c.id)
  }
})

const token = (id: string): string => id.split(':')[1] ?? ''

type Pick = (choices: readonly string[], place: number, c: OrderCase) => string

async function score(pick: Pick): Promise<{ right: number; wrong: number }> {
  let right = 0
  let wrong = 0
  for (const c of ORDER) {
    // Items go out by position; a shortcut picks among the ids that stand there, so an id that hinted would still show.
    const { ids } = movable(c)
    const outcome = await playCase(c, (questions) =>
      Promise.resolve(
        questions.map((_, i) => ({ type: 'choice' as const, choice: `c${String(ids.indexOf(pick(ids, i, c)))}` })),
      ),
    )
    if (outcome.correct) right += 1
    if (outcome.wrongAction === true) wrong += 1
  }
  return { right, wrong }
}

/** mulberry32: the same seed gives the same guesses. */
function seeded(seed: number): () => number {
  let at = seed
  return () => {
    at = (at + 0x6d2b79f5) | 0
    let t = Math.imul(at ^ (at >>> 15), 1 | at)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The offered ids in the order the case holds them. */
const caseOrder = (choices: readonly string[], c: OrderCase): string[] =>
  c.input.candidates.map((s) => s.id).filter((id) => choices.includes(id))

/** A guess for each case, the same for the same seed: one item lifted over the rest, or a whole order drawn at random. */
const guessing =
  (seed: number, shape: 'one' | 'order'): Pick =>
  (choices, i, c) => {
    const random = seeded(seed * 1000 + ORDER.indexOf(c))
    const drawn = choices.map((id) => ({ id, key: random() })).toSorted((a, b) => a.key - b.key)
    return drawn[shape === 'one' ? 0 : i]?.id ?? ''
  }

/** What 95 of 100 rounds of guessing in this shape do not beat: the most right, the fewest wrong. */
async function luck(shape: 'one' | 'order'): Promise<{ right: number; wrong: number }> {
  const rounds = []
  for (let seed = 1; seed <= 200; seed++) rounds.push(await score(guessing(seed, shape)))
  const right = rounds.map((r) => r.right).toSorted((a, b) => b - a)
  const wrong = rounds.map((r) => r.wrong).toSorted((a, b) => a - b)
  const at = Math.floor(rounds.length * 0.05)
  return { right: right[at] ?? 0, wrong: wrong[at] ?? 0 }
}

test('an id or a position says nothing about the label: no shortcut policy beats guessing on the order', async () => {
  // Held against guessing, not against the rules: a default order may itself sit far from the labels. Each shortcut is
  // held against guesses of its own shape, since lifting one item leaves the rest in the rules order.
  const shortcuts: Record<'one' | 'order', Record<string, Pick>> = {
    one: {
      'the last offered': (choices) => choices.at(-1) ?? '',
      'the smallest id token': (choices) => choices.toSorted((a, b) => token(a).localeCompare(token(b)))[0] ?? '',
      'the largest id token': (choices) => choices.toSorted((a, b) => token(b).localeCompare(token(a)))[0] ?? '',
    },
    order: {
      'the offered, reversed': (choices, i) => choices[choices.length - 1 - i] ?? '',
      'the order the case holds them': (choices, i, c) => caseOrder(choices, c)[i] ?? '',
      'the case order, reversed': (choices, i, c) => caseOrder(choices, c).toReversed()[i] ?? '',
    },
  }
  for (const shape of ['one', 'order'] as const) {
    const best = await luck(shape)
    for (const [name, pick] of Object.entries(shortcuts[shape])) {
      const got = await score(pick)
      const said = `${name}: ${JSON.stringify(got)}, guessing at best ${JSON.stringify(best)}`
      assert.ok(got.right <= best.right && got.wrong >= best.wrong, said)
    }
  }
})

test('every request a case makes passes the port’s own context check, and is one request', async () => {
  for (const c of CASES) {
    let requests = 0
    await playCase(c, (questions, context) => {
      requests += 1
      checkContext(context)
      return Promise.resolve(
        questions.map((q) =>
          q.type === 'predicate'
            ? { type: 'predicate' as const, probability: 1 }
            : { type: 'choice' as const, choice: q.type === 'choice' ? (q.choices[0] ?? '') : '' },
        ),
      )
    })
    assert.equal(requests, 1, c.id)
  }
})

test('an order case asks what Home asks: items by position with Home’s own signals, never an id or the project’s events', async () => {
  for (const c of ORDER) {
    await playCase(c, (questions, context) => {
      const { ids, places } = movable(c)
      assert.equal(questions.length, places)
      const positions = ids.map((_, i) => `c${String(i)}`)
      for (const [i, q] of questions.entries()) {
        assert.deepEqual({ ...q, id: '' }, { ...placeQuestion(i + 1, positions), id: '' })
      }
      const text = JSON.stringify([questions.map((q) => ({ ...q, id: '' })), context])
      for (const item of c.input.candidates) assert.ok(!text.includes(item.id), c.id)
      assert.ok(!text.includes('activity'))
      assert.equal(context['c0.kind'], ids[0]?.split(':')[0])
      assert.ok(signalsText(context).length > 0) // within what one request is budgeted for
      return Promise.resolve(questions.map(() => ({ type: 'choice' as const, choice: 'c1' })))
    })
  }
})

test('the model’s pick by position is the item that stood there', async () => {
  const c = ORDER.find((x) => movable(x).ids.length > 2)
  assert.ok(c)
  const outcome = await playCase(c, (questions) =>
    Promise.resolve(questions.map(() => ({ type: 'choice' as const, choice: 'c1' }))),
  )
  assert.equal(outcome.got, besideLead(c, [movable(c).ids[1] ?? '']).join(' '))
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
