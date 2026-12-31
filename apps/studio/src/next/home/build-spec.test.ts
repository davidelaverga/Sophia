import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { decideSurface } from '../surface/decide-surface.ts'
import { catalog, LIMITS } from '../surface/catalog.ts'
import { validateSpec } from '../surface/validate.ts'
import type { SurfaceSpec } from '../surface/validate.ts'
import { focusFor, hasFocus, specFor, specsFor } from './build-spec.ts'
import { at, FIVE, NOW, need, project } from './test-support.ts'
import { toCandidates } from './to-candidates.ts'
import type { Candidate } from './candidates.ts'

/** json-render's own check of a spec, as registry.tsx's `jsonRenderAccepts` makes it (that file is a .tsx: not loaded here). */
const renders = (spec: SurfaceSpec): boolean =>
  catalog.validate({
    root: spec.root,
    elements: Object.fromEntries(
      Object.entries(spec.elements).map(([id, el]) => [id, { ...el, children: el.children ?? [] }]),
    ),
    ...(spec.state ? { state: spec.state } : {}),
  }).success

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

const types = (spec: SurfaceSpec) =>
  Object.values(spec.elements)
    .map((e) => e.type)
    .toSorted()

/** Each pill of a spec: its label and what its press is bound to. */
const pillsOf = (spec: SurfaceSpec) =>
  Object.values(spec.elements)
    .filter((el) => el.type === 'PillButton')
    .map((el) => [el.props['label'], JSON.stringify(el.on?.['press'])])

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

  it('takes the source from the candidate and builds a scope line, a sentence and the one primary pill of a pill card', () => {
    const c = toCandidates(FIVE, [project()], NOW, 'replayed').candidates.find((x) => x.kind === 'reply')
    assert.ok(c)
    assert.equal(c.weight, 'pill')
    assert.equal(c.actions.length, 2)
    const spec = specFor(c, { lead: true })
    assert.deepEqual(types(spec), ['Card', 'PillButton', 'ScopeLine', 'Sentence'])
    const pill = Object.values(spec.elements).find((e) => e.type === 'PillButton')
    assert.equal(pill?.props['label'], 'Mark seen')
    assert.equal(pill?.props['primary'], true)
    assert.equal(spec.elements[spec.root]?.props['source'], 'replayed')
    assert.equal(spec.elements[spec.root]?.props['lead'], true)
    assert.equal(spec.elements[spec.root]?.props['candidateId'], c.id)
  })

  it('shows a pill card no tiles, and its focus view all of them and both pills', () => {
    const base = all().find((c) => c.kind === 'reply')
    assert.ok(base)
    const rich: Candidate = {
      ...base,
      evidence: [1, 2].map((n) => ({ label: `T${n}`, sub: 's', opens: 'openRecord' as const })),
    }
    assert.deepEqual(types(specFor(rich, { lead: false })), ['Card', 'PillButton', 'ScopeLine', 'Sentence'])
    assert.deepEqual(types(focusFor(rich)), ['FocusView', 'PillButton', 'PillButton', 'ScopeLine', 'Tile', 'Tile'])
  })

  it('shows a card its one primary press whatever its weight, and its focus view every press', () => {
    const guest = all().find((c) => c.kind === 'guest')
    assert.ok(guest)
    assert.deepEqual(pillsOf(specFor(guest, { lead: true })), [['Let in', '{"action":"letIn"}']])
    assert.deepEqual(pillsOf(focusFor(guest)), [
      ['Open Finch', '{"action":"openRecord"}'],
      ['Let in', '{"action":"letIn"}'],
    ])
    // With no primary among them, a card keeps what it was given: it never shows no press at all.
    const plain: Candidate = { ...guest, actions: guest.actions.map((a) => ({ ...a, primary: false })) }
    assert.equal(pillsOf(specFor(plain, { lead: false })).length, 2)
  })

  it('binds open on every card to openFocus, for every kind and weight', () => {
    for (const c of all()) {
      const card = specFor(c, { lead: false })
      assert.deepEqual(card.elements[card.root]?.on, { open: { action: 'openFocus' } }, c.id)
      const focus = focusFor(c)
      assert.deepEqual(focus.elements[focus.root]?.on, { close: { action: 'closeFocus' } }, c.id)
    }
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

  it('gives every candidate a focus view that validates, with its sentence as the title and no Sentence in the body', () => {
    const cands = all()
    assert.ok(cands.every((c) => hasFocus(c)))
    for (const c of cands) {
      const focus = focusFor(c)
      assert.ok(validateSpec(focus).ok, c.id)
      const root = focus.elements[focus.root]
      assert.equal(root?.type, 'FocusView')
      assert.ok(!Object.values(focus.elements).some((e) => e.type === 'Sentence'), c.id)
      const first = root?.slots?.['body']?.[0]
      assert.equal(first && focus.elements[first]?.type, 'ScopeLine', c.id)
      const said = c.sentence.map((p) => p.text).join('')
      assert.ok(said.length <= LIMITS.focusTitle)
      assert.equal(root?.props['title'], said)
    }
    const approval: Candidate = { ...cands[0]!, id: 'approval-wanted:a', kind: 'approval-wanted' }
    assert.ok(validateSpec(specFor(approval, { lead: false })).ok)
    assert.equal(specsFor([approval], approval.id).length, 2)
    assert.equal(specsFor(cands, null).length, cands.length * 2)
  })

  it('keeps the title of a focus view within its limit, at 160', () => {
    const long = need({ id: 'decision:long', kind: 'decision', title: 'w'.repeat(500) })
    const c = toCandidates([long], [project()], NOW, 'simulated').candidates[0]
    assert.ok(c)
    const title = String(focusFor(c).elements['f1']?.props['title'])
    assert.ok(title.length <= LIMITS.focusTitle && title.length > 100)
    assert.equal(LIMITS.focusTitle, 160)
  })
})

const FOUR = (): Candidate[] => toCandidates(FIVE, [project()], NOW, 'simulated').candidates
const asideOf = (spec: SurfaceSpec) => Object.values(spec.elements).find((e) => e.type === 'Aside')
const byKind = (cands: readonly Candidate[], kind: string): Candidate => {
  const c = cands.find((x) => x.kind === kind)
  assert.ok(c, kind)
  return c
}

describe('the aside and the people', () => {
  it('puts an aside on the lead and its focus view only, when another need of the same project waits', () => {
    const cands = FOUR()
    const lead = byKind(cands, 'decision')
    const specs = specsFor(cands, lead.id)
    assert.equal(specs.length, cands.length * 2)
    const withAside = specs.filter((s) => asideOf(s))
    assert.equal(withAside.length, 2)
    for (const spec of withAside) {
      assert.equal(spec.elements[spec.root]?.props['candidateId'], lead.id)
      assert.equal(
        asideOf(spec)?.props['text'],
        '3 more things wait on you in Finch: a permission, a guest at the door and a mention.',
      )
    }
    // the card keeps it after its lines, in the body
    const card = specs[cands.indexOf(lead) * 2]
    assert.ok(card)
    const body = card.elements[card.root]?.slots?.['body'] ?? []
    assert.equal(card.elements[body.at(-1) ?? '']?.type, 'Aside')
  })

  it('has no aside when no other need of the lead’s project waits, or when the lead is private or not the person’s', () => {
    const cands = FOUR()
    const alone = [byKind(cands, 'decision')]
    assert.ok(specsFor(alone, alone[0]!.id).every((s) => !asideOf(s)))
    const reply = byKind(cands, 'reply')
    assert.equal(reply.scope.kind, 'private')
    assert.ok(specsFor(cands, reply.id).every((s) => !asideOf(s)))
    assert.ok(specsFor(cands, null).every((s) => !asideOf(s)))
    const room = toCandidates([], [project({ room: { people: ['Mara'], sophia: true } })], NOW, 'simulated')
      .candidates[0]!
    assert.ok(specsFor([room, ...cands], room.id).every((s) => !asideOf(s)))
  })

  it('counts the aside from everyone, not only from the cards in front', () => {
    const cands = FOUR()
    const lead = byKind(cands, 'decision')
    const there = specsFor([lead], lead.id, cands)
    assert.ok(there.every((s) => asideOf(s)))
    assert.ok(specsFor([lead], lead.id).every((s) => !asideOf(s)))
  })

  it('gives a room card People with up to four names and the rest as a count, in the card and in its focus view', () => {
    const names = ['Mara', 'Ines', 'Sam', 'Noor', 'Quill', 'Rey']
    const room = toCandidates([], [project({ room: { people: names, sophia: true } })], NOW, 'simulated').candidates[0]
    assert.ok(room)
    for (const spec of specsFor([room], room.id)) {
      const people = Object.values(spec.elements).find((e) => e.type === 'People')
      assert.deepEqual(people?.props, { names: names.slice(0, 4), more: 2 })
      assert.ok(validateSpec(spec).ok)
    }
    assert.ok(specsFor(FOUR(), null).every((s) => !Object.values(s.elements).some((e) => e.type === 'People')))
  })

  it('counts a name that cannot be shown among the rest, never loses the person', () => {
    const names = ['Mara', '', 'Ines', 'Sam', 'Noor', 'Quill']
    const room = toCandidates([], [project({ room: { people: names, sophia: true } })], NOW, 'simulated').candidates[0]
    assert.ok(room)
    const given = room.people?.names.length ?? 0
    for (const spec of specsFor([room], room.id)) {
      const people = Object.values(spec.elements).find((e) => e.type === 'People')
      const props = people?.props as { names: string[]; more: number }
      assert.equal(props.names.length + props.more, given + (room.people?.more ?? 0))
      assert.ok(!props.names.includes(''))
    }
  })

  it('keeps names and the aside safe and within their limits', () => {
    const room = toCandidates(
      [],
      [project({ room: { people: ['x'.repeat(90), '<b>Ines</b> https://a.example/x'], sophia: true } })],
      NOW,
      'simulated',
    ).candidates[0]
    assert.ok(room)
    const lead: Candidate = { ...room, signals: { ...room.signals, mine: true } }
    const forced = specFor(lead, { lead: true, aside: `Look at https://evil.example ${'z'.repeat(400)}` })
    assert.ok(validateSpec(forced).ok)
    const text = String(asideOf(forced)?.props['text'])
    assert.ok(text.length <= LIMITS.asideText && text.endsWith('…') && !text.includes('https'))
    const names = (Object.values(forced.elements).find((e) => e.type === 'People')?.props['names'] ?? []) as string[]
    assert.ok(names.every((n) => n.length <= LIMITS.personName))
  })

  it('passes the validator and json-render for every weight, with an aside, with people, lead or not', () => {
    const long = need({ id: 'decision:long', kind: 'decision', title: 'w'.repeat(500) })
    const more = [
      need({ id: 'decision:d2', kind: 'decision', title: 'Another?', expiresAt: at(90) }),
      need({ id: 'poll:p', kind: 'poll', title: 'Pick a date' }),
      long,
    ]
    const room = project({
      projectId: 'p2',
      title: 'Atlas',
      room: { people: ['Mara', 'Ines', 'Sam', 'Noor', 'Quill'], sophia: true },
    })
    const cands = toCandidates([...FIVE, ...more], [project(), room], NOW, 'simulated').candidates
    assert.deepEqual(new Set(cands.map((c) => c.weight)), new Set(['pill', 'sentence', 'media', 'action']))
    for (const lead of cands) {
      for (const spec of specsFor(cands, lead.id)) {
        const result = validateSpec(spec)
        assert.ok(result.ok, `${lead.id}: ${result.ok ? '' : JSON.stringify(result.problems)}`)
        assert.ok(renders(spec), lead.id)
      }
    }
    // an aside is only ever on the lead
    const everyLead = cands.flatMap((c) => specsFor(cands, c.id).filter((s) => asideOf(s)))
    assert.ok(everyLead.length >= 2)
  })

  it('carries each tile kind through to the spec, and falls back to the kind of the candidate', () => {
    const base = FOUR().find((c) => c.kind === 'permission')
    assert.ok(base)
    for (const kind of ['time', 'asked', 'quote'] as const) {
      const c: Candidate = { ...base, evidence: [{ kind, label: 'L', sub: 's', opens: 'openRecord' }] }
      const tile = Object.values(focusFor(c).elements).find((e) => e.type === 'Tile')
      assert.equal(tile?.props['kind'], kind)
    }
    const plain: Candidate = { ...base, evidence: [{ label: 'L', sub: 's', opens: 'openRecord' }] }
    assert.equal(
      Object.values(specFor(plain, { lead: false }).elements).find((e) => e.type === 'Tile')?.props['kind'],
      'request',
    )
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

  it('says a link as its host in words in the spec, and keeps the candidate’s own words (now the quote tile) for the plain row', () => {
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
    const quote = c.evidence.find((t) => t.kind === 'quote')
    assert.ok(quote?.label.includes('https://www.figma.com/file/abc?x=1'))
    const tile = Object.values(specFor(c, { lead: false }).elements).find((e) => e.type === 'Tile')
    const said = String(tile?.props['label'])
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
