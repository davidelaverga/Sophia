import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { asideFor } from './aside-words.ts'
import { FIVE, NOW, need, project } from './test-support.ts'
import { toCandidates } from './to-candidates.ts'
import type { Candidate } from './candidates.ts'

const make = (...over: Parameters<typeof need>[0][]) =>
  toCandidates(
    over.map((o) => need(o)),
    [project()],
    NOW,
    'simulated',
  ).candidates
const d = (id: string) => ({ id, kind: 'decision' }) as const

describe('the private aside', () => {
  it('says what else waits on the person in the lead’s project, by kind', () => {
    const cands = toCandidates(FIVE, [project()], NOW, 'simulated').candidates
    const lead = cands.find((c) => c.kind === 'decision')
    assert.ok(lead)
    assert.equal(
      asideFor(lead, cands),
      '3 more things wait on you in Finch: a permission, a guest at the door and a mention.',
    )
  })

  it('says one thing in the singular, and counts several of a kind', () => {
    const one = make(d('a'), { id: 'p', kind: 'permission' })
    assert.equal(asideFor(one[0]!, one), 'One more thing waits on you in Finch: a permission.')
    const many = make(d('a'), d('b'), d('c'), { id: 'm', kind: 'mention' })
    assert.equal(asideFor(many[0]!, many), '3 more things wait on you in Finch: 2 decisions and a mention.')
    const guests = make(d('a'), { id: 'g1', kind: 'guest' }, { id: 'g2', kind: 'guest' })
    assert.equal(asideFor(guests[0]!, guests), '2 more things wait on you in Finch: 2 guests at the door.')
  })

  it('has none when nothing else waits in that project', () => {
    const one = make(d('a'))
    assert.equal(asideFor(one[0]!, one), null)
    const elsewhere = toCandidates(
      [need(d('a')), need({ id: 'b', kind: 'decision', projectId: 'other', projectTitle: 'Other' })],
      [project(), project({ projectId: 'other', title: 'Other' })],
      NOW,
      'simulated',
    ).candidates
    assert.equal(asideFor(elsewhere[0]!, elsewhere), null)
  })

  it('has none for a private lead, even with others around', () => {
    const cands = toCandidates(FIVE, [project()], NOW, 'simulated').candidates
    const reply = cands.find((c) => c.kind === 'reply')
    assert.ok(reply)
    assert.equal(reply.scope.kind, 'private')
    assert.equal(asideFor(reply, cands), null)
  })

  it('has none for a lead that is not the person’s own, and ignores others’ cards and kinds it does not count', () => {
    const cands = make(d('a'), d('b'))
    const theirs: Candidate = { ...cands[0]!, signals: { ...cands[0]!.signals, mine: false } }
    assert.equal(asideFor(theirs, cands), null)
    const strangers = cands.map((c) => ({ ...c, signals: { ...c.signals, mine: false } }))
    assert.equal(asideFor(cands[0]!, [cands[0]!, ...strangers.slice(1)]), null)
    const odd = make(d('a'), { id: 'poll:z', kind: 'poll' }, { id: 'r', kind: 'reply' })
    assert.equal(asideFor(odd[0]!, odd), null)
  })

  it('reads a project title that is long or odd as it stands', () => {
    const cands = toCandidates(
      [
        need({ ...d('a'), projectTitle: 'Café “Nord”' }),
        need({ id: 'b', kind: 'mention', projectTitle: 'Café “Nord”' }),
      ],
      [project()],
      NOW,
      'simulated',
    ).candidates
    assert.equal(asideFor(cands[0]!, cands), 'One more thing waits on you in Café “Nord”: a mention.')
  })
})
