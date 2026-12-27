// What a research task has searched for and opened so far, step by step. Proposed, served by no API yet
// (docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md, request 12): the shape is the proposal's, checked at runtime as
// the contract's parsers check theirs, so a different answer is an error, never a cast. Called only under the live
// sources flag (app/live-sources.ts); the pilot's fixture page answers it.
import type { ReportSource } from '@sophia/contracts'
import { ApiError, callApi } from './client.ts'

/** One search, or one page she opened. */
export interface ResearchStep {
  id: string
  kind: 'search' | 'read'
  /** At it now; done, with what it brought recorded; or ended with nothing recorded. */
  state: 'under_way' | 'done' | 'failed'
  /** What a search asked for. */
  query: string | null
  /** The page's address. */
  url: string | null
  /** The source it was kept as, once done: the one a report cites. */
  sourceId: string | null
  title: string | null
  coverage: ReportSource['coverage']
  /** How many results a search brought. */
  results: number | null
  /** What the site itself answered, when it is known. */
  originHttpStatus: number | null
  startedAt: string
}

export interface ResearchSteps {
  /** In the order they began. */
  steps: readonly ResearchStep[]
  /** She is at work on what she has, with no search or page open. */
  thinking: boolean
}

type Fields = Record<string, unknown>

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null

const isText = (v: unknown): v is string => typeof v === 'string'
const isTextOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'
const isCountOrNull = (v: unknown): v is number | null =>
  v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0)
const oneOf =
  <T extends string>(...known: readonly T[]) =>
  (v: unknown): v is T =>
    known.some((k) => k === v)

const isKind = oneOf('search', 'read')
const isState = oneOf('under_way', 'done', 'failed')
const isCoverage = (v: unknown): v is ReportSource['coverage'] =>
  v === null || oneOf('complete', 'partial', 'unsupported')(v)

const FIELDS: Readonly<Record<keyof ResearchStep, (v: unknown) => boolean>> = {
  id: isText,
  kind: isKind,
  state: isState,
  query: isTextOrNull,
  url: isTextOrNull,
  sourceId: isTextOrNull,
  title: isTextOrNull,
  coverage: isCoverage,
  results: isCountOrNull,
  originHttpStatus: isCountOrNull,
  startedAt: isText,
}

const isStep = (value: unknown): value is ResearchStep =>
  isObject(value) && Object.entries(FIELDS).every(([field, holds]) => holds(value[field]))

export function parseResearchSteps(value: unknown): ResearchSteps {
  if (isObject(value) && typeof value.thinking === 'boolean' && Array.isArray(value.steps)) {
    const steps: unknown[] = value.steps
    if (steps.every(isStep)) return { steps, thinking: value.thinking }
  }
  throw new ApiError(200, 'contract_violation', 'Sophia’s reply couldn’t be read.', 'safe_read')
}

export const getResearchSteps = (
  token: string,
  projectId: string,
  taskId: string,
  signal?: AbortSignal,
): Promise<ResearchSteps> =>
  callApi(
    `/api/v1/projects/${projectId}/native-tasks/${taskId}/steps`,
    { token, method: 'GET', doorRead: true, ...(signal ? { signal } : {}) },
    parseResearchSteps,
  )
