import assert from 'node:assert/strict'
import { test } from 'node:test'
import { follow, type Run, type RunRead } from './follow.ts'
import type { RunKind } from './report-view.ts'

type Answer = RunRead | null | Error
const some = (...kinds: RunKind[]): RunRead => ({
  events: kinds.map((kind, i) => ({ seq: i + 1, kind })),
  source: 'simulated',
})

/** A reader over scripted answers; it is stopped when they run out. */
async function watch(answers: Answer[], rest: () => boolean = () => false) {
  const stop = new AbortController()
  const runs: Run[] = []
  const asked: { after: number; whole: boolean }[] = []
  let news = 0
  await follow({
    read: (after, whole) => {
      asked.push({ after, whole })
      const answer = answers.shift()
      if (answers.length === 0) stop.abort()
      if (answer instanceof Error) return Promise.reject(answer)
      return Promise.resolve(answer ?? null)
    },
    signal: stop.signal,
    paceMs: 0,
    onRun: (run) => runs.push(run),
    onNews: () => {
      news += 1
    },
    rest,
  })
  return { runs, asked, news, sources: runs.map((r) => r.source) }
}

test('a look that fails never says where the run comes from: not live, not anything', async () => {
  const failed = await watch([new Error('503'), new Error('offline'), new Error('503'), new Error('503')])
  assert.deepEqual(failed.sources, [])
  // Settled or not, it keeps asking until an answer says the source.
  const settled = await watch([new Error('503'), new Error('503'), some('accepted'), some('accepted')], () => true)
  assert.equal(settled.asked.length, 3)
  assert.deepEqual(settled.sources, ['simulated'])
})

test('a look given up as the page moves on says nothing', async () => {
  const stop = new AbortController()
  const runs: Run[] = []
  await follow({
    read: () => {
      stop.abort()
      return Promise.reject(new DOMException('gone', 'AbortError'))
    },
    signal: stop.signal,
    paceMs: 0,
    onRun: (run) => runs.push(run),
    onNews: () => undefined,
    rest: () => false,
  })
  assert.deepEqual(runs, [])
  // Answered after the page moved on: still nothing.
  const late = new AbortController()
  const after: Run[] = []
  await follow({
    read: () => {
      late.abort()
      return Promise.resolve(null)
    },
    signal: late.signal,
    paceMs: 0,
    onRun: (run) => after.push(run),
    onNews: () => undefined,
    rest: () => false,
  })
  assert.deepEqual(after, [])
})

test('only an answer that no events are served, at the first look, makes the record the project own', async () => {
  const unserved = await watch([null, some('accepted')])
  assert.deepEqual(unserved.sources, ['live'])
  assert.equal(unserved.asked.length, 1)
})

test('a source once known is never changed by a later look that finds nothing served', async () => {
  const known = await watch([some('accepted'), null, new Error('503'), some('accepted', 'started'), null])
  assert.deepEqual(known.sources, ['simulated', 'simulated'])
  assert.equal(known.runs.at(-1)?.stream.events.length, 2)
})

test('it rests after the look that found everything settled, and asks the record again at each arrival', async () => {
  let settled = false
  const run = await watch([some('accepted'), some('accepted', 'started'), some('accepted', 'started')], () => settled)
  assert.equal(run.news, 2)
  settled = true
  const resting = await watch([some('accepted'), some('accepted', 'started')], () => settled)
  assert.equal(resting.asked.length, 1)
})

test('after a gap the whole run is asked for, and the record is read again', async () => {
  const gapped: RunRead = { events: [{ seq: 3, kind: 'provider_done' }], source: 'simulated' }
  const run = await watch([some('accepted'), gapped, some('accepted', 'started', 'provider_done'), some()])
  assert.deepEqual(run.asked.slice(0, 3), [
    { after: 0, whole: false },
    { after: 1, whole: false },
    { after: 1, whole: true },
  ])
  assert.ok(run.runs[1]?.stream.gap)
  assert.equal(run.runs[1]?.stream.events.length, 1)
  assert.equal(run.runs[2]?.stream.events.length, 3)
  // The first event, the gap, and the two that the whole read brought.
  assert.equal(run.news, 3)
})
