// The adaptive Home's pure parts: the corrections and what is kept of them, "why this", the feedback log, the tools each
// card offers, and the view with a decision and corrections applied (GUARANTEES.md 6, 8, 11, 12).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { NO_CORRECTIONS, corrected } from '../decide/guarantees.ts'
import type { Corrections } from '../decide/guarantees.ts'
import { groupsOf, itemsFor, toolsFor } from './card-tools.ts'
import {
  KEPT,
  bringBack,
  correctionsIn,
  correctionsKey,
  keptIn,
  moveBefore,
  moveTo,
  parseCorrections,
  parseVisit,
  pin,
  setAside,
  step,
  trimmed,
  undoAside,
  unpin,
  visitKey,
} from './corrections.ts'
import { FEEDBACK_KEPT, feedbackKey, memoryLog, storedLog } from './feedback.ts'
import type { FeedbackEntry } from './feedback.ts'
import { advance } from './home-track.ts'
import { homeView } from './home-view.ts'
import { FIVE, NOW, at, need, project } from './test-support.ts'
import { toCandidates } from './to-candidates.ts'
import { FRESH_WHY, MOVED_WHY, PINNED_WHY, SUGGESTED_WHY, hardWhy, plainWhy, span, whyThis } from './why.ts'

const D = 'decision:decision:d1'
const G = 'guest:guest:g1'
const P = 'permission:permission:w1'
const M = 'mention:mention:m1'
const R = 'reply:reply:t9'
/** mulberry32: the same seed gives the same rounds. */
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const NO_MARKS = { pinned: false, moved: false, fresh: false, suggested: false }

const cands = (needs = FIVE, now = NOW) => toCandidates(needs, [project()], now, 'simulated').candidates
const input = (corrections: Corrections, proposal: readonly string[] | null = null, needs = FIVE) => ({
  candidates: cands(needs),
  dropped: 0,
  now: NOW,
  letGo: new Set<string>(),
  adaptive: { corrections, proposal, lastVisit: null },
})
/** The parts of a card's sentence long enough to be someone's words. */
const wordsOf = (c: { sentence: readonly { text: string }[] }) =>
  c.sentence.map((part) => part.text.trim()).filter((text) => text.length >= 8)
const shown = (v: ReturnType<typeof homeView>) => [v.lead?.id, ...v.beside.map((c) => c.id)]
const store = () => {
  const held = new Map<string, string>()
  return { held, getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => void held.set(k, v) }
}

/** An order of ids with the corrections applied. */
const show = (order: readonly string[], c: Corrections) =>
  corrected(
    order.map((id) => ({ id })),
    c,
  ).map((x) => x.id)

describe('corrections', () => {
  it('pin, unpin, not this and bring back are each other’s undo, and a pin leaves with a card set aside', () => {
    const pinned = pin(pin(NO_CORRECTIONS, 'a'), 'b')
    assert.deepEqual(pinned.pinned, ['a', 'b'])
    assert.deepEqual(pin(pinned, 'a').pinned, ['b', 'a'])
    assert.deepEqual(unpin(pinned, 'a').pinned, ['b'])
    const aside = setAside(pinned, 'a')
    assert.deepEqual([aside.pinned, aside.aside], [['b'], ['a']])
    assert.deepEqual(pin(aside, 'a').aside, [])
    assert.deepEqual(bringBack(aside, 'a').aside, [])
  })
  it('a move withdraws its opposite, and moving a card onto itself is nothing', () => {
    const one = moveBefore(NO_CORRECTIONS, 'a', 'b')
    assert.deepEqual(moveBefore(one, 'b', 'a').before, [['b', 'a']])
    assert.equal(moveBefore(one, 'a', 'a'), one)
  })
  it('moveTo and step: one word for each card passed, either way; pins trade among pins only', () => {
    const order = ['a', 'b', 'c', 'd']
    assert.deepEqual(moveTo(NO_CORRECTIONS, order, 'd', 'b').before, [
      ['d', 'b'],
      ['d', 'c'],
    ])
    assert.deepEqual(moveTo(NO_CORRECTIONS, order, 'a', 'c').before, [
      ['b', 'a'],
      ['c', 'a'],
    ])
    assert.deepEqual(step(NO_CORRECTIONS, order, 'b', 1).before, [['c', 'b']])
    assert.equal(step(NO_CORRECTIONS, order, 'a', -1), NO_CORRECTIONS)
    assert.equal(step(NO_CORRECTIONS, order, 'd', 1), NO_CORRECTIONS)
    assert.equal(step(NO_CORRECTIONS, order, 'zz', 1), NO_CORRECTIONS)
    const pins: Corrections = { ...NO_CORRECTIONS, pinned: ['a', 'b', 'c'] }
    assert.deepEqual(moveTo(pins, ['a', 'b', 'c'], 'a', 'c').pinned, ['b', 'c', 'a'])
    assert.deepEqual(moveTo(pins, ['a', 'b', 'c'], 'c', 'a').pinned, ['c', 'a', 'b'])
    assert.equal(moveTo({ ...pins, pinned: ['a'] }, order, 'a', 'c').before.length, 0)
  })
  it('any run of moves gives exactly the order asked for, settles at once, and comes out again on a reload', () => {
    const random = seeded(3)
    const base = ['a', 'b', 'c', 'd', 'e']
    for (let round = 0; round < 1500; round++) {
      let c = NO_CORRECTIONS
      let order = base
      for (let n = 0; n < 8; n++) {
        const id = base[Math.floor(random() * 5)] ?? 'a'
        const target = base[Math.floor(random() * 5)] ?? 'a'
        const want = order.filter((other) => other !== id)
        want.splice(order.indexOf(target), 0, id)
        c = moveTo(c, order, id, target)
        order = show(order, c)
        assert.deepEqual(order, want, `${id} onto ${target}`)
        assert.deepEqual(show(order, c), order)
        assert.deepEqual(show(base, parseCorrections(JSON.stringify(c))), order)
      }
    }
  })
  it('a contradiction kept by an older page is read back as words that can all hold', () => {
    const kept = JSON.stringify({
      before: [
        ['a', 'b'],
        ['b', 'c'],
        ['c', 'a'],
      ],
    })
    assert.deepEqual(parseCorrections(kept).before, [
      ['b', 'c'],
      ['c', 'a'],
    ])
  })
  it('keeps the latest sixty, and forgets what has gone before what a person can still see', () => {
    let c = NO_CORRECTIONS
    for (let n = 0; n < KEPT + 5; n++) c = setAside(pin(moveBefore(c, `a${n}`, `b${n}`), `p${n}`), `s${n}`)
    const cut = trimmed(c, new Set(['s0', 'p1']))
    assert.deepEqual([cut.pinned.length, cut.aside.length], [KEPT, KEPT])
    assert.ok(cut.aside.includes('s0') && cut.pinned.includes('p1'))
    assert.ok(!cut.aside.includes('s1') && !cut.pinned.includes('p0'))
    assert.equal(trimmed(moveBefore(NO_CORRECTIONS, 'a', 'b'), new Set()).before.length, 1)
  })
  it('undoing "not this" gives the card back its pin, where it was among the pins', () => {
    const was = pin(pin(pin(NO_CORRECTIONS, 'a'), 'b'), 'c')
    const back = undoAside(setAside(was, 'b'), 'b', was.pinned)
    assert.deepEqual([back.pinned, back.aside], [['a', 'b', 'c'], []])
    const plain = undoAside(setAside(was, 'x'), 'x', was.pinned)
    assert.deepEqual(plain.pinned, ['a', 'b', 'c'])
  })
  it('reads back only lists of ids: anything else is nothing, and no word of a card is ever in it', () => {
    const kept = JSON.stringify({ pinned: ['a', 7, '', 'a'], aside: 'x', before: [['a', 'b'], ['c'], 'no', [1, 2]] })
    assert.deepEqual(parseCorrections(kept), { ...NO_CORRECTIONS, pinned: ['a'], before: [['a', 'b']] })
    for (const bad of [null, 'not json', '7', 'null', '[]']) assert.deepEqual(parseCorrections(bad).pinned, [])
    assert.equal(parseCorrections(JSON.stringify({ pinned: ['x'.repeat(201)] })).pinned.length, 0)
    assert.deepEqual(parseVisit(JSON.stringify(['a', 3, 'b'])), ['a', 'b'])
    assert.equal(parseVisit('{}'), null)
    assert.equal(parseVisit(null), null)
    assert.equal(parseVisit('nope'), null)
    const text = JSON.stringify(pin(setAside(moveBefore(NO_CORRECTIONS, D, G), M), P))
    for (const c of cands()) for (const part of wordsOf(c)) assert.ok(!text.includes(part))
  })
  it('starts each change from what another tab kept, and from its own once the store refuses', () => {
    const s = store()
    const one = correctionsIn(keptIn(s), 'k')
    const two = correctionsIn(keptIn(s), 'k')
    one.change((c) => pin(c, 'a'))
    assert.deepEqual(two.change((c) => setAside(c, 'b')).pinned, ['a'])
    assert.deepEqual(one.change((c) => pin(c, 'c')).aside, ['b'])
    const full = { getItem: s.getItem, setItem: () => assert.fail('full') }
    const page = correctionsIn(keptIn(full), 'k')
    page.change((c) => setAside(c, 'x'))
    const after = page.change((c) => pin(c, 'y'))
    assert.deepEqual(
      [after.aside, after.pinned],
      [
        ['b', 'x'],
        ['a', 'c', 'y'],
      ],
    )
  })
  it('is kept per account, and a store that refuses keeps nothing without throwing', () => {
    assert.notEqual(correctionsKey('a'), correctionsKey('b'))
    assert.notEqual(visitKey('a'), correctionsKey('a'))
    const s = store()
    keptIn(s).write('k', 'v')
    assert.equal(keptIn(s).read('k'), 'v')
    const refusing = {
      getItem: (): string => {
        throw new Error('no')
      },
      setItem: () => {
        throw new Error('no')
      },
    }
    assert.equal(keptIn(refusing).read('k'), null)
    assert.doesNotThrow(() => keptIn(refusing).write('k', 'v'))
  })
})

describe('why this', () => {
  const [permission, guest, decision] = cands() as [never, never, never]
  it('says the kind and how long it has waited, from signals only', () => {
    assert.equal(plainWhy(guest, NOW), 'Someone is waiting to be let in, for 3 min.')
    assert.equal(plainWhy(permission, NOW), 'A permission is waiting on you, for 5 min.')
    assert.deepEqual(
      [span(30_000), span(59 * 60_000), span(60 * 60_000), span(47 * 3_600_000)],
      ['1 min', '59 min', '1 h', '47 h'],
    )
    assert.equal(span(72 * 3_600_000), '3 d')
  })
  it('a hard rule, a pin, a move, an arrival and a suggestion each say so; the person’s own word comes first', () => {
    assert.equal(hardWhy(decision, NOW), 'Expires in 20 min: kept in front.')
    assert.equal(hardWhy(guest, NOW), null)
    assert.equal(whyThis(decision, NOW, NO_MARKS), 'Expires in 20 min: kept in front.')
    assert.equal(whyThis(guest, NOW, { ...NO_MARKS, pinned: true, moved: true }), PINNED_WHY)
    assert.equal(whyThis(guest, NOW, { ...NO_MARKS, moved: true, suggested: true }), MOVED_WHY)
    assert.ok(whyThis(guest, NOW, { ...NO_MARKS, fresh: true }).startsWith(FRESH_WHY))
    assert.ok(whyThis(guest, NOW, { ...NO_MARKS, suggested: true }).startsWith(SUGGESTED_WHY))
  })
  it('never carries a word of the card', () => {
    for (const c of cands()) for (const part of wordsOf(c)) assert.ok(!whyThis(c, NOW, NO_MARKS).includes(part), c.id)
  })
})

describe('the feedback log', () => {
  const entry = (n: number): FeedbackEntry => ({
    at: n,
    what: 'shown',
    id: G,
    kind: 'guest',
    place: 1,
    order: 'default',
  })
  it('keeps the latest entries, in memory and in a store, and holds ids, kinds, places and times only', () => {
    const log = memoryLog(3)
    for (let n = 0; n < 5; n++) log.record(entry(n))
    assert.deepEqual(
      log.entries().map((e) => e.at),
      [2, 3, 4],
    )
    const s = store()
    const kept = storedLog(s, feedbackKey('a'))
    kept.record(entry(1))
    assert.deepEqual(storedLog(s, feedbackKey('a')).entries(), [entry(1)])
    assert.deepEqual(storedLog(s, feedbackKey('b')).entries(), [])
    assert.deepEqual(Object.keys(entry(1)).toSorted(), ['at', 'id', 'kind', 'order', 'place', 'what'])
    assert.ok(FEEDBACK_KEPT >= 100)
  })
  it('reads back nothing from what is not a log', () => {
    const s = store()
    s.setItem('k', JSON.stringify([{ at: 'x' }, entry(2), 'no', { ...entry(3), what: 'stolen' }]))
    assert.deepEqual(storedLog(s, 'k').entries(), [entry(2)])
    s.setItem('k', 'not json')
    assert.deepEqual(storedLog(s, 'k').entries(), [])
  })
})

describe('Home with corrections and a decision', () => {
  it('without either it is the default order; a decision reorders behind the hard lead only', () => {
    assert.deepEqual(shown(homeView(input(NO_CORRECTIONS))), [D, G, P, M, R])
    const v = homeView(input(NO_CORRECTIONS, [R, D, 'ghost']))
    assert.deepEqual(shown(v), [D, R, G, P, M])
    assert.equal(v.source, 'decision')
    assert.ok(v.suggested.includes(R))
  })
  it('11: a pin and a move win over the decision', () => {
    const corrections = moveBefore(pin(NO_CORRECTIONS, M), P, G)
    assert.deepEqual(shown(homeView(input(corrections, [R, G]))), [D, M, R, P, G])
  })
  it('"not this" sets a card aside into Everything waiting, never one a hard rule holds; bringing it back restores it', () => {
    const aside = setAside(setAside(NO_CORRECTIONS, G), D)
    const v = homeView(input(aside))
    assert.deepEqual(shown(v), [D, P, M, R])
    assert.deepEqual(
      v.waiting.map((c) => c.id),
      [G],
    )
    assert.deepEqual(v.aside, [G])
    assert.deepEqual(shown(homeView(input(bringBack(aside, G)))), [D, G, P, M, R])
  })
  it('6: no decision and no pin brings back what is past its deadline', () => {
    const gone = need({ id: 'decision:old', kind: 'decision', expiresAt: at(-120) })
    const id = 'decision:decision:old'
    const v = homeView(input(pin(NO_CORRECTIONS, id), [id, R], [...FIVE, gone]))
    assert.ok(!shown(v).includes(id))
    assert.ok(v.waiting.some((c) => c.id === id))
  })
  it('8: a correction made between reads moves only what it names; a later read keeps it', () => {
    const data = [FIVE, []]
    const first = advance(null, data, input(NO_CORRECTIONS, [R]))
    assert.deepEqual(first.view.order, [D, R, G, P, M])
    const pinned = advance(first.track, data, input(pin(NO_CORRECTIONS, M), null))
    assert.deepEqual(pinned.view.order, [D, M, R, G, P])
    assert.equal(pinned.view.source, 'decision')
    const again = advance(pinned.track, [[...FIVE], []], input(pin(NO_CORRECTIONS, M), [G, P]))
    assert.deepEqual(again.view.order, [D, M, R, G, P])
  })
})

describe('from read to read', () => {
  it('a card brought back as a new read lands is not called new', () => {
    const aside = setAside(NO_CORRECTIONS, G)
    const first = advance(null, [FIVE], input(aside))
    const back = advance(first.track, [[...FIVE]], input(NO_CORRECTIONS))
    assert.ok(back.view.order.includes(G))
    assert.deepEqual(back.view.fresh, [])
  })
  it('settles in one step, whatever was kept', () => {
    const cycle: Corrections = {
      ...NO_CORRECTIONS,
      before: [
        [P, G],
        [G, M],
        [M, P],
      ],
    }
    const data = [FIVE]
    const once = advance(null, data, input(cycle))
    assert.equal(advance(once.track, data, input(cycle)).track, once.track)
  })
})

describe('the tools each card offers', () => {
  it('says "you arranged this" of the card moved, not of those it passed, and only while one of them is there', () => {
    const c = moveTo(NO_CORRECTIONS, [G, P, M, R], M, G)
    const why = (needs = FIVE, id = M) => toolsFor(homeView(input(c, null, needs)), c, NOW).get(id)?.why
    assert.equal(why(), MOVED_WHY)
    assert.notEqual(why(FIVE, G), MOVED_WHY)
    assert.notEqual(why(FIVE.filter((n) => n.kind !== 'guest' && n.kind !== 'permission')), MOVED_WHY)
  })
  it('a move never takes a card out of sight: the last in front has no "move later"', () => {
    const more = [...FIVE, need({ id: 'reply:t10', kind: 'reply' }), need({ id: 'reply:t11', kind: 'reply' })]
    const view = homeView(input(NO_CORRECTIONS, null, more))
    assert.ok(view.waiting.length > 0)
    const last = toolsFor(view, NO_CORRECTIONS, NOW).get(view.beside.at(-1)?.id ?? '')
    assert.ok(!itemsFor(last as never).some((i) => i.act === 'later'))
  })
  it('a held card can be neither pinned nor moved, and a hard one not set aside', () => {
    const tools = toolsFor(homeView(input(NO_CORRECTIONS)), NO_CORRECTIONS, NOW)
    assert.deepEqual(itemsFor(tools.get(D) as never), [])
    assert.equal(tools.get(D)?.why, 'Expires in 20 min: kept in front.')
    const soft = FIVE.filter((n) => n.id !== 'decision:d1')
    const lead = toolsFor(homeView(input(NO_CORRECTIONS, null, soft)), NO_CORRECTIONS, NOW).get(G)
    assert.deepEqual(
      itemsFor(lead as never).map((i) => i.act),
      ['aside'],
    )
  })
  it('the first of its group cannot move earlier and the last not later; a pinned card moves among the pinned', () => {
    const acts = (c: Corrections, id: string) =>
      itemsFor(toolsFor(homeView(input(c)), c, NOW).get(id) as never).map((i) => i.act)
    assert.deepEqual(acts(NO_CORRECTIONS, G), ['pin', 'later', 'aside'])
    assert.deepEqual(acts(NO_CORRECTIONS, P), ['pin', 'earlier', 'later', 'aside'])
    assert.deepEqual(acts(NO_CORRECTIONS, R), ['pin', 'earlier', 'aside'])
    const pinned = pin(pin(NO_CORRECTIONS, M), R)
    assert.deepEqual(acts(pinned, M), ['unpin', 'later', 'aside'])
    assert.deepEqual(acts(pinned, G), ['pin', 'later', 'aside'])
    const view = homeView(input(pinned))
    assert.deepEqual(groupsOf(view, pinned, NOW), { pinned: [M, R], free: [G, P] })
    assert.equal(toolsFor(view, pinned, NOW).get(M)?.why, PINNED_WHY)
    assert.equal(toolsFor(view, pinned, NOW).get(M)?.pinned, true)
  })
})
