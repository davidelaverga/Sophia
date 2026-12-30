import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { actionCardSpec } from './fixtures/action-card.ts'
import { focusViewSpec } from './fixtures/focus-view.ts'
import { pillCardSpec } from './fixtures/pill-card.ts'
import { evidenceWords, plainRow, sourceOf, unservedWords } from './host-view.ts'
import { decideSurface } from './decide-surface.ts'
import type { SurfaceCandidate } from './host-view.ts'
import type { SurfaceSpec } from './validate.ts'

const CANDIDATES: SurfaceCandidate[] = [{ id: 'reply:5d21c8a0' }, { id: 'approval-wanted:7f3a0c1e' }]
const yes = () => true
const codes = (decision: ReturnType<typeof decideSurface>): string[] =>
  decision.kind === 'list' ? decision.problems.map((p) => `${p.code}@${p.specIndex}`) : []

/** The three fixtures with one change made to one element of one of them. */
const withChange = (index: 0 | 1 | 2, change: (spec: SurfaceSpec) => void): SurfaceSpec[] => {
  const specs = [pillCardSpec(), actionCardSpec(), focusViewSpec()]
  const target = specs[index]
  assert.ok(target)
  change(target)
  return specs
}
const get = (spec: SurfaceSpec, id: string) => {
  const own = spec.elements[id]
  assert.ok(own, id)
  return own
}

describe('which specs become cards', () => {
  it('turns the three fixtures into two cards, the focus view riding on its card', () => {
    const decision = decideSurface([pillCardSpec(), actionCardSpec(), focusViewSpec()], CANDIDATES, yes)
    assert.equal(decision.kind, 'cards')
    const cards = decision.kind === 'cards' ? decision.cards : []
    assert.deepEqual(
      cards.map((c) => [c.candidateId, c.focus !== null]),
      [
        ['reply:5d21c8a0', false],
        ['approval-wanted:7f3a0c1e', true],
      ],
    )
  })

  it('shows no cards for no specs, and does not call that a failure', () => {
    assert.deepEqual(decideSurface([], CANDIDATES, yes), { kind: 'cards', cards: [] })
  })

  const adverse: [string, () => unknown[], string][] = [
    ['an unknown component type', () => withChange(1, (s) => (get(s, 'c1t').type = 'Banner')), 'type_unknown'],
    [
      'a Card without a ScopeLine',
      () =>
        withChange(1, (s) => (get(s, 'c1').slots = { body: ['c1s'], evidence: ['c1t'], actions: ['c1b2', 'c1b1'] })),
      'scope_line_missing',
    ],
    [
      'three PillButtons',
      () =>
        withChange(1, (s) => {
          s.elements['c1b3'] = {
            type: 'PillButton',
            props: { label: 'More', primary: false, busy: false },
            children: [],
          }
          get(s, 'c1').slots = { body: ['c1s', 'c1l'], evidence: ['c1t'], actions: ['c1b2', 'c1b1', 'c1b3'] }
        }),
      'too_many_pills',
    ],
    [
      'an HTML string in a prop',
      () => withChange(1, (s) => (get(s, 'c1s').props['parts'] = [{ text: '<img src=x onerror=alert(1)>' }])),
      'prop_html',
    ],
    [
      'an action name not in the catalog',
      () => withChange(1, (s) => (get(s, 'c1b1').on = { press: { action: 'wipeEverything' as never } })),
      'action_unknown',
    ],
    ['a spec that is not an object', () => ['not a spec'], 'spec_malformed'],
  ]
  for (const [name, build, code] of adverse) {
    it(`shows the plain list for ${name}`, () => {
      const decision = decideSurface(build(), CANDIDATES, yes)
      assert.equal(decision.kind, 'list')
      const detail = decision.kind === 'list' ? decision.problems.map((p) => `${p.code}: ${p.detail}`).join(' | ') : ''
      assert.ok(detail.includes(`spec_invalid: ${code}`) || detail.includes(code), detail)
    })
  }

  it('shows the plain list, and not the good cards, when only one spec of three is bad', () => {
    const decision = decideSurface(
      withChange(0, (s) => (get(s, 'p1s').type = 'Banner')),
      CANDIDATES,
      yes,
    )
    assert.equal(decision.kind, 'list')
    assert.deepEqual(codes(decision), ['spec_invalid@0'])
  })

  it('shows the plain list when the renderer’s own check refuses a spec the validator passed', () => {
    const decision = decideSurface([pillCardSpec()], CANDIDATES, () => false)
    assert.deepEqual(codes(decision), ['renderer_refused@0'])
  })

  it('shows the plain list for a card whose candidate the host does not have', () => {
    assert.deepEqual(codes(decideSurface([pillCardSpec()], [{ id: 'other:1' }], yes)), ['candidate_unknown@0'])
  })

  it('shows the plain list for two cards on one candidate, and a focus view with no card', () => {
    assert.deepEqual(codes(decideSurface([pillCardSpec(), pillCardSpec()], CANDIDATES, yes)), ['candidate_repeated@1'])
    assert.deepEqual(codes(decideSurface([focusViewSpec()], CANDIDATES, yes)), ['focus_without_card@0'])
  })

  it('names the validator codes and never copies a spec’s words into the problem', () => {
    const decision = decideSurface(
      withChange(0, (s) => (get(s, 'p1s').props['parts'] = [{ text: '<b>SECRET-SPEC-TEXT</b>' }])),
      CANDIDATES,
      yes,
    )
    assert.equal(decision.kind, 'list')
    const text = JSON.stringify(decision)
    assert.ok(text.includes('prop_html'))
    assert.ok(!text.includes('SECRET-SPEC-TEXT'))
  })
})

describe('the plain row', () => {
  it('is built only from the candidate: sentence, scope words, state, evidence and its own actions', () => {
    const row = plainRow({
      id: 'approval-wanted:7f3a0c1e',
      sentence: [{ text: 'Finch ' }, { text: 'B2', strong: true }, { text: ' is ready.' }],
      scope: { kind: 'project', title: 'Finch', sharedWith: 3 },
      state: { tone: 'wait', words: 'Waiting on you' },
      source: 'live',
      actions: [
        { name: 'openRecord', label: 'Open B2' },
        { name: 'openApproval', label: 'Review and approve', primary: true },
      ],
    })
    assert.equal(row.sentence, 'Finch B2 is ready.')
    assert.equal(row.scope, 'Finch · 3 people')
    assert.equal(row.state, 'Waiting on you')
    assert.equal(row.evidence, 'live')
    assert.deepEqual(
      row.actions.map((a) => [a.name, a.primary]),
      [
        ['openRecord', false],
        ['openApproval', true],
      ],
    )
  })

  it('keeps someone’s own words: the quote among the evidence is said in the plain row, and nothing else is', () => {
    const row = plainRow({
      id: 'mention:1',
      evidence: [
        { label: '“Can you look at the hero?”', kind: 'quote' },
        { label: '2 h ago', kind: 'time' },
      ],
    })
    assert.equal(row.quote, '“Can you look at the hero?”')
    assert.equal(plainRow({ id: 'x:1', evidence: [{ label: '2 h ago', kind: 'time' }] }).quote, null)
    assert.equal(plainRow({ id: 'x:1' }).quote, null)
  })

  it('says what it does not know instead of inventing it: no scope is not private, no source is not live', () => {
    const row = plainRow({ id: 'x:1' })
    assert.equal(row.scope, 'Who can see this is not known.')
    assert.notEqual(row.scope, 'private to you')
    assert.equal(row.evidence, 'simulated')
    assert.equal(evidenceWords('replayed'), 'replayed')
    assert.deepEqual(row.actions, [])
  })
})

describe('an action the pilot does not serve', () => {
  it('is refused in words, and the served ones are not', () => {
    assert.ok(unservedWords('regenerate'))
    assert.equal(unservedWords('markSeen'), null)
    assert.equal(unservedWords('openRecord'), null)
  })
})

describe('the evidence label of a card', () => {
  it('is the one the card’s spec carries, and never live when the spec says nothing readable', () => {
    assert.equal(sourceOf(pillCardSpec()), 'simulated')
    const live = actionCardSpec()
    assert.equal(sourceOf(live), 'simulated')
    get(live, 'c1').props['source'] = 'live'
    assert.equal(sourceOf(live), 'live')
    get(live, 'c1').props['source'] = 'verified'
    assert.equal(sourceOf(live), 'simulated')
    assert.equal(sourceOf({ root: 'nope', elements: {} }), 'simulated')
  })
})
