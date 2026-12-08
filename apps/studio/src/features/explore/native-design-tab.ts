// The exact native start lives in the same account-cleared tab store as other held writes. No source text is kept here.
import type { MissionFrame, NativeStaticDesignReceipt, NativeStaticDesignStart } from '@sophia/contracts'
import { heldKey, type HeldAt } from '../../app/held-in-tab.ts'

export interface PendingDesign {
  kind: 'pending'
  key: string
  body: NativeStaticDesignStart
  sourceId: string
  sha256: string
}

export interface DesignReference {
  kind: 'receipt'
  id: string
}

type Record = PendingDesign | DesignReference
export type NativeTab<T> = T | { kind: 'empty' } | { kind: 'blocked' }
export type DesignTab = NativeTab<Record>

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u
const DIGEST = /^[a-f0-9]{64}$/u
export const uuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)
export const digest = (value: unknown): value is string => typeof value === 'string' && DIGEST.test(value)
export const prop = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined

function designBody(value: unknown): NativeStaticDesignStart | null {
  const briefRevision = prop(value, 'briefRevision')
  const decisionId = prop(value, 'decisionId')
  const grantId = prop(value, 'grantId')
  const termsId = prop(value, 'termsId')
  if (typeof briefRevision !== 'number' || !Number.isSafeInteger(briefRevision) || briefRevision < 1) return null
  return uuid(decisionId) && uuid(grantId) && digest(termsId) ? { briefRevision, decisionId, grantId, termsId } : null
}

function pending(value: unknown): PendingDesign | null {
  const key = prop(value, 'key')
  const body = designBody(prop(value, 'body'))
  const sourceId = prop(value, 'sourceId')
  const sha256 = prop(value, 'sha256')
  return uuid(key) && body && uuid(sourceId) && digest(sha256) ? { kind: 'pending', key, body, sourceId, sha256 } : null
}

function storedDesign(value: unknown): Record | null {
  if (prop(value, 'kind') === 'pending') return pending(value)
  const id = prop(value, 'id')
  return prop(value, 'kind') === 'receipt' && uuid(id) ? { kind: 'receipt', id } : null
}

const changed = new EventTarget()
const submitting = new Set<string>()

/** Studio can remount while an earlier instance still owns the same tab's request. */
export function observeDesignTab(at: HeldAt, sync: () => void): () => void {
  const key = heldKey(at)
  changed.addEventListener(key, sync)
  return () => changed.removeEventListener(key, sync)
}

export const designTabIsSubmitting = (at: HeldAt) => submitting.has(heldKey(at))

export function beginDesignTabWrite(at: HeldAt): (() => void) | null {
  const key = heldKey(at)
  if (submitting.has(key)) return null
  submitting.add(key)
  changed.dispatchEvent(new Event(key))
  return () => {
    submitting.delete(key)
    changed.dispatchEvent(new Event(key))
  }
}

export const sameDesignTab = (a: DesignTab, b: DesignTab) => JSON.stringify(a) === JSON.stringify(b)

/** An unreadable record may be an unconfirmed admission. Treat it as held. */
export function readNativeTab<T>(at: HeldAt, decode: (value: unknown) => T | null): NativeTab<T> {
  try {
    const raw = sessionStorage.getItem(heldKey(at))
    if (raw === null) return { kind: 'empty' }
    const value: unknown = JSON.parse(raw)
    return decode(value) ?? { kind: 'blocked' }
  } catch {
    return { kind: 'blocked' }
  }
}

export const readDesignTab = (at: HeldAt): DesignTab => readNativeTab(at, storedDesign)

/** Work starts only after the key can be recovered. A late reply cannot recreate a cleared tab record. */
export function changeNativeTab<T>(
  at: HeldAt,
  before: NativeTab<T>,
  after: T | null,
  decode: (value: unknown) => T | null,
): boolean {
  try {
    if (
      prop(before, 'kind') === 'blocked' ||
      JSON.stringify(readNativeTab(at, decode)) !== JSON.stringify(decode(before) ?? before)
    )
      return false
    const key = heldKey(at)
    if (after) sessionStorage.setItem(key, JSON.stringify(after))
    else sessionStorage.removeItem(key)
    changed.dispatchEvent(new Event(key))
    return true
  } catch {
    return false
  }
}

export const changeDesignTab = (at: HeldAt, before: DesignTab, after: Record | null) =>
  changeNativeTab(at, before, after, storedDesign)

export function newDesign(brief: MissionFrame, grantId: string, termsId: string): PendingDesign {
  return {
    kind: 'pending',
    key: crypto.randomUUID(),
    body: { briefRevision: brief.revision, decisionId: brief.decisionId, grantId, termsId },
    sourceId: brief.sourceId,
    sha256: brief.sha256,
  }
}

export function sameBrief(brief: MissionFrame, bound: NativeStaticDesignReceipt['brief']): boolean {
  return (
    brief.revision === bound.revision &&
    brief.decisionId === bound.decisionId &&
    brief.sourceId === bound.sourceId &&
    brief.sha256 === bound.sha256
  )
}

export function receiptOf(intent: PendingDesign, receipt: NativeStaticDesignReceipt): boolean {
  return (
    receipt.termsId === intent.body.termsId &&
    receipt.brief.revision === intent.body.briefRevision &&
    receipt.brief.decisionId === intent.body.decisionId &&
    receipt.brief.sourceId === intent.sourceId &&
    receipt.brief.sha256 === intent.sha256 &&
    receipt.resource.grantId === intent.body.grantId
  )
}
