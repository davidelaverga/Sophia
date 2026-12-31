import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  countWords,
  EMPTY_LINE,
  homeView,
  listOf,
  newWords,
  NO_PROBLEMS,
  problemsNote,
  REFRESH_FAILED,
  tallyProblems,
  waitingHeading,
} from './home-view.ts'
import { FIVE, NOW, at, need, project } from './test-support.ts'
import { toCandidates } from './to-candidates.ts'

const cands = (extra: Parameters<typeof need>[0][] = []) =>
  toCandidates([...FIVE, ...extra.map(need)], [project()], NOW, 'simulated').candidates
const view = (extra: Parameters<typeof need>[0][] = [], letGo = new Set<string>()) =>
  homeView({ candidates: cands(extra), dropped: 0, now: NOW, letGo })

describe('homeView', () => {
  it('leads with the first by the rules, four beside, the rest waiting, and drops nothing', () => {
    const extra = [1, 2, 3].map((n) => ({ id: `reply:r${n}`, kind: 'reply', projectId: null, projectTitle: null }))
    const v = view(extra)
    assert.equal(v.beside.length, 4)
    assert.equal(1 + v.beside.length + v.waiting.length, 8)
    assert.equal(v.lead?.kind, 'decision')
  })

  it('puts what expires within the hour first, whatever its kind', () => {
    const v = view([{ id: 'guest:soon', kind: 'guest', expiresAt: at(5) }])
    assert.equal(v.lead?.id, 'guest:guest:soon')
    assert.equal(v.beside[0]?.kind, 'decision')
  })

  it('never lets an expired item lead or sit beside, and keeps it in waiting', () => {
    const v = view([{ id: 'decision:late', kind: 'decision', expiresAt: at(-120) }])
    const late = 'decision:decision:late'
    assert.notEqual(v.lead?.id, late)
    assert.ok(!v.beside.some((c) => c.id === late))
    assert.equal(v.waiting.at(-1)?.id, late)
  })

  it('does not show one expired more than 3 days, nor one let go, and says how many', () => {
    const old = { id: 'decision:old', kind: 'decision', expiresAt: at(-5 * 24 * 60) }
    const late = { id: 'decision:late', kind: 'decision', expiresAt: at(-120) }
    const v = view([old, late], new Set(['decision:decision:late']))
    assert.equal(v.gone, 2)
    assert.equal(listOf(v).length, 5)
  })

  it('places a new arrival at the end of the visible set when given the order before', () => {
    const first = homeView({ candidates: cands(), dropped: 0, now: NOW, letGo: new Set() })
    const more = cands([{ id: 'mention:new', kind: 'mention' }])
    const v = homeView({ candidates: more, dropped: 0, now: NOW, letGo: new Set(), previousOrder: first.order })
    assert.deepEqual(v.fresh, ['mention:mention:new'])
    assert.equal(v.lead?.id, first.lead?.id)
  })

  it('is empty with no candidates, in today’s words', () => {
    const v = homeView({ candidates: [], dropped: 2, now: NOW, letGo: new Set() })
    assert.equal(v.lead, null)
    assert.equal(v.dropped, 2)
    assert.equal(EMPTY_LINE, 'Nothing waits on you right now')
    assert.equal(countWords(v), 'Nothing waits on you right now')
    assert.equal(waitingHeading(7), 'Everything waiting (7)')
  })
})

describe('the surface’s fallback, counted quietly', () => {
  it('counts each fall back and keeps codes only, sorted, from the host and the validator', () => {
    let tally = NO_PROBLEMS
    tally = tallyProblems(tally, [{ code: 'spec_invalid', detail: 'prop_url, sentence_too_long' }])
    tally = tallyProblems(tally, [{ code: 'candidate_unknown', detail: 'decision:some words <b>' }])
    assert.equal(tally.times, 2)
    assert.deepEqual(tally.codes, ['candidate_unknown', 'prop_url', 'sentence_too_long', 'spec_invalid'])
    assert.equal(
      problemsNote(tally),
      'Shown as a plain list 2 times (candidate_unknown, prop_url, sentence_too_long, spec_invalid).',
    )
    assert.ok(!problemsNote(tally).includes('<b>'))
  })

  it('says once for one, and an empty report changes nothing', () => {
    const one = tallyProblems(NO_PROBLEMS, [{ code: 'renderer_refused', detail: 'json-render' }])
    assert.equal(problemsNote(one), 'Shown as a plain list once (renderer_refused).')
    assert.equal(tallyProblems(one, []), one)
  })

  it('says what arrived and that a refresh failed', () => {
    assert.equal(newWords(1), '1 new thing arrived.')
    assert.equal(newWords(3), '3 new things arrived.')
    assert.match(REFRESH_FAILED, /read last/)
  })
})
