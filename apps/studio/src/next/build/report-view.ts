// The Build report (VP-09), worked out from two things and nothing else: the Build record Sophia keeps (the handoff, the
// returns, the checks: api/explore-build-handoff.ts) and the run's events as they arrive. Only the record makes a stage
// done. An event can say where the run is now; a builder's «done» that the record does not hold yet reads «not
// confirmed». Events are taken in order: one that arrives past a missing one is a gap, nothing after it is used, and
// the whole record is asked for again. Pure.
import type { BuildDestination } from '../../api/explore-build-handoff.ts'
import type { ChangeGroup } from '../surface/components/change-view.ts'
import type { StageFacts, StageState } from '../surface/components/stage-view.ts'

export type BuildRecord = Pick<BuildDestination, 'export' | 'returns' | 'verification'>
/** Where what is shown came from: only `live` is the project's own record of a real run. */
export type RunSource = 'live' | 'replayed' | 'simulated'

export const RUN_KINDS = ['accepted', 'started', 'provider_done', 'returned', 'checked'] as const
export type RunKind = (typeof RUN_KINDS)[number]

export interface RunEvent {
  /** Its place in the run, from 1, with none missing. */
  readonly seq: number
  readonly kind: RunKind
}

export interface Stream {
  /** The events taken so far: in order, from the first, none missing. */
  readonly events: readonly RunEvent[]
  /** One arrived past a missing one: the whole run is to be read again before anything more is taken. */
  readonly gap: boolean
}

export const NO_STREAM: Stream = { events: [], gap: false }

const isKind = (value: unknown): value is RunKind => RUN_KINDS.some((kind) => kind === value)

function readEvent(item: unknown): RunEvent[] {
  if (typeof item !== 'object' || item === null) return []
  const kind: unknown = Reflect.get(item, 'kind')
  const seq = seqOf(Reflect.get(item, 'seq'))
  return seq !== null && isKind(kind) ? [{ seq, kind }] : []
}

/** A place in the run as the API writes it (a decimal string, api/README) or as a number: a whole one, from 1. */
function seqOf(value: unknown): number | null {
  const seq = typeof value === 'string' && /^[1-9]\d{0,15}$/u.test(value) ? Number(value) : value
  return typeof seq === 'number' && Number.isSafeInteger(seq) && seq >= 1 ? seq : null
}

/** Events as read: anything that is not an event is left out, and the rest are put in their order. */
export function readEvents(value: unknown): RunEvent[] {
  const list: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'events') : null
  if (!Array.isArray(list)) return []
  return list.flatMap((item: unknown) => readEvent(item)).toSorted((a, b) => a.seq - b.seq)
}

export const lastSeq = (stream: Stream): number => stream.events.at(-1)?.seq ?? 0

/** The stream after more events arrive: each is taken only as the next in line; one past a missing one is a gap. */
export function taken(stream: Stream, arrived: readonly RunEvent[]): Stream {
  if (stream.gap) return stream
  const events = [...stream.events]
  for (const event of arrived.toSorted((a, b) => a.seq - b.seq)) {
    const next = (events.at(-1)?.seq ?? 0) + 1
    if (event.seq < next) continue
    if (event.seq > next) return { events, gap: true }
    events.push(event)
  }
  return { events, gap: false }
}

/** The stream from a whole read of the run: what it holds from the first with none missing, and a gap if it has one. */
export const rebased = (whole: readonly RunEvent[]): Stream => taken(NO_STREAM, whole)

export type CheckWord = 'passed' | 'failed' | 'blocked' | 'unknown' | 'pending' | 'authority_withdrawn'

export interface Returned {
  /** The commit the builder returned, where the return names one. */
  readonly commit: string | null
  readonly pullRequest: number | null
  readonly merged: string | null
  /** The checks as the record holds them. */
  readonly sourceReview: CheckWord
  readonly deployedApp: CheckWord
  /** The record itself says the return is verified in the app. */
  readonly verified: boolean
}

export type ReportStage = 'none' | 'building' | 'unconfirmed' | 'returned' | 'check-failed' | 'checked'

export interface Report {
  readonly stage: ReportStage
  /** Handed over, Building, Returned, Checked: always these four, in this order. */
  readonly stages: readonly StageFacts[]
  /** The one line that says where the Build is. */
  readonly line: string
  readonly returned: Returned | null
  /** A gap in the events: the record is being read again, and nothing is guessed meanwhile. */
  readonly needsSnapshot: boolean
}

export const STAGE_NAMES = ['Handed over', 'Building', 'Returned', 'Checked'] as const

/** The return the checks are about: the one the record calls current, else the last reported. */
function currentReturn(record: BuildRecord) {
  const named = record.verification?.currentReturnId
  return record.returns.find((r) => r.id === named) ?? record.returns.at(-1) ?? null
}

function returnedOf(record: BuildRecord): Returned | null {
  const back = currentReturn(record)
  if (!back) return null
  const checks = record.verification?.checks
  return {
    commit: back.candidateSha ?? null,
    pullRequest: back.pullRequestNumber ?? null,
    merged: back.mergeSha ?? null,
    sourceReview: checks?.sourceReview ?? 'pending',
    deployedApp: checks?.deployedApp ?? 'pending',
    verified: record.verification?.status === 'verified_in_app',
  }
}

/** A builder's word that it finished, or that something came back: a claim until the record holds the return. */
const claimed = (stream: Stream): boolean =>
  stream.events.some((e) => e.kind === 'provider_done' || e.kind === 'returned' || e.kind === 'checked')

function stageOf(record: BuildRecord, stream: Stream, back: Returned | null): ReportStage {
  if (!record.export) return 'none'
  if (!back) return claimed(stream) ? 'unconfirmed' : 'building'
  if (failedCheck(back) !== null) return 'check-failed'
  // Checked is the record's word, with both checks behind it: one check passed is a return still being checked.
  return back.verified && back.sourceReview === 'passed' && back.deployedApp === 'passed' ? 'checked' : 'returned'
}

const CHECK_NAMES = { sourceReview: 'source review', deployedApp: 'app check' } as const
type CheckName = keyof typeof CHECK_NAMES
const settledBadly = (word: CheckWord): boolean => word !== 'passed' && word !== 'pending'

/** The first check the record holds as anything but passed or waiting, or null. */
const failedCheck = (back: Returned): CheckName | null =>
  settledBadly(back.sourceReview) ? 'sourceReview' : settledBadly(back.deployedApp) ? 'deployedApp' : null

const STATES: Readonly<Record<ReportStage, readonly [StageState, StageState, StageState, StageState]>> = {
  none: ['next', 'next', 'next', 'next'],
  building: ['done', 'now', 'next', 'next'],
  unconfirmed: ['done', 'unknown', 'next', 'next'],
  returned: ['done', 'done', 'done', 'now'],
  // A check that did not pass is not a stage done, and not one still to come. The catalog's stage has four states and
  // none for «did not pass», so it stands as its fourth; the line above the stages says what the record holds.
  'check-failed': ['done', 'done', 'done', 'unknown'],
  checked: ['done', 'done', 'done', 'done'],
}

/** A commit short enough to read and compare. */
export const shortCommit = (sha: string): string => sha.slice(0, 7)

const at = (back: Returned | null): string => (back?.commit ? ` at commit ${shortCommit(back.commit)}` : '')

export const CHECK_WORDS: Readonly<Record<CheckWord, string>> = {
  passed: 'passed',
  failed: 'did not pass',
  blocked: 'was blocked',
  unknown: 'gave no clear result',
  pending: 'waiting',
  authority_withdrawn: 'was withdrawn',
}

const RUN_WORDS: Readonly<Record<Exclude<RunSource, 'live'>, string>> = {
  replayed: 'In this recorded run',
  simulated: 'In this simulated run',
}

/**
 * The line for a Build that came back and passed its check. Only the project's own record of a real run is called
 * built: a recorded or simulated one says what the run shows, in those words.
 */
const passedLine = (label: string, back: Returned | null, source: RunSource): string =>
  source === 'live'
    ? `${label} is built and checked: the source review and the app check passed${at(back)}.`
    : `${RUN_WORDS[source]}, ${label} came back${at(back)} and both its checks passed.`

/** A return whose checks are not all in: which passed, which is waiting, and never more than the record holds. */
function waitingLine(label: string, back: Returned | null): string {
  const head = `${label} came back from Build${at(back)}.`
  if (back?.sourceReview !== 'passed') return `${head} Its source review is waiting.`
  if (back.deployedApp !== 'passed') return `${head} Its source review passed; the app check is waiting.`
  return `${head} Both checks passed; the record does not show it verified in the app yet.`
}

function failedLine(label: string, back: Returned | null): string {
  const check = back ? failedCheck(back) : null
  const word = CHECK_WORDS[check && back ? back[check] : 'unknown']
  const before = check === 'deployedApp' && back?.sourceReview === 'passed' ? 'its source review passed, but ' : ''
  return `${label} came back from Build${at(back)}, and ${before}${before ? 'the' : 'its'} ${CHECK_NAMES[check ?? 'sourceReview']} ${word}.`
}

interface Told {
  label: string
  back: Returned | null
  stream: Stream
  source: RunSource
}

const LINES: Readonly<Record<ReportStage, (told: Told) => string>> = {
  none: ({ label }) => `${label} has not been handed to Build.`,
  building: ({ label, stream }) =>
    stream.events.some((e) => e.kind === 'started')
      ? `${label} is with Build, and the builder has started.`
      : `${label} is with Build.`,
  unconfirmed: ({ label }) =>
    `The builder says it finished ${label}. No return is recorded here yet, so that is not confirmed.`,
  returned: ({ label, back }) => waitingLine(label, back),
  'check-failed': ({ label, back }) => failedLine(label, back),
  checked: ({ label, back, source }) => passedLine(label, back, source),
}

export function reportOf(record: BuildRecord, stream: Stream, label: string, source: RunSource): Report {
  const back = returnedOf(record)
  const stage = stageOf(record, stream, back)
  const states = STATES[stage]
  return {
    stage,
    stages: STAGE_NAMES.map((name, i) => ({ name, state: states[i] ?? 'next', at: null })),
    line: LINES[stage]({ label, back, stream, source }),
    returned: back,
    // Once the record itself is settled nothing is being read again, and the note would say what is not so.
    needsSnapshot: stream.gap && stage !== 'checked' && stage !== 'check-failed',
  }
}

/** Nothing more can arrive that would change the report: the Build came back and its check is settled. */
export const settled = (report: Report): boolean => report.stage === 'checked' || report.stage === 'check-failed'

export interface PlacedElement {
  readonly id: string
  readonly label: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

const NEAR = 0.0005
const same = (a: number, b: number): boolean => Math.abs(a - b) < NEAR

function elementChange(before: PlacedElement | undefined, after: PlacedElement): string[] {
  if (!before) return ['New in this version']
  const moved = !same(before.x, after.x) || !same(before.y, after.y)
  const resized = !same(before.w, after.w) || !same(before.h, after.h)
  return [...(moved ? ['Moved'] : []), ...(resized ? ['Resized'] : [])]
}

/**
 * What a version changes from the one before it, from component up to page: each element that is new, moved, resized
 * or gone (from the two element maps), then the version's own summary for the page as a whole.
 */
export function changesOf(
  before: readonly PlacedElement[],
  after: readonly PlacedElement[],
  summary: string,
  page: string,
): ChangeGroup[] {
  const groups: ChangeGroup[] = []
  for (const element of after) {
    const changes = elementChange(
      before.find((b) => b.id === element.id),
      element,
    )
    if (changes.length > 0) groups.push({ level: 'component', name: element.label, changes })
  }
  for (const gone of before.filter((b) => !after.some((a) => a.id === b.id))) {
    groups.push({ level: 'component', name: gone.label, changes: ['Removed in this version'] })
  }
  if (summary.trim() !== '') groups.push({ level: 'page', name: page, changes: [summary.trim()] })
  return groups
}
