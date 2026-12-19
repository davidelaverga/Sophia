// What approval and the Build report read and write (VP-09), through the Studio's own clients (binding map, «Approval
// and Build»): the approval of one exact version, the Build record of that approval, and the handoff. One thing here
// is served by no API yet and is SIMULATED where a fixture answers (BACKEND_REQUESTS.md, request 9): the run's events.
// Where nothing answers them the report is the record alone, and says so.
import { ApiError, callApi } from '../../api/client.ts'
import {
  getAvailableBuildDestination,
  sendBuildAction,
  type BuildDestination,
} from '../../api/explore-build-handoff.ts'
import { sendExploreApproval } from '../../api/managed-explore.ts'
import { approvalBody, type Named } from './approval.ts'
import { readBuilder, type Who } from './builder.ts'
import type { RunRead } from './follow.ts'
import { readEvents, type RunSource } from './report-view.ts'

export interface BuildAt {
  projectId: string
  sessionId: string
  token: string
  approvalId: string
}

export const recordKey = (at: Pick<BuildAt, 'projectId' | 'sessionId' | 'approvalId'>) =>
  ['next-build-record', at.projectId, at.sessionId, at.approvalId] as const

const notServed = (error: unknown) => error instanceof ApiError && (error.status === 404 || error.status === 405)

/** The approval of the named version, under one key: the same key again is the same approval, never a second. */
export const approve = (at: Omit<BuildAt, 'approvalId'>, named: Named, sessionRevision: number, key: string) =>
  sendExploreApproval(at, at.sessionId, key, approvalBody(named, sessionRevision))

/** The Build record of one approval, or null where Build is not served. */
export async function readRecord(at: BuildAt, signal: AbortSignal): Promise<BuildDestination | null> {
  try {
    return (await getAvailableBuildDestination(at, signal)).destination
  } catch (error: unknown) {
    if (notServed(error)) return null
    throw error
  }
}

/** The handoff: the approved version prepared for Build, under one key. The same key again is the same handoff. */
export const sendToBuild = (at: BuildAt, record: BuildDestination, bindingId: string, key: string) =>
  sendBuildAction(
    at,
    { kind: 'exports', body: { expectedRevision: record.revision, bindingId } },
    key,
    AbortSignal.timeout(HANDOFF_TIMEOUT_MS),
  )

const HANDOFF_TIMEOUT_MS = 20_000

const readRunBody = (value: unknown): RunRead => ({
  events: readEvents(value),
  source:
    typeof value === 'object' && value !== null && Reflect.get(value, 'source') === 'replayed'
      ? 'replayed'
      : 'simulated',
})

const esc = encodeURIComponent

/**
 * SIMULATED. The run's events after one already taken, or the whole run (`whole`, the snapshot asked for after a gap).
 * No served route gives them, so everywhere today the answer is null; only a fixture answers.
 */
export async function readRun(at: BuildAt, after: number, whole: boolean, signal: AbortSignal) {
  const base =
    `/api/v1/projects/${esc(at.projectId)}/explore/sessions/${esc(at.sessionId)}/handoff/${esc(at.approvalId)}` as const
  const path = `${base}/events?after=${String(whole ? 0 : after)}${whole ? '&snapshot=1' : ''}` as const
  try {
    return await callApi(path, { method: 'GET', token: at.token, signal }, readRunBody)
  } catch (error: unknown) {
    if (notServed(error)) return null
    throw error
  }
}

/**
 * SIMULATED. Which resource will build what this design hands over: no served route says it (request 11), so
 * everywhere today the answer is `unserved`; only a fixture answers.
 */
export async function readWho(at: Omit<BuildAt, 'approvalId'>, signal: AbortSignal): Promise<Who> {
  const path = `/api/v1/projects/${esc(at.projectId)}/explore/sessions/${esc(at.sessionId)}/build-resource` as const
  try {
    return await callApi(path, { method: 'GET', token: at.token, signal }, readBuilder)
  } catch (error: unknown) {
    if (notServed(error)) return 'unserved'
    throw error
  }
}

/** The handoff this device made last, so Home can show its stage: where it is, and what its version is called. */
export interface Remembered {
  projectId: string
  sessionId: string
  approvalId: string
  label: string
  source: RunSource
}

const rememberedKey = (account: string) => `sophia.next.build.${account}`
const text = (from: object, key: string): string => {
  const value: unknown = Reflect.get(from, key)
  return typeof value === 'string' ? value : ''
}

export function remembered(account: string): Remembered | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(rememberedKey(account)) ?? 'null')
    if (typeof value !== 'object' || value === null) return null
    const [projectId, sessionId, approvalId] = [
      text(value, 'projectId'),
      text(value, 'sessionId'),
      text(value, 'approvalId'),
    ]
    const label = text(value, 'label')
    if (!projectId || !sessionId || !approvalId || !/^B\d{1,4}$/u.test(label)) return null
    const source = text(value, 'source')
    return {
      projectId,
      sessionId,
      approvalId,
      label,
      source: source === 'live' || source === 'replayed' ? source : 'simulated',
    }
  } catch {
    return null
  }
}

/** Kept on this device only; where the browser keeps nothing, Home simply has no Build card. */
export function remember(account: string, handoff: Remembered): void {
  try {
    localStorage.setItem(rememberedKey(account), JSON.stringify(handoff))
  } catch {
    // Nothing is kept: the Studio's own report is unaffected.
  }
}
