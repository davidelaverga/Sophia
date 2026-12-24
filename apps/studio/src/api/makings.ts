// What Sophia makes for a project, step by step, and what a person does with it (docs/plans/made-on-the-board.md). Proposed, served by no
// API yet (docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md, request 14): the shape is the proposal's, checked at runtime, so a
// different answer is an error, never a cast. Called only under the makings flag (app/makings.ts).
import type {
  Again,
  Hand,
  Kind,
  Leaf,
  Line,
  Making,
  Note,
  Past,
  Place,
  Read,
  Standing,
  Step,
  Way,
} from '../features/map/make/making.ts'
import { ApiError, callApi } from './client.ts'

type Fields = Record<string, unknown>
type Holds = (v: unknown) => boolean
const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null
const isText: Holds = (v) => typeof v === 'string'
const isNumber: Holds = (v) => typeof v === 'number' && Number.isFinite(v)
const isPart: Holds = (v) => typeof v === 'number' && v >= 0 && v <= 1
const orNull =
  (holds: Holds): Holds =>
  (v) =>
    v === null || holds(v)
const oneOf =
  (...known: readonly string[]): Holds =>
  (v) =>
    known.some((k) => k === v)
const has =
  (fields: Readonly<Record<string, Holds>>): Holds =>
  (v) =>
    isObject(v) && Object.entries(fields).every(([name, holds]) => holds(v[name]))
const listOf =
  (holds: Holds): Holds =>
  (v) =>
    Array.isArray(v) && v.every(holds)
const isTime: Holds = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v))

const isLeaves = listOf(
  has({ id: isText, label: isText, picture: orNull(isText), text: orNull(isText), opens: orNull(isText) }),
)
const PART = { x: isPart, y: isPart, w: isPart, h: isPart }
const isMaking = has({
  id: isText,
  kind: oneOf('page', 'report', 'prototype'),
  title: isText,
  by: isText,
  lines: listOf(has({ id: isText, text: isText })),
  standing: oneOf('asked', 'waiting', 'making', 'ready', 'failed', 'unknown', 'stopped', 'replaced'),
  step: oneOf('brief', 'design', 'check', 'ready'),
  beganAt: orNull(isTime),
  endedAt: orNull(isTime),
  heardAt: orNull(isTime),
  reason: orNull(isText),
  again: has({ is: oneOf('free', 'needs', 'no') }),
  version: orNull(isNumber),
  size: has({ w: isNumber, h: isNumber }),
  leaves: orNull(isLeaves),
  places: orNull(listOf(has({ id: isText, leaf: isText, label: isText, ...PART, line: orNull(isText) }))),
  ways: listOf(has({ id: isText, from: isText, to: isText, label: isText, ...PART })),
  reads: listOf(has({ id: isText, name: isText, leaf: orNull(isText) })),
  past: listOf(has({ version: isNumber, leaves: isLeaves })),
  notes: listOf(
    has({
      id: isText,
      kind: oneOf('change', 'comment'),
      place: isText,
      text: isText,
      who: isText,
      on: isNumber,
      done: orNull(isNumber),
    }),
  ),
  hands: listOf(has({ actor: isText, name: isText, place: isText })),
  lastMs: orNull(isNumber),
  approved: orNull(has({ version: isNumber, by: isText })),
  may: (v) => isObject(v) && (v.approve === true || (v.approve === false && orNull(isText)(v.who))),
  kept: orNull(isText),
})

/** As it is sent: times are written out there. */
interface Sent {
  id: string
  kind: Kind
  title: string
  by: string
  lines: Line[]
  standing: Standing
  step: Step
  beganAt: string | null
  endedAt: string | null
  heardAt: string | null
  reason: string | null
  again: Again
  version: number | null
  size: { w: number; h: number }
  leaves: Leaf[] | null
  places: Place[] | null
  ways: Way[]
  reads: Read[]
  past: Past[]
  notes: Note[]
  hands: Hand[]
  lastMs: number | null
  approved: Making['approved']
  may: Making['may']
  kept: string | null
  simulated?: boolean
}
const isSent = (v: unknown): v is Sent => isMaking(v)

const timeOf = (at: string | null) => (at === null ? null : Date.parse(at))
const read = ({ beganAt, endedAt, heardAt, lastMs, simulated = false, ...rest }: Sent): Making => ({
  ...rest,
  simulated,
  began: timeOf(beganAt),
  ended: timeOf(endedAt),
  heard: timeOf(heardAt),
  last: lastMs,
})

export function parseMakings(value: unknown): readonly Making[] {
  if (isObject(value) && Array.isArray(value.makings)) {
    const all: unknown[] = value.makings
    if (all.every(isSent)) return all.map(read)
  }
  throw new ApiError(200, 'contract_violation', 'Sophia’s reply couldn’t be read.', 'safe_read')
}

export interface MakingScope {
  token: string
  projectId: string
}
const pathOf = ({ projectId }: MakingScope) => `/api/v1/projects/${projectId}/makings` as const

export const getMakings = (scope: MakingScope, signal?: AbortSignal): Promise<readonly Making[]> =>
  callApi(
    pathOf(scope),
    { token: scope.token, method: 'GET', doorRead: true, ...(signal ? { signal } : {}) },
    parseMakings,
  )

const taken = () => undefined
/** Has it made, or made again. `key`: one for each press, so a press sent twice makes one thing. */
export const startMaking = (scope: MakingScope, id: string, key: string): Promise<void> =>
  callApi(`${pathOf(scope)}/${id}/start`, { token: scope.token, key, body: {} }, taken)
export const stopMaking = (scope: MakingScope, id: string, key: string): Promise<void> =>
  callApi(`${pathOf(scope)}/${id}/stop`, { token: scope.token, key, body: {} }, taken)
/** Approves that version, for what of what was asked is in it: it is one of the project's reports from now on. */
export const approveMaking = (
  scope: MakingScope,
  id: string,
  key: string,
  what: { version: number; criteria: readonly string[] },
): Promise<void> => callApi(`${pathOf(scope)}/${id}/approve`, { token: scope.token, key, body: what }, taken)
/** Before it is made: a line of what is asked says something else, a new one (`line` null) is there, or one is gone (`text` null). */
export const writeLine = (
  scope: MakingScope,
  id: string,
  key: string,
  change: { line: string | null; text: string | null },
): Promise<void> => callApi(`${pathOf(scope)}/${id}/lines`, { token: scope.token, key, body: change }, taken)
/** Says something of one part of it. A `change` is asked for: a new version is made with that. */
export const askChange = (
  scope: MakingScope,
  id: string,
  key: string,
  change: { place: string; text: string; kind: 'change' | 'comment' },
): Promise<void> => callApi(`${pathOf(scope)}/${id}/notes`, { token: scope.token, key, body: change }, taken)
