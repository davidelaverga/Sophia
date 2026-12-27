// The research card's trail in words (docs/plans/research-live-sources.md), and the proposal's shape read strictly.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseResearchSteps, type ResearchStep } from '../../api/research-steps.ts'
import { lastReadWords, thinkingWords, trailMode, trailRows, trailSummary } from './read-trail-view.ts'

const step = (over: Partial<ResearchStep> & { id: string }): ResearchStep => ({
  kind: 'read',
  state: 'done',
  query: null,
  url: 'https://example.org/page',
  sourceId: `source-${over.id}`,
  title: 'A page',
  coverage: 'complete',
  results: null,
  originHttpStatus: 200,
  startedAt: `2026-12-21T10:00:0${over.id}.000Z`,
  ...over,
})
const searching = step({
  id: '1',
  kind: 'search',
  state: 'under_way',
  query: 'retry a render',
  url: null,
  sourceId: null,
  title: null,
  coverage: null,
  originHttpStatus: null,
})
const only = (s: ResearchStep, mode: Parameters<typeof trailRows>[1] = 'running', cited: string[] | null = null) => {
  const [row] = trailRows([s], mode, cited && new Set(cited))
  assert.ok(row)
  return row
}

describe('a step in words', () => {
  it('a search: under way, with its results, with none, with no answer', () => {
    assert.deepEqual([only(searching).title, only(searching).meta], ['Searching “retry a render”', null])
    const done = only({ ...searching, state: 'done', results: 1 })
    assert.deepEqual([done.title, done.meta], ['Searched “retry a render”', '1 result'])
    assert.equal(only({ ...searching, state: 'done', results: 0 }).meta, 'Nothing found')
    assert.equal(only({ ...searching, state: 'failed' }).meta, 'No answer')
  })

  it('a page: its site while she reads it, then its title and how much of it she read', () => {
    const open = only(step({ id: '1', state: 'under_way', title: null, coverage: null, sourceId: null }))
    assert.deepEqual([open.title, open.meta], ['Reading example.org', null])
    assert.deepEqual([only(step({ id: '1' })).title, only(step({ id: '1' })).meta], ['A page', 'example.org'])
    assert.equal(only(step({ id: '1', coverage: 'partial' })).meta, 'example.org · Read in part')
    // No title: its site is the title, never said twice.
    const bare = only(step({ id: '1', title: ' ' }))
    assert.deepEqual([bare.title, bare.meta], ['example.org', null])
  })

  it('a page that did not open says why when the site said it', () => {
    const shut = step({ id: '1', state: 'failed', title: null, coverage: null, sourceId: null })
    assert.equal(only({ ...shut, originHttpStatus: 403 }).meta, 'The site refused it (403)')
    assert.equal(only({ ...shut, originHttpStatus: null }).meta, 'It didn’t open')
  })

  it('only a web address is a link, and only once it is not being opened', () => {
    assert.equal(only(step({ id: '1', state: 'under_way' })).href, null)
    assert.equal(only(step({ id: '1' })).href, 'https://example.org/page')
    assert.equal(only(step({ id: '1', url: 'javascript:alert(1)' })).href, null)
  })

  it('a step left open once the research is not running is not finished, never under way', () => {
    for (const mode of ['paused', 'ended'] as const) {
      const row = only(searching, mode)
      assert.deepEqual([row.state, row.meta, row.title], ['unfinished', 'Not finished', 'Searched “retry a render”'])
    }
  })
})

describe('the rows', () => {
  const steps = [step({ id: '3' }), searching, step({ id: '2', state: 'failed', sourceId: null })]

  it('stand in the order they began, however they are served', () => {
    assert.deepEqual(
      trailRows(steps, 'running', null).map((r) => r.id),
      ['1', '2', '3'],
    )
  })

  it('say what is cited only once the report’s sources are read, and never of a search', () => {
    assert.deepEqual(
      trailRows(steps, 'ended', null).map((r) => r.cited),
      [null, null, null],
    )
    assert.deepEqual(
      trailRows(steps, 'ended', new Set(['source-3'])).map((r) => r.cited),
      [null, null, true],
    )
    assert.equal(only(step({ id: '4' }), 'ended', ['source-3']).cited, false)
  })
})

describe('the line it folds into', () => {
  const read = [step({ id: '1' }), step({ id: '2' }), step({ id: '3', state: 'failed', sourceId: null })]

  it('counts what was read, what is cited once known, and what did not open', () => {
    assert.equal(trailSummary(read, null), '2 sources read · 1 didn’t open')
    assert.equal(trailSummary(read, new Set(['source-1'])), '2 sources read · 1 cited · 1 didn’t open')
    assert.equal(trailSummary([step({ id: '1' })], null), '1 source read')
    assert.equal(trailSummary([searching], null), 'No source read')
  })

  it('a page whose text she could not read is not a source read', () => {
    assert.equal(trailSummary([step({ id: '1', coverage: 'unsupported' })], null), 'No source read')
  })
})

describe('between steps', () => {
  it('says she is at work only while the record says so and nothing else is under way', () => {
    assert.equal(thinkingWords([], true, 'running'), 'Thinking about the question')
    assert.equal(thinkingWords([step({ id: '1' })], true, 'running'), 'Working through what she read')
    assert.equal(thinkingWords([searching], true, 'running'), null)
    assert.equal(thinkingWords([], false, 'running'), null)
    assert.equal(thinkingWords([], true, 'ended'), null)
  })

  it('a screen reader hears the last page read, not one that failed', () => {
    const steps = [step({ id: '1', title: 'First' }), step({ id: '2', state: 'failed' })]
    assert.equal(lastReadWords(trailRows(steps, 'running', null), steps), 'Read: First')
    assert.equal(lastReadWords([], []), '')
  })
})

describe('the mode', () => {
  it('held keeps her work open; every other end folds it', () => {
    assert.equal(trailMode('researching'), 'running')
    assert.equal(trailMode('held'), 'paused')
    for (const state of ['ready', 'partial', 'completed', 'not_produced', 'replaced', 'stopped'] as const) {
      assert.equal(trailMode(state), 'ended')
    }
  })
})

describe('the proposal’s reply', () => {
  it('is read as proposed', () => {
    const reply = { steps: [step({ id: '1' })], thinking: false }
    assert.deepEqual(parseResearchSteps(reply), reply)
  })

  it('refuses any other shape', () => {
    const one = step({ id: '1' })
    for (const wrong of [
      null,
      [],
      { steps: [one] },
      { steps: {}, thinking: true },
      { steps: [{ ...one, state: 'reading' }], thinking: true },
      { steps: [{ ...one, coverage: 'whole' }], thinking: true },
      { steps: [{ ...one, results: -1 }], thinking: true },
      { steps: [{ ...one, url: undefined }], thinking: true },
    ]) {
      assert.throws(() => parseResearchSteps(wrong), /couldn’t be read/)
    }
  })
})
