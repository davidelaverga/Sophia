// A benchmark case (pilot acceptance 07 §3): structured signals and the label a careful person would want. This module
// reads cases from disk and refuses any that could carry message text: a string in a case's input longer than the decide
// port's label limit, a key the shape does not name, or a labeller's note that is not one short line. It guarantees a
// loaded case has exactly the fields below; it says nothing about whether a label is right.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { CandidateKind } from '../../../apps/studio/src/next/home/candidates.ts'
import { MAX_CONTEXT_STRING } from '../../../apps/studio/src/next/decide/port.ts'
import { KIND_ORDER } from '../../../apps/studio/src/next/decide/rules.ts'
import { count, countOrNull, flag, isRecord, list, oneOf, onlyKeys, record, text } from './shape.ts'
import type { Json } from './shape.ts'

export const USES = ['order', 'weight', 'followup'] as const
export type Use = (typeof USES)[number]
export const WEIGHTS = ['sentence', 'media'] as const
export type Weight = (typeof WEIGHTS)[number]
/** The longest note a labeller may leave: one line, for a person, never sent to an adapter. */
export const MAX_REASON = 160
/** Home never holds more than this many candidates in a case: each takes one context entry of the port's sixteen. */
export const MAX_CANDIDATES = 12

export interface Signals {
  /** `${kind}:${n}`, as the pilot names a candidate. */
  id: string
  kind: CandidateKind
  expiresInMin: number | null
  waitingMin: number | null
  blocksOthers: boolean
  mine: boolean
  /** Events in the candidate's project over the last day. */
  activity: number
}

export interface Label<T> {
  value: T
  /** A draft is the scout's guess. Only a corrected label is the owner's. */
  status: 'draft' | 'corrected'
  reason: string
}

interface Common {
  id: string
  /** The third of the cases no prompt is tuned on (07 §3). */
  heldOut: boolean
}

export interface OrderCase extends Common {
  use: 'order'
  input: {
    candidates: readonly Signals[]
    /**
     * The lead card the labeller was shown when the label was given. The label orders the cards beside THAT lead, so it
     * stays the lead when the case is played, whatever the default order has become since. Absent: the rules' own lead.
     */
    lead?: string
  }
  /** The ids wanted beside the lead, first to last: up to four. */
  label: Label<readonly string[]>
}

export interface WeightCase extends Common {
  use: 'weight'
  input: { hasPreview: boolean; changedElements: number; firstVersion: boolean; beside: number; phone: boolean }
  label: Label<Weight>
}

export interface FollowupCase extends Common {
  use: 'followup'
  input: {
    latest: boolean
    openPins: number
    buildRunning: boolean
    mine: boolean
    minutesSince: number
    quotaLeft: number | null
  }
  /** Whether to offer "Send it to Build?" after the approval. */
  label: Label<boolean>
}

export type Case = OrderCase | WeightCase | FollowupCase

export type CaseErrorCode = 'free-text-over-limit' | 'reason-too-long' | 'bad-shape' | 'duplicate-id'

/** Why a case is refused. It names the case and the place, never the text that was too long. */
export class CaseError extends Error {
  readonly code: CaseErrorCode
  constructor(code: CaseErrorCode, where: string, detail: string) {
    super(`case ${where}: ${detail}`)
    this.name = 'CaseError'
    this.code = code
  }
}

/** Any string under `value`, key or value, longer than the label limit. */
function overLimit(value: unknown): boolean {
  if (typeof value === 'string') return value.length > MAX_CONTEXT_STRING
  if (Array.isArray(value)) return value.some(overLimit)
  if (isRecord(value)) return Object.entries(value).some(([k, v]) => k.length > MAX_CONTEXT_STRING || overLimit(v))
  return false
}

function readSignals(raw: unknown, where: string): Signals {
  const s = record(raw, where)
  onlyKeys(s, ['id', 'kind', 'expiresInMin', 'waitingMin', 'blocksOthers', 'mine', 'activity'], where)
  return {
    id: text(s.id, `${where}.id`),
    kind: oneOf(s.kind, KIND_ORDER, `${where}.kind`),
    expiresInMin: s.expiresInMin === null ? null : signed(s.expiresInMin, `${where}.expiresInMin`),
    waitingMin: countOrNull(s.waitingMin, `${where}.waitingMin`),
    blocksOthers: flag(s.blocksOthers, `${where}.blocksOthers`),
    mine: flag(s.mine, `${where}.mine`),
    activity: count(s.activity, `${where}.activity`),
  }
}

/** Minutes to expiry may be negative: an expired item still waits. */
function signed(v: unknown, where: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new CaseError('bad-shape', where, 'expected a number')
  return v
}

function readLabel<T>(raw: unknown, where: string, value: (v: unknown) => T): Label<T> {
  const l = record(raw, where)
  onlyKeys(l, ['value', 'status', 'reason'], where)
  const reason = text(l.reason, `${where}.reason`)
  if (reason.length > MAX_REASON || reason.includes('\n'))
    throw new CaseError(
      'reason-too-long',
      where,
      `the note must be one line of at most ${String(MAX_REASON)} characters`,
    )
  return { value: value(l.value), status: oneOf(l.status, ['draft', 'corrected'], `${where}.status`), reason }
}

function readOrder(c: Json, common: Common): OrderCase {
  const input = record(c.input, `${common.id}.input`)
  onlyKeys(input, ['candidates', 'lead'], `${common.id}.input`)
  const candidates = list(input.candidates, `${common.id}.input.candidates`).map((s, i) =>
    readSignals(s, `${common.id}.candidates[${String(i)}]`),
  )
  const ids = new Set(candidates.map((s) => s.id))
  if (candidates.length < 2 || candidates.length > MAX_CANDIDATES || ids.size !== candidates.length)
    throw new CaseError('bad-shape', common.id, `needs 2 to ${String(MAX_CANDIDATES)} candidates, each id once`)
  const label = readLabel(c.label, `${common.id}.label`, (v) =>
    list(v, `${common.id}.label.value`).map((id) => text(id, `${common.id}.label.value`)),
  )
  if (new Set(label.value).size !== label.value.length || label.value.some((id) => !ids.has(id)))
    throw new CaseError('bad-shape', common.id, 'the label names a candidate that is not in the case, or one twice')
  if (input.lead === undefined) return { ...common, use: 'order', input: { candidates }, label }
  const lead = text(input.lead, `${common.id}.input.lead`)
  if (!ids.has(lead) || label.value.includes(lead))
    throw new CaseError('bad-shape', common.id, 'the lead shown is not a candidate of the case, or the label names it')
  return { ...common, use: 'order', input: { candidates, lead }, label }
}

function readWeight(c: Json, common: Common): WeightCase {
  const where = `${common.id}.input`
  const input = record(c.input, where)
  onlyKeys(input, ['hasPreview', 'changedElements', 'firstVersion', 'beside', 'phone'], where)
  return {
    ...common,
    use: 'weight',
    input: {
      hasPreview: flag(input.hasPreview, `${where}.hasPreview`),
      changedElements: count(input.changedElements, `${where}.changedElements`),
      firstVersion: flag(input.firstVersion, `${where}.firstVersion`),
      beside: count(input.beside, `${where}.beside`),
      phone: flag(input.phone, `${where}.phone`),
    },
    label: readLabel(c.label, `${common.id}.label`, (v) => oneOf(v, WEIGHTS, `${common.id}.label.value`)),
  }
}

function readFollowup(c: Json, common: Common): FollowupCase {
  const where = `${common.id}.input`
  const input = record(c.input, where)
  onlyKeys(input, ['latest', 'openPins', 'buildRunning', 'mine', 'minutesSince', 'quotaLeft'], where)
  return {
    ...common,
    use: 'followup',
    input: {
      latest: flag(input.latest, `${where}.latest`),
      openPins: count(input.openPins, `${where}.openPins`),
      buildRunning: flag(input.buildRunning, `${where}.buildRunning`),
      mine: flag(input.mine, `${where}.mine`),
      minutesSince: count(input.minutesSince, `${where}.minutesSince`),
      quotaLeft: countOrNull(input.quotaLeft, `${where}.quotaLeft`),
    },
    label: readLabel(c.label, `${common.id}.label`, (v) => flag(v, `${common.id}.label.value`)),
  }
}

/** One case from parsed JSON, or a `CaseError` / `ShapeError` saying where it is wrong. */
export function readCase(raw: unknown, at = '?'): Case {
  const c = record(raw, `case ${at}`)
  const id = typeof c.id === 'string' && c.id.length <= MAX_CONTEXT_STRING ? c.id : at
  if (overLimit(c.id) || overLimit(c.input))
    throw new CaseError(
      'free-text-over-limit',
      id,
      `a string is longer than the label limit of ${String(MAX_CONTEXT_STRING)} characters`,
    )
  onlyKeys(c, ['id', 'use', 'heldOut', 'input', 'label'], `case ${id}`)
  const common: Common = { id: text(c.id, `case ${at}.id`), heldOut: flag(c.heldOut, `case ${id}.heldOut`) }
  const use = oneOf(c.use, USES, `case ${id}.use`)
  if (use === 'order') return readOrder(c, common)
  if (use === 'weight') return readWeight(c, common)
  return readFollowup(c, common)
}

/** Every case in a list, each id once. */
export function readCases(raw: unknown): Case[] {
  const cases = list(raw, 'cases').map((c, i) => readCase(c, `#${String(i)}`))
  const seen = new Set<string>()
  for (const c of cases) {
    if (seen.has(c.id)) throw new CaseError('duplicate-id', c.id, 'this id is used twice')
    seen.add(c.id)
  }
  return cases
}

/** The cases of every `*.json` file in a folder, files in name order. */
export function loadCases(dir: string): Case[] {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .toSorted()
  const all: unknown[] = []
  for (const file of files) {
    const parsed: unknown = JSON.parse(readFileSync(join(dir, file), 'utf8'))
    all.push(...list(parsed, file))
  }
  return readCases(all)
}
