import type {
  MissionFrame,
  NativeInteractiveReceipt,
  NativeSourcedExploreStart,
  SourcedExploreInput,
} from '@sophia/contracts'
import { parseSourcedExploreInput } from '@sophia/contracts/validate'
import { isInteractiveQuote, type InteractiveQuote } from '../../api/native-interactive.ts'
import { prop, uuid } from './native-design-tab.ts'

// A90 qualifies two tool sets on the same route. Only this one can submit Finch B1.
export const FINCH_TOOL_DIGEST = 'sha256:2f4268fde7a76fc0ddbff767d5487982f42a56760ac569b74a079bd750b412ce'
const BEHAVIOR_SHA = '1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506'
const VECTORS_SHA = '2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86'

/** Match the installed B1 producer's declaration fence on the accepted mission text (A90). */
export function isFinchBrief(brief: MissionFrame): boolean {
  const lines = [
    `Proposed mission: ${brief.statement}`,
    ...(brief.purpose === null ? [] : [`Purpose: ${brief.purpose}`]),
    ...(brief.destination === null ? [] : [`Destination: ${brief.destination}`]),
    ...(brief.origin === null ? [] : [`Starting point: ${brief.origin}`]),
  ]
    .join('\n')
    .split('\n')
  const [direction, extraDirection] = lines.filter((line) =>
    /^[ \t]*Finch[ \t]+B1[ \t]+direction([^A-Za-z0-9_]|$)/iu.test(line),
  )
  const [behavior, extraBehavior] = lines.filter((line) =>
    /^[ \t]*Finch[ \t]+B1[ \t]+behavior([^A-Za-z0-9_]|$)/iu.test(line),
  )
  const [vectors, extraVectors] = lines.filter((line) =>
    /^[ \t]*Finch[ \t]+B1[ \t]+vectors([^A-Za-z0-9_]|$)/iu.test(line),
  )
  const prefix = 'Finch B1 direction B '
  return (
    extraDirection === undefined &&
    extraBehavior === undefined &&
    extraVectors === undefined &&
    direction?.startsWith(prefix) === true &&
    uuid(direction.slice(prefix.length)) &&
    behavior === `Finch B1 behavior SHA-256 ${BEHAVIOR_SHA}` &&
    vectors === `Finch B1 vectors SHA-256 ${VECTORS_SHA}`
  )
}

export function matchesViewedBrief(viewed: MissionFrame, { brief }: InteractiveQuote): boolean {
  return (
    viewed.revision === brief.missionRevision &&
    viewed.decisionId === brief.decisionId &&
    viewed.sourceId === brief.sourceId &&
    viewed.sha256 === brief.sha256 &&
    brief.sources.some(({ sourceId, sha256 }) => sourceId === viewed.sourceId && sha256 === viewed.sha256) &&
    new Set(brief.sources.map(({ sourceId }) => sourceId)).size === brief.sources.length
  )
}

interface InteractiveIntent {
  key: string
  quote: InteractiveQuote
  sourcedInput?: SourcedExploreInput
  admitted: { id: string; taskId: string } | null
}

export type PendingInteractive = InteractiveIntent & { admitted: null }
export type AdmittedInteractive = InteractiveIntent & { admitted: NonNullable<InteractiveIntent['admitted']> }

export interface InteractiveRequests {
  pending: PendingInteractive | null
  receipts: readonly AdmittedInteractive[]
}

export const EMPTY_INTERACTIVE_REQUESTS: InteractiveRequests = { pending: null, receipts: [] }

function storedInteractiveIntent(value: unknown): PendingInteractive | AdmittedInteractive | null {
  const key = prop(value, 'key')
  const quote = prop(value, 'quote')
  if (!uuid(key) || !isInteractiveQuote(quote) || quote.resource.toolDigest !== FINCH_TOOL_DIGEST) return null
  const source = prop(value, 'sourcedInput')
  const frozen = storedSourcedInput(source)
  if (frozen === null) return null
  const intent = { key, quote, ...(frozen ? { sourcedInput: frozen } : {}) }
  const admitted = prop(value, 'admitted')
  if (admitted === null) return { ...intent, admitted }
  const id = prop(admitted, 'id')
  const taskId = prop(admitted, 'taskId')
  return uuid(id) && uuid(taskId) ? { ...intent, admitted: { id, taskId } } : null
}

function storedSourcedInput(value: unknown): SourcedExploreInput | null | undefined {
  if (value === undefined) return undefined
  try {
    return parseSourcedExploreInput(value)
  } catch {
    return null
  }
}
export function storedInteractiveRequests(value: unknown): InteractiveRequests | null {
  const previous = storedInteractiveIntent(value)
  if (previous) return previous.admitted ? { pending: null, receipts: [previous] } : { pending: previous, receipts: [] }

  const pendingValue = prop(value, 'pending')
  const pending = storedInteractiveIntent(pendingValue)
  if (pending?.admitted || (pendingValue !== null && !pending)) return null
  const entries = prop(value, 'receipts')
  if (!Array.isArray(entries)) return null
  const receipts: AdmittedInteractive[] = []
  for (const entry of entries) {
    const receipt = storedInteractiveIntent(entry)
    if (!receipt?.admitted) return null
    receipts.push(receipt)
  }
  return { pending, receipts }
}

export function interactiveStartOf({
  quote: { brief, resource, termsId },
  sourcedInput,
}: Pick<InteractiveIntent, 'quote' | 'sourcedInput'>): NativeSourcedExploreStart {
  return {
    missionRevision: brief.missionRevision,
    decisionId: brief.decisionId,
    decisionRevision: brief.decisionRevision,
    grantId: resource.grantId,
    termsId,
    ...(sourcedInput ? { sourcedInput } : {}),
  }
}

const fields = (value: object) =>
  Object.keys(value)
    .toSorted((a, b) => a.localeCompare(b))
    .map((key) => prop(value, key))

/** Compare semantic fields across the preflight and receipt, independent of JSON property order. */
export function interactiveQuoteKey({ termsId, brief, resource }: Omit<InteractiveQuote, 'state'>): string {
  const { sources, ...briefFields } = brief
  return JSON.stringify([
    termsId,
    fields(briefFields),
    sources.map(({ sourceId, sha256 }) => [sourceId, sha256]),
    fields(resource),
  ])
}

export function matchesInteractiveReceipt(
  intent: InteractiveIntent,
  receipt: NativeInteractiveReceipt,
  scope: { projectId: string; actorId: string },
): boolean {
  return (
    receipt.projectId === scope.projectId &&
    receipt.actorId === scope.actorId &&
    (intent.admitted === null || (intent.admitted.id === receipt.id && intent.admitted.taskId === receipt.taskId)) &&
    interactiveQuoteKey(intent.quote) === interactiveQuoteKey(receipt)
  )
}
