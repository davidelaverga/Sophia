import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  changesOf,
  lastSeq,
  NO_STREAM,
  readEvents,
  rebased,
  reportOf,
  settled,
  STAGE_NAMES,
  taken,
  type BuildRecord,
  type RunEvent,
  type RunKind,
  type RunSource,
} from './report-view.ts'

const COMMIT = 'c4d1da7e'.repeat(5)
const sent = { id: 'export' } as unknown as NonNullable<BuildRecord['export']>
const back = { id: 'r1', candidateSha: COMMIT, pullRequestNumber: 41 } as unknown as BuildRecord['returns'][number]
type Check = NonNullable<NonNullable<BuildRecord['verification']>['checks']>['sourceReview']

type Status = NonNullable<BuildRecord['verification']>['status']
/** A record: by default a review that passed has its app check passed and is verified, as a finished Build is. */
const record = (
  handed: boolean,
  returned = false,
  review: Check = 'pending',
  app: Check = review === 'passed' ? 'passed' : 'pending',
  status: Status = review === 'passed' && app === 'passed' ? 'verified_in_app' : 'reported',
): BuildRecord => ({
  export: handed ? sent : null,
  returns: returned ? [back] : [],
  verification: {
    status,
    currentReturnId: returned ? 'r1' : null,
    receipts: [],
    checks: { sourceReview: review, deployedApp: app },
  },
})
const run = (...kinds: RunKind[]): RunEvent[] => kinds.map((kind, i) => ({ seq: i + 1, kind }))
const states = (r: ReturnType<typeof reportOf>) => r.stages.map((s) => s.state)

test('the report is always the same four stages, in the same order', () => {
  const report = reportOf(record(false), NO_STREAM, 'B2', 'live')
  assert.deepEqual(
    report.stages.map((s) => s.name),
    [...STAGE_NAMES],
  )
  assert.deepEqual(states(report), ['next', 'next', 'next', 'next'])
  assert.equal(report.stage, 'none')
})

test('only the record makes a stage done: handed over, then returned, then checked', () => {
  assert.deepEqual(states(reportOf(record(true), NO_STREAM, 'B2', 'live')), ['done', 'now', 'next', 'next'])
  assert.deepEqual(states(reportOf(record(true, true), NO_STREAM, 'B2', 'live')), ['done', 'done', 'done', 'now'])
  const checked = reportOf(record(true, true, 'passed'), NO_STREAM, 'B2', 'live')
  assert.deepEqual(states(checked), ['done', 'done', 'done', 'done'])
  assert.ok(settled(checked))
})

test('a builder that says done, with no return in the record, is not confirmed and never done', () => {
  for (const claim of ['provider_done', 'returned', 'checked'] as const) {
    const report = reportOf(record(true), rebased(run('accepted', 'started', claim)), 'B2', 'live')
    assert.equal(report.stage, 'unconfirmed')
    assert.deepEqual(states(report), ['done', 'unknown', 'next', 'next'])
    assert.match(report.line, /not confirmed/u)
    assert.equal(report.returned, null)
    assert.ok(!settled(report))
  }
})

test('events say where the run is, and nothing before the handoff is in the record', () => {
  assert.match(reportOf(record(true), rebased(run('accepted')), 'B2', 'live').line, /^B2 is with Build\.$/u)
  assert.match(reportOf(record(true), rebased(run('accepted', 'started')), 'B2', 'live').line, /has started/u)
  // Events without a handoff in the record change nothing.
  assert.equal(reportOf(record(false), rebased(run('accepted', 'provider_done')), 'B2', 'live').stage, 'none')
})

test('a returned build shows its commit and its checks as the record holds them', () => {
  const report = reportOf(record(true, true, 'failed'), NO_STREAM, 'B2', 'live')
  assert.equal(report.returned?.commit, COMMIT)
  assert.equal(report.returned?.pullRequest, 41)
  assert.equal(report.returned?.sourceReview, 'failed')
  assert.equal(report.returned?.deployedApp, 'pending')
  assert.equal(report.stage, 'check-failed')
  assert.deepEqual(states(report), ['done', 'done', 'done', 'unknown'])
  assert.match(report.line, /c4d1da7.*its source review did not pass/u)
})

test('checked is the record verified with both checks passed; one check passed is a return still being checked', () => {
  const waiting = reportOf(record(true, true, 'passed', 'pending', 'awaiting_verification'), NO_STREAM, 'B2', 'live')
  assert.equal(waiting.stage, 'returned')
  assert.deepEqual(states(waiting), ['done', 'done', 'done', 'now'])
  assert.match(waiting.line, /source review passed; the app check is waiting/u)
  assert.doesNotMatch(waiting.line, /built/u)
  assert.ok(!settled(waiting))
  // Both passed, and the record has not said verified: still not checked.
  const unsaid = reportOf(record(true, true, 'passed', 'passed', 'awaiting_verification'), NO_STREAM, 'B2', 'live')
  assert.equal(unsaid.stage, 'returned')
  assert.match(unsaid.line, /does not show it verified/u)
  // The record says verified, and a check disagrees: the checks are believed.
  assert.equal(
    reportOf(record(true, true, 'passed', 'pending', 'verified_in_app'), NO_STREAM, 'B2', 'live').stage,
    'returned',
  )
  for (const app of ['failed', 'blocked', 'unknown', 'authority_withdrawn'] as const) {
    const failed = reportOf(record(true, true, 'passed', app, 'awaiting_verification'), NO_STREAM, 'B2', 'live')
    assert.equal(failed.stage, 'check-failed')
    assert.match(failed.line, /its source review passed, but the app check /u)
    assert.ok(settled(failed))
  }
  assert.match(
    reportOf(record(true, true, 'pending', 'failed'), NO_STREAM, 'B2', 'live').line,
    /and its app check did not pass/u,
  )
})

test('once the record is settled, a gap in the events is no longer said to be read again', () => {
  const gapped = taken(rebased(run('accepted')), [{ seq: 3, kind: 'provider_done' }])
  assert.ok(reportOf(record(true, true), gapped, 'B2', 'live').needsSnapshot)
  assert.ok(!reportOf(record(true, true, 'passed'), gapped, 'B2', 'live').needsSnapshot)
  assert.ok(!reportOf(record(true, true, 'failed'), gapped, 'B2', 'live').needsSnapshot)
})

test('events are taken in order; one past a missing one is a gap and nothing after it is used', () => {
  const first = taken(NO_STREAM, [{ seq: 1, kind: 'accepted' }])
  assert.equal(lastSeq(first), 1)
  const gapped = taken(first, [
    { seq: 3, kind: 'provider_done' },
    { seq: 4, kind: 'returned' },
  ])
  assert.ok(gapped.gap)
  assert.equal(lastSeq(gapped), 1)
  // The report invents nothing from what lay past the gap, and says the record is being read again.
  const report = reportOf(record(true), gapped, 'B2', 'live')
  assert.equal(report.stage, 'building')
  assert.ok(report.needsSnapshot)
  // Nothing more is taken until the whole run is read.
  assert.equal(taken(gapped, [{ seq: 2, kind: 'started' }]), gapped)
  const whole = rebased(run('accepted', 'started', 'provider_done'))
  assert.ok(!whole.gap)
  assert.equal(lastSeq(whole), 3)
})

test('events already taken are not taken twice, and what is not an event is left out', () => {
  const stream = taken(rebased(run('accepted', 'started')), run('accepted', 'started', 'provider_done'))
  assert.equal(stream.events.length, 3)
  const read = readEvents({
    events: [{ seq: 2, kind: 'started' }, { seq: 'x' }, null, { seq: 1, kind: 'accepted' }, { seq: 3, kind: 'built' }],
  })
  assert.deepEqual(read, run('accepted', 'started'))
  assert.deepEqual(readEvents(null), [])
  // The API writes sequences as decimal strings (api/README): they are read as the numbers they are.
  const written = readEvents({
    events: [
      { seq: '2', kind: 'started' },
      { seq: '1', kind: 'accepted' },
      { seq: '03', kind: 'returned' },
      { seq: '0', kind: 'checked' },
      { seq: '1.5', kind: 'checked' },
    ],
  })
  assert.deepEqual(written, run('accepted', 'started'))
})

test('a run that is not the project own is never called built, whatever its record says', () => {
  const sources: RunSource[] = ['simulated', 'replayed']
  const records = [
    record(false),
    record(true),
    record(true, true),
    record(true, true, 'passed'),
    record(true, true, 'failed'),
    record(true, true, 'passed', 'pending', 'awaiting_verification'),
    record(true, true, 'passed', 'failed', 'awaiting_verification'),
  ]
  const streams = [NO_STREAM, rebased(run('accepted', 'started', 'provider_done', 'returned', 'checked'))]
  for (const source of sources) {
    for (const each of records) {
      for (const stream of streams) {
        assert.doesNotMatch(reportOf(each, stream, 'B2', source).line, /\bbuilt\b/iu)
      }
    }
  }
  assert.match(reportOf(record(true, true, 'passed'), NO_STREAM, 'B2', 'simulated').line, /^In this simulated run/u)
  assert.match(reportOf(record(true, true, 'passed'), NO_STREAM, 'B2', 'replayed').line, /^In this recorded run/u)
  assert.match(reportOf(record(true, true, 'passed'), NO_STREAM, 'B2', 'live').line, /is built and checked/u)
})

const box = (id: string, x: number, w = 0.2) => ({ id, label: `The ${id}`, x, y: 0.1, w, h: 0.1 })

test('what a version changes: each element new, moved, resized or gone, then the page summary', () => {
  const groups = changesOf(
    [box('title', 0.1), box('send', 0.1), box('old', 0.5), box('note', 0.3)],
    [box('title', 0.1), box('send', 0.4), box('card', 0.6), box('note', 0.3, 0.4)],
    ' Adds a card. ',
    'B2',
  )
  assert.deepEqual(groups, [
    { level: 'component', name: 'The send', changes: ['Moved'] },
    { level: 'component', name: 'The card', changes: ['New in this version'] },
    { level: 'component', name: 'The note', changes: ['Resized'] },
    { level: 'component', name: 'The old', changes: ['Removed in this version'] },
    { level: 'page', name: 'B2', changes: ['Adds a card.'] },
  ])
  assert.deepEqual(changesOf([], [], '', 'B2'), [])
})
