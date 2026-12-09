// Short-lived revision recovery in this tab, under the authenticated account and exact version's scope. A request is
// recoverable before the first POST. An aged request keeps its original reference and blocks fresh work after its words expire.
import type { DesignEditReceipt, DesignEditRequest } from '@sophia/contracts'
import { keepExactTabDraft, readExactTabDraft, type HeldAt } from '../../app/held-in-tab.ts'
import type { RevisionVersion, Selection } from './revision-target.ts'
import { DESIGN_SECTION, MOST_CHARACTERS, MOST_SECTIONS, selectedIds } from './revision-target.ts'

export type Draft = { state: 'draft'; selection: Selection; instruction: string; refusal?: string }
export type Attempt = { key: string; body: DesignEditRequest }
export type Answered = {
  state: 'answered'
  outcome: DesignEditReceipt['state']
  taskId?: string
  key?: string
  body?: DesignEditRequest
}
export type RevisionReference = { state: 'reference'; key: string; versionId: string }
type LegacyHold = { state: 'expired' }

export type Waiting = ({ state: 'sending' } | { state: 'unknown' }) & Attempt
export type Revision = Draft | Waiting | Answered | RevisionReference | LegacyHold
export type StoredRevision =
  Draft | ({ state: 'unknown' } & Attempt) | Omit<Answered, 'body'> | RevisionReference | LegacyHold

const MAX_AGE = 24 * 60 * 60 * 1000
const ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const OUTCOMES = ['designing', 'reviewing', 'published', 'failed', 'cancelled', 'superseded'] as const
const record = (input: unknown): input is Record<string, unknown> => typeof input === 'object' && input !== null

function unique(values: readonly unknown[]): boolean {
  return values.length <= MOST_SECTIONS && new Set(values).size === values.length
}

function designSections(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    unique(value) &&
    value.every((id: unknown) => typeof id === 'string' && DESIGN_SECTION.test(id))
  )
}

type Heading = Extract<Selection, { kind: 'markdown' }>['headings'][number]

function headingOf(value: unknown): value is Heading {
  if (!record(value) || typeof value.anchor !== 'string' || value.anchor.length === 0) return false
  return (
    value.blockIndex === undefined ||
    (typeof value.blockIndex === 'number' && Number.isSafeInteger(value.blockIndex) && value.blockIndex >= 0)
  )
}

function selectionOf(value: unknown): value is Selection {
  if (!record(value)) return false
  if (value.kind === 'designed_html') return designSections(value.sectionIds)
  if (value.kind !== 'markdown' || !Array.isArray(value.headings) || !value.headings.every(headingOf)) return false
  return unique(selectedIds({ kind: value.kind, headings: value.headings }))
}

function instruction(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MOST_CHARACTERS
}

function exactRequest(value: unknown, version: RevisionVersion): DesignEditRequest | null {
  if (!record(value) || value.versionId !== version.versionId || !designSections(value.sections)) return null
  if (value.sections.length === 0 || !instruction(value.instruction) || value.instruction.trim() !== value.instruction)
    return null
  if (value.instruction === '' || value.shell !== undefined || value.styles !== undefined) return null
  return { versionId: value.versionId, sections: value.sections, instruction: value.instruction }
}

function decode(value: unknown, version: RevisionVersion): StoredRevision | null {
  if (!record(value)) return null
  switch (value.state) {
    case 'expired':
      return { state: 'expired' }
    case 'reference':
      return value.versionId === version.versionId && idOf(value.key)
        ? { state: 'reference', key: value.key, versionId: version.versionId }
        : null
    case 'draft':
      return selectionOf(value.selection) && instruction(value.instruction)
        ? { state: 'draft', instruction: value.instruction, selection: value.selection }
        : null
    case 'unknown':
      return unknownAttempt(value, version)
    case 'answered':
      return answered(value)
    default:
      return null
  }
}

const idOf = (value: unknown): value is string => typeof value === 'string' && ID.test(value)

function unknownAttempt(value: Record<string, unknown>, version: RevisionVersion): StoredRevision | null {
  const body = exactRequest(value.body, version)
  return body && idOf(value.key) ? { state: 'unknown', key: value.key, body } : null
}

function answered(value: Record<string, unknown>): StoredRevision | null {
  const outcome = OUTCOMES.find((state) => state === value.outcome)
  if (!outcome) return null
  return {
    state: 'answered',
    outcome,
    ...(idOf(value.taskId) ? { taskId: value.taskId } : {}),
    ...(idOf(value.key) ? { key: value.key } : {}),
  }
}

export type TabState = { storage: 'ready'; revision: StoredRevision | null } | { storage: 'blocked'; revision: null }
const BLOCKED: TabState = { storage: 'blocked', revision: null }

/** Invalid or unreadable recovery data could be a prior request. It cannot authorize a fresh send. */
export function readRevision(at: HeldAt, version: RevisionVersion, now = Date.now()): TabState {
  const read = readExactTabDraft(at)
  if (read.state === 'unavailable') return BLOCKED
  const { value } = read
  if (value === null) return { storage: 'ready', revision: null }
  if (!record(value) || typeof value.savedAt !== 'number' || !Number.isSafeInteger(value.savedAt)) return BLOCKED
  const revision = decode(value.revision, version)
  if (!revision) return BLOCKED
  if (!hasWords(revision) || value.savedAt > now - MAX_AGE) return { storage: 'ready', revision }
  const aged = ageOutWords(revision)
  return saveRevision(at, aged, now) ? { storage: 'ready', revision: aged } : BLOCKED
}

function hasWords(revision: StoredRevision): revision is Draft | (Attempt & { state: 'unknown' }) {
  return revision.state === 'draft' || revision.state === 'unknown'
}

function ageOutWords(revision: Draft | (Attempt & { state: 'unknown' })): RevisionReference | null {
  return revision.state === 'draft'
    ? null
    : { state: 'reference', key: revision.key, versionId: revision.body.versionId }
}

/** Held words are gone from storage when admitted. The confirmed marker still prevents another request after reload. */
export function saveRevision(at: HeldAt, revision: Revision | null, now = Date.now()): boolean {
  if (!revision) return keepExactTabDraft(at, null)
  const { state } = revision
  if (state === 'sending' || state === 'unknown') {
    return keepExactTabDraft(at, {
      savedAt: now,
      revision: { state: 'unknown', key: revision.key, body: revision.body },
    })
  }
  const saved =
    state === 'draft'
      ? { state, selection: revision.selection, instruction: revision.instruction }
      : state === 'answered'
        ? { state, outcome: revision.outcome, taskId: revision.taskId, key: revision.key }
        : revision
  return keepExactTabDraft(at, { savedAt: now, revision: saved })
}
