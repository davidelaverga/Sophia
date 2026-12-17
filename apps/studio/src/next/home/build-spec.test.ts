import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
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
