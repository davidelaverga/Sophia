import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { SENTENCE_MAX, cutText } from './sentence-view.ts'
import { FIVE, NOW, need, project } from './test-support.ts'
import { toCandidates } from './to-candidates.ts'

const text = (parts: readonly { text: string }[]) => parts.map((p) => p.text).join('')
const built = () => toCandidates(FIVE, [project()], NOW, 'simulated').candidates

describe('the sentence of each kind', () => {
  it('uses fixed templates and quotes what other people wrote', () => {
    const said = Object.fromEntries(built().map((c) => [c.kind, text(c.sentence)]))
    assert.equal(said['decision'], 'A decision is waiting: “Ship the retry with the hotfix?”')
    assert.equal(said['permission'], 'Permission is asked: “Claude Code asks to run the export tests”')
    assert.equal(said['mention'], 'Ines mentioned you.')
    assert.equal(said['guest'], 'Let Mara Quinn into the call?')
    assert.equal(said['reply'], 'Sophia replied: “The launch date depends on two answers”')
  })

  it('says only who for a mention, with the name strong, and keeps the words for the quote tile', () => {
    const c = built().find((x) => x.kind === 'mention')
    assert.ok(c)
    assert.deepEqual(c.sentence, [{ text: 'Ines mentioned you', strong: true }, { text: '.' }])
    assert.deepEqual(
      c.evidence.map((t) => t.label),
      ['“Can you check the door plan before Friday?”'],
    )
    const anon = toCandidates(
      [need({ id: 'm', kind: 'mention', title: 'Hello', detail: null })],
      [project()],
      NOW,
      'simulated',
    ).candidates[0]
    assert.equal(anon && text(anon.sentence), 'You were mentioned.')
    const long = toCandidates(
      [need({ id: 'm2', kind: 'mention', title: 'Hello', detail: 'x'.repeat(400) })],
      [project()],
      NOW,
      'simulated',
    ).candidates[0]
    assert.ok(long && text(long.sentence).length <= SENTENCE_MAX)
  })

  it('says the same action words as today’s Home, where the press does what today’s does', () => {
    const labels = Object.fromEntries(built().map((c) => [c.kind, c.actions.map((a) => a.label)]))
    assert.deepEqual(labels['decision'], ['Decide'])
    assert.deepEqual(labels['reply'], ['Read', 'Mark seen'])
  })

  it('says what the press does where it is not today’s: a permission opens its task, a guest is let in here', () => {
    const actions = Object.fromEntries(built().map((c) => [c.kind, c.actions]))
    // A permission is answered in its tool; the Studio shows it on its task, so no «Allow or refuse» is offered.
    assert.deepEqual(actions['permission'], [{ name: 'openRecord', label: 'Open in Tasks', primary: true }])
    assert.deepEqual(actions['guest'], [
      { name: 'openRecord', label: 'Open Finch', primary: false },
      { name: 'letIn', label: 'Let in', primary: true },
    ])
    const untitled = toCandidates(
      [need({ id: 'guest:g2', kind: 'guest', title: 'A guest', projectTitle: '  ' })],
      [project()],
      NOW,
      'simulated',
    )
    assert.deepEqual(
      untitled.candidates[0]?.actions.map((a) => a.label),
      ['Open', 'Let in'],
    )
    const long = need({ id: 'guest:g3', kind: 'guest', title: 'A guest', projectTitle: 'x'.repeat(90) })
    const cut = toCandidates([long], [project()], NOW, 'simulated').candidates[0]?.actions[0]?.label ?? ''
    assert.ok(cut.length <= 40 && cut.endsWith('…'), cut)
  })

  it('says the deadline in today’s words, and a guest’s wait', () => {
    const states = Object.fromEntries(built().map((c) => [c.kind, c.state]))
    assert.deepEqual(states['decision'], { tone: 'stop', words: 'Answer within 20 min' })
    assert.deepEqual(states['guest'], { tone: 'wait', words: 'Waiting 3 min' })
    assert.equal(states['reply'], null)
  })

  it('never passes the limit, and cuts at a character, keeping the quote closed', () => {
    for (const kind of ['decision', 'permission', 'mention', 'guest', 'poll']) {
      const long = need({ id: `${kind}:L`, kind, title: '😀'.repeat(300), detail: 'x'.repeat(200) })
      const c = toCandidates([long], [project()], NOW, 'simulated').candidates[0]
      assert.ok(c)
      const said = text(c.sentence)
      assert.ok(said.length <= SENTENCE_MAX, `${kind}: ${said.length}`)
      assert.ok(!/[\ud800-\udbff]$/.test(said.replace(/[”…]$/, '')) || said.endsWith('…') || said.endsWith('”'))
    }
    assert.equal(cutText('😀😀😀', 4), '😀…')
  })

  it('has words for a need with no title', () => {
    const c = toCandidates([need({ id: 'a', kind: 'decision', title: '  ' })], [project()], NOW, 'simulated')
      .candidates[0]
    assert.equal(c && text(c.sentence), 'Something is waiting for you.')
  })
})

describe('a need of a kind not known', () => {
  it('has its own kind, `other`, a plain sentence and only Open', () => {
    const c = toCandidates([need({ id: 'poll:z', kind: 'poll', title: 'Pick a date' })], [project()], NOW, 'simulated')
      .candidates[0]
    assert.equal(c?.kind, 'other')
    assert.equal(c && text(c.sentence), 'Something is waiting: “Pick a date”')
    assert.deepEqual(c?.actions, [{ name: 'openRecord', label: 'Open', primary: true }])
  })
})
