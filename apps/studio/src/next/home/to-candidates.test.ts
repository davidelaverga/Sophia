import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FINCH, FIVE, NOW, need, project, PRIVATE_TEXT } from './test-support.ts'
import { toCandidates } from './to-candidates.ts'

const build = (needs = FIVE, projects = [project()]) => toCandidates(needs, projects, NOW, 'simulated')

const text = (c: { sentence: readonly { text: string }[] }) => c.sentence.map((p) => p.text).join('')

describe('toCandidates', () => {
  it('makes one candidate for each need, of each of the five kinds, with a stable id', () => {
    const { candidates, dropped } = build()
    assert.equal(dropped, 0)
    assert.deepEqual(
      candidates.map((c) => c.id),
      FIVE.map((n) => `${n.kind}:${n.id}`),
    )
    assert.deepEqual(
      candidates.map((c) => c.kind),
      ['permission', 'guest', 'decision', 'reply', 'mention'],
    )
  })

  it('keeps the id when the record changes', () => {
    const changed = FIVE.map((n) => ({
      ...n,
      title: `${n.title} (edited)`,
      expiresAt: n.expiresAt ? '2026-12-18T00:00:00Z' : null,
    }))
    assert.deepEqual(
      build(changed).candidates.map((c) => c.id),
      build().candidates.map((c) => c.id),
    )
  })

  it('reads scope from the record: a reply is private, a project need names its project and its members', () => {
    const scopes = Object.fromEntries(build().candidates.map((c) => [c.kind, c.scope]))
    assert.deepEqual(scopes['reply'], { kind: 'private' })
    assert.deepEqual(scopes['decision'], { kind: 'project', title: 'Finch', sharedWith: 3 })
  })

  it('lists a need of an unknown kind as `other`, with only Open, and an id that cannot meet a known kind', () => {
    const odd = need({
      id: 'poll:p1',
      kind: 'poll',
      title: 'Pick a date',
      ref: { kind: 'poll', id: 'p1', within: null, resourceId: null },
    })
    const { candidates } = build([...FIVE, odd])
    const plain = candidates.find((c) => c.id === 'other:poll:p1')
    assert.ok(plain)
    assert.equal(plain.kind, 'other')
    assert.deepEqual(
      plain.actions.map((a) => a.name),
      ['openRecord'],
    )
    assert.equal(candidates.length, 6)
  })

  it('drops a need whose scope the record does not give, and counts it', () => {
    const elsewhere = need({
      id: 'decision:z',
      kind: 'decision',
      projectId: 'not-in-my-projects',
      projectTitle: 'Other',
    })
    const confused = need({ id: 'reply:z', kind: 'reply', projectId: null, projectTitle: 'Finch' })
    const { candidates, dropped } = build([...FIVE, elsewhere, confused])
    assert.equal(dropped, 2)
    assert.equal(candidates.length, 5)
  })

  it('puts no message text in signals, and takes them from typed fields', () => {
    const mention = need({
      id: 'mention:m2',
      kind: 'mention',
      title: PRIVATE_TEXT,
      detail: PRIVATE_TEXT,
      ref: { kind: 'contribution', id: 'm', within: null, resourceId: null },
    })
    const c = build([mention]).candidates[0]
    assert.ok(c)
    assert.ok(!JSON.stringify(c.signals).includes(PRIVATE_TEXT))
    const decision = build().candidates.find((x) => x.kind === 'decision')
    assert.equal(decision?.signals.expiresAt, FIVE[2]?.expiresAt)
    assert.equal(decision?.signals.mine, true)
  })

  it('carries the source it is given and never guesses', () => {
    assert.ok(toCandidates(FIVE, [project()], NOW, 'live').candidates.every((c) => c.source === 'live'))
  })

  it('makes a room-live candidate for a project whose room has people in it', () => {
    const live = project({ room: { people: ['Mara'], sophia: true } })
    const room = build([], [live]).candidates
    assert.equal(room.length, 1)
    assert.equal(room[0]?.id, `room-live:${FINCH}`)
    assert.equal(build([], [project()]).candidates.length, 0)
  })

  it('makes a live room a media card that carries its people, and says them in a sentence', () => {
    const say = (people: string[]) => {
      const c = build([], [project({ room: { people, sophia: true } })]).candidates[0]
      assert.ok(c)
      return c
    }
    const one = say(['Mara'])
    assert.equal(one.weight, 'media')
    assert.equal(text(one), 'Mara is in the Finch room.')
    assert.deepEqual(one.people, { names: ['Mara'], more: 0 })
    assert.equal(text(say(['Mara', 'Ines'])), 'Mara and Ines are in the Finch room.')
    const six = say(['Mara', 'Ines', 'Sam', 'Noor', 'Quill', 'Rey'])
    assert.equal(text(six), 'Mara, Ines and 4 more are in the Finch room.')
    assert.deepEqual(six.people, { names: ['Mara', 'Ines', 'Sam', 'Noor'], more: 2 })
    assert.equal(six.sentence.find((p) => p.strong)?.text, 'Finch')
    // Someone with no name to say; and nobody, which is what a room that was looked into and is empty says.
    assert.equal(say(['']).people, undefined)
    assert.equal(text(say([''])), 'Someone is in the Finch room.')
    for (const sophia of [true, false])
      assert.deepEqual(build([], [project({ room: { people: [], sophia } })]).candidates, [])
    assert.deepEqual(say(['', 'Mara']).people, { names: ['Mara'], more: 0 })
  })

  it('cuts a long name to the catalog’s limit', () => {
    const c = build([], [project({ room: { people: ['N'.repeat(100)], sophia: true } })]).candidates[0]
    assert.ok((c?.people?.names[0]?.length ?? 99) <= 40)
  })

  it('gives needs their evidence, and a live room and a guest none', () => {
    const by = Object.fromEntries(build().candidates.map((c) => [c.kind, c.evidence.map((t) => t.kind)]))
    assert.deepEqual(by['decision'], ['asked'])
    assert.deepEqual(by['permission'], ['asked'])
    assert.deepEqual(by['mention'], ['quote'])
    assert.deepEqual(by['guest'], [])
    assert.deepEqual(by['reply'], [])
    assert.deepEqual(build([], [project({ room: { people: ['Mara'], sophia: true } })]).candidates[0]?.evidence, [])
  })
})
