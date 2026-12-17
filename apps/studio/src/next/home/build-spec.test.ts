import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { decideSurface } from '../surface/host-view.ts'
import { LIMITS } from '../surface/catalog.ts'
import { validateSpec } from '../surface/validate.ts'
import { focusFor, hasFocus, specFor, specsFor } from './build-spec.ts'
import { FIVE, NOW, need, project } from './test-support.ts'
import { toCandidates } from './to-candidates.ts'
import type { Candidate } from './candidates.ts'

const all = (): Candidate[] => {
  const long = need({ id: 'decision:long', kind: 'decision', title: 'w'.repeat(500) })
  const odd = need({ id: 'poll:p', kind: 'poll', title: 'Pick a date' })
  const room = project({
    projectId: 'p2',
    title: 'Ines’s Finch',
    room: { people: ['Mara', 'Ines', 'Sam'], sophia: true },
  })
  return toCandidates([...FIVE, long, odd], [project(), room], NOW, 'simulated').candidates
}

describe('specFor', () => {
  it('passes the validator for every kind, the unknown kind and the longest sentence, lead or not', () => {
    const cands = all()
    assert.ok(cands.length >= 8)
    for (const c of cands) {
      for (const lead of [true, false]) {
        const result = validateSpec(specFor(c, { lead }))
        assert.ok(result.ok, `${c.id}: ${result.ok ? '' : JSON.stringify(result.problems)}`)
      }
    }
  })

  it('takes the source from the candidate and builds a scope line, a sentence and the pills it has', () => {
    const c = toCandidates(FIVE, [project()], NOW, 'replayed').candidates.find((x) => x.kind === 'reply')
    assert.ok(c)
    const spec = specFor(c, { lead: true })
    const types = Object.values(spec.elements)
      .map((e) => e.type)
      .toSorted()
    assert.deepEqual(types, ['Card', 'PillButton', 'PillButton', 'ScopeLine', 'Sentence'])
    assert.equal(spec.elements[spec.root]?.props['source'], 'replayed')
    assert.equal(spec.elements[spec.root]?.props['lead'], true)
    assert.equal(spec.elements[spec.root]?.props['candidateId'], c.id)
  })

  it('offers at most two tiles and two pills, however many it is given', () => {
    const base = all()[0]
    assert.ok(base)
    const crowded: Candidate = {
      ...base,
      evidence: [1, 2, 3].map((n) => ({ label: `T${n}`, sub: 's', opens: 'openRecord' as const })),
      actions: [1, 2, 3].map((n) => ({ name: 'openRecord' as const, label: `A${n}`, primary: n === 3 })),
    }
    assert.ok(validateSpec(specFor(crowded, { lead: false })).ok)
  })

  it('has a focus view only for an approval, and it validates', () => {
    const base = all()[0]
    assert.ok(base)
    assert.ok(all().every((c) => focusFor(c) === null && !hasFocus(c)))
    const approval: Candidate = { ...base, id: 'approval-wanted:a', kind: 'approval-wanted' }
    const focus = focusFor(approval)
    assert.ok(focus && validateSpec(focus).ok)
    assert.ok(validateSpec(specFor(approval, { lead: false })).ok)
    assert.equal(specsFor([approval], approval.id).length, 2)
  })
})

/** Text from the outside that the validator would refuse in a prop: tags, addresses of several shapes, the long and the odd. */
const HOSTILE: readonly string[] = [
  'Check <script>alert(1)</script> now',
  '<b>bold</b> move',
  'x < y > z',
  '</div>',
  '<!-- comment -->',
  '<?xml version="1.0"?>',
  '<>www.example.com',
  '<https://a.example/b>',
  'a<//b.example/c',
  'See https://www.figma.com/file/abc?x=1#y for it',
  'http://user:pass@evil.example:8080/path',
  'HTTPS://UPPER.EXAMPLE/X',
  'ftp://files.example/a',
  'ws://socket.example',
  '//cdn.example/x.js',
  'www.example.com/path',
  '(www.example.com)',
  '"www.quoted.org"',
  'mailto:someone@example.com',
  'MAILTO:a@b.c',
  'tel:+15551234',
  'javascript:alert(1)',
  'Update data: values changed',
  'data:text/html,hi',
  'vbscript:x',
  'file:///etc/passwd',
  'blob:https://x.example/uuid',
  'https://',
  '://x',
  'x'.repeat(180),
  `${'w'.repeat(79)}https://a.example/${'p'.repeat(100)}`,
  '😀'.repeat(180),
  'e\u0301'.repeat(120),
  '👨‍👩‍👧‍👦'.repeat(40),
  'שלום עולם '.repeat(20),
  'مرحبا بالعالم '.repeat(20),
  '<',
  '>',
  '<>',
  '   ',
  '\u0000\u202e',
]
const KINDS = ['decision', 'permission', 'guest', 'reply', 'mention', 'poll'] as const
const REFS = {
  decision: 'work_decision',
  permission: 'work_wait',
  guest: 'lobby_entry',
  reply: 'personal_turn',
  mention: 'contribution',
  poll: 'poll',
} as const

describe('every spec the builder makes passes the validator, whatever the words', () => {
  const built = (text: string) => {
    const needs = KINDS.map((kind) =>
      need({
        id: `${kind}:${text.length}`,
        kind,
        title: text,
        detail: text,
        projectTitle: text,
        ...(kind === 'reply' ? { projectId: null, projectTitle: null } : {}),
        ref: { kind: REFS[kind], id: 'r', within: null, resourceId: null },
      }),
    )
    const room = project({
      projectId: 'p2',
      title: text,
      members: 20_000,
      room: { people: [text, text, 'Sam'], sophia: true },
    })
    return toCandidates(needs, [project({ title: text }), room], NOW, 'simulated')
  }

  for (const text of HOSTILE) {
    it(`for ${JSON.stringify(text.slice(0, 40))} (${text.length} characters)`, () => {
      const { candidates } = built(text)
      assert.ok(candidates.length >= 6)
      for (const c of candidates) {
        for (const lead of [true, false]) {
          const result = validateSpec(specFor(c, { lead }))
          assert.ok(result.ok, `${c.id}: ${result.ok ? '' : JSON.stringify(result.problems.map((p) => p.code))}`)
        }
      }
      // The surface shows every card as a card: nothing falls back to the plain list because of one person's words.
      const decision = decideSurface(specsFor(candidates, null), candidates, () => true)
      assert.equal(decision.kind, 'cards')
      assert.equal(decision.kind === 'cards' ? decision.cards.length : -1, candidates.length)
    })
  }

  it('cuts the pill and the scope title at the catalog’s limits, with an ellipsis, and the room sentence at its own', () => {
    const long = 'P'.repeat(180)
    const room = toCandidates(
      [],
      [project({ title: long, room: { people: ['Mara'], sophia: true } })],
      NOW,
      'simulated',
    )
    const [c] = room.candidates
    assert.ok(c)
    const spec = specFor(c, { lead: false })
    const pill = Object.values(spec.elements).find((e) => e.type === 'PillButton')
    const scope = Object.values(spec.elements).find((e) => e.type === 'ScopeLine')
    const label = String(pill?.props['label'])
    assert.ok(label.length <= LIMITS.pillLabel && label.endsWith('…'))
    const title = (scope?.props['scope'] as { title: string } | undefined)?.title ?? ''
    assert.ok(title.length <= LIMITS.scopeTitle && title.endsWith('…'))
    assert.ok(c.sentence.map((p) => p.text).join('').length <= LIMITS.sentenceCharacters)
  })

  it('says a link as its host in words in the spec, and keeps the candidate’s own words for the plain row', () => {
    const url = 'See https://www.figma.com/file/abc?x=1 now'
    const c = toCandidates(
      [
        need({
          id: 'mention:u',
          kind: 'mention',
          title: url,
          detail: null,
          ref: { kind: 'contribution', id: 'm', within: null, resourceId: null },
        }),
      ],
      [project()],
      NOW,
      'simulated',
    ).candidates[0]
    assert.ok(c)
    assert.ok(
      c.sentence
        .map((p) => p.text)
        .join('')
        .includes('https://www.figma.com/file/abc?x=1'),
    )
    const sentence = Object.values(specFor(c, { lead: false }).elements).find((e) => e.type === 'Sentence')
    const said = ((sentence?.props['parts'] ?? []) as { text: string }[]).map((p) => p.text).join('')
    assert.ok(said.includes('a link to figma.com'), said)
    assert.ok(!said.includes('https'))
  })

  it('gives a record id that would not travel as a prop an id that does, once and the same each time', () => {
    const ids = ['x'.repeat(300), 'a b"c<d>', `${'y'.repeat(200)}1`, `${'y'.repeat(200)}2`]
    const made = ids.map((id) => need({ id, kind: 'decision' }))
    const first = toCandidates(made, [project()], NOW, 'simulated').candidates.map((c) => c.id)
    const again = toCandidates(made, [project()], NOW, 'simulated').candidates.map((c) => c.id)
    assert.deepEqual(first, again)
    assert.equal(new Set(first).size, 4)
    assert.ok(first.every((id) => id.length <= LIMITS.candidateId && /^[\w.:~-]+$/.test(id)))
  })
})
