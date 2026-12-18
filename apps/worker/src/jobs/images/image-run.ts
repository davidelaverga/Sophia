// One image job, end to end (S1-06 slice 1b, docs/plans/s1-06-image-jobs.md). Claim the oldest admitted job, read its
// brief and images and check every byte against the hash admission recorded, build the request, mark the job sent,
// send it, hand each returned image to the store, and settle once. Nothing here retries a sent request: what is not
// known after a send is recorded as `outcome_unknown` (architecture 07 §5).
//
// The worker holds no storage credential and no key in the database: bytes move through `ImageByteCarrier` (the API,
// under the job's lease) and the key is read from the environment variable the project registered.
import { createHash } from 'node:crypto'
import type { ImageJobClaim, ImageSettled, ImageSettleOutcome, StoredRef } from '@sophia/persistence'
import { sendGoogleImage, type SendOptions, type SendResult } from './google-image-send.ts'
import {
  ASPECT_RATIOS,
  BACKGROUNDS,
  googleImageBody,
  ImageSpecError,
  readGoogleImageAnswer,
  type GeneratedImage,
  type GoogleImageSpec,
  type InputImage,
} from './google-image.ts'
import { imageFacts } from './image-bytes.ts'

/** The job's records, under its lease (persistence's image-jobs calls on the worker login). */
export interface ImageJobLedger {
  claim(): Promise<ImageJobClaim | null>
  markSent(claim: ImageJobClaim): Promise<'sent' | 'lease_lost'>
  cancelUnsent(claim: ImageJobClaim, reason: string): Promise<'cancelled' | 'lease_lost'>
  settle(
    claim: ImageJobClaim,
    outcome: ImageSettleOutcome,
    interactionId: string | null,
    usage: Readonly<Record<string, unknown>> | null,
  ): Promise<ImageSettled | 'lease_lost'>
}

/** Stored bytes in and out, under the job's lease. `read` answers null when the store is unreachable now. */
export interface ImageByteCarrier {
  read(claim: ImageJobClaim, ref: StoredRef): Promise<Uint8Array | null>
  /** Store one returned image as candidate `ordinal`; false when it was not kept. */
  keep(claim: ImageJobClaim, ordinal: number, image: GeneratedImage): Promise<boolean>
}

export interface ImageRunDeps {
  readonly ledger: ImageJobLedger
  readonly bytes: ImageByteCarrier
  /** The key held by the named environment variable, if this worker has it. */
  readonly keyFor: (credentialRef: string) => string | undefined
  readonly timeoutMs: number
  readonly stop?: AbortSignal
  readonly send?: (options: SendOptions) => Promise<SendResult>
}

export type ImageRunResult =
  | { readonly kind: 'idle' }
  | { readonly kind: 'waiting'; readonly jobId: string; readonly reason: 'no_key' | 'input_unavailable' }
  | { readonly kind: 'cancelled'; readonly jobId: string; readonly reason: string }
  | { readonly kind: 'lease_lost'; readonly jobId: string }
  | { readonly kind: 'settled'; readonly jobId: string; readonly settled: ImageSettled }

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const matches = (bytes: Uint8Array, ref: StoredRef) =>
  bytes.byteLength === ref.byteLength && sha256(bytes) === ref.sha256

type Prepared = { kind: 'spec'; spec: GoogleImageSpec } | { kind: 'cancel'; reason: string } | { kind: 'unavailable' }

const pick = <T extends string>(allowed: readonly T[], value: unknown): T | undefined =>
  allowed.find((a) => a === value)

async function readBrief(deps: ImageRunDeps, claim: ImageJobClaim): Promise<string | Prepared> {
  const bytes = await deps.bytes.read(claim, claim.brief)
  if (bytes === null) return { kind: 'unavailable' }
  if (!matches(bytes, claim.brief)) return { kind: 'cancel', reason: 'input_changed' }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { kind: 'cancel', reason: 'brief_not_text' }
  }
}

async function readInputs(deps: ImageRunDeps, claim: ImageJobClaim): Promise<InputImage[] | Prepared> {
  const inputs: InputImage[] = []
  for (const input of claim.inputs) {
    const bytes = await deps.bytes.read(claim, input)
    if (bytes === null) return { kind: 'unavailable' }
    const facts = matches(bytes, input) ? imageFacts(bytes) : null
    if (!facts || facts.mime !== input.mime) return { kind: 'cancel', reason: 'input_changed' }
    inputs.push({ role: input.role, mime: facts.mime, bytes })
  }
  return inputs
}

async function prepare(deps: ImageRunDeps, claim: ImageJobClaim): Promise<Prepared> {
  const brief = await readBrief(deps, claim)
  if (typeof brief !== 'string') return brief
  const inputs = await readInputs(deps, claim)
  if (!Array.isArray(inputs)) return inputs
  const aspectRatio = pick(ASPECT_RATIOS, claim.request.aspectRatio)
  const background = pick(BACKGROUNDS, claim.request.background)
  return {
    kind: 'spec',
    spec: {
      model: claim.model,
      brief,
      inputs,
      imageSize: claim.imageSize,
      ...(aspectRatio ? { aspectRatio } : {}),
      ...(background ? { background } : {}),
    },
  }
}

/** What the sends of one job came to. */
interface Gathered {
  images: GeneratedImage[]
  uncertain: boolean
  httpError: boolean
  interactionId: string | null
  calls: Array<Record<string, unknown>>
}

function gatherOne(g: Gathered, result: SendResult): void {
  if (result.kind !== 'answered') {
    if (result.kind === 'http_error') g.httpError = true
    else g.uncertain = true
    g.calls.push(result.kind === 'http_error' ? { kind: result.kind, status: result.status } : { kind: result.kind })
    return
  }
  const read = readGoogleImageAnswer(result.answer)
  if (read.kind === 'invalid') {
    g.uncertain = true
    g.calls.push({ kind: 'invalid', reason: read.reason })
    return
  }
  g.interactionId ??= read.interactionId
  if (read.kind === 'images') g.images.push(...read.images)
  g.calls.push(
    read.kind === 'images' ? { kind: 'images', usage: read.usage } : { kind: 'refused', status: read.status },
  )
}

/** The outcome of a sent job: images if any was kept; otherwise what is known about the rest. */
function outcomeOf(g: Gathered, kept: number): ImageSettleOutcome {
  if (kept > 0) return 'images'
  if (g.uncertain || g.images.length > 0) return 'outcome_unknown'
  return g.httpError ? 'http_error' : 'refused'
}

async function sendAll(deps: ImageRunDeps, claim: ImageJobClaim, body: Record<string, unknown>, apiKey: string) {
  const send = deps.send ?? sendGoogleImage
  const options: SendOptions = { apiKey, body, timeoutMs: deps.timeoutMs, ...(deps.stop ? { stop: deps.stop } : {}) }
  // One request returns one image: a job asking for N candidates sends N requests at once.
  const results = await Promise.all(Array.from({ length: claim.outputCount }, () => send(options)))
  const g: Gathered = { images: [], uncertain: false, httpError: false, interactionId: null, calls: [] }
  for (const result of results) gatherOne(g, result)
  return g
}

async function keepAll(deps: ImageRunDeps, claim: ImageJobClaim, images: readonly GeneratedImage[]): Promise<number> {
  let kept = 0
  for (const image of images.slice(0, claim.outputCount)) {
    if (await deps.bytes.keep(claim, kept, image).catch(() => false)) kept += 1
  }
  return kept
}

function bodyOrCancel(spec: GoogleImageSpec): Record<string, unknown> | string {
  try {
    return googleImageBody(spec)
  } catch (err) {
    if (err instanceof ImageSpecError) return err.code
    throw err
  }
}

/** One pass: at most one job claimed, prepared, sent and settled. */
export async function runImageJobOnce(deps: ImageRunDeps): Promise<ImageRunResult> {
  const claim = await deps.ledger.claim()
  if (!claim) return { kind: 'idle' }
  const jobId = claim.jobId
  const apiKey = deps.keyFor(claim.credentialRef)
  // Without the key, or with the store away, the job waits: its lease runs out and it is claimed again (at most three
  // claims, then the database cancels it). Nothing was sent.
  if (!apiKey) return { kind: 'waiting', jobId, reason: 'no_key' }
  const prepared = await prepare(deps, claim)
  if (prepared.kind === 'unavailable') return { kind: 'waiting', jobId, reason: 'input_unavailable' }
  const body = prepared.kind === 'spec' ? bodyOrCancel(prepared.spec) : prepared.reason
  if (typeof body === 'string') {
    const cancelled = await deps.ledger.cancelUnsent(claim, body)
    return cancelled === 'lease_lost' ? { kind: 'lease_lost', jobId } : { kind: 'cancelled', jobId, reason: body }
  }
  if ((await deps.ledger.markSent(claim)) === 'lease_lost') return { kind: 'lease_lost', jobId }
  const gathered = await sendAll(deps, claim, body, apiKey)
  const kept = await keepAll(deps, claim, gathered.images)
  const settled = await deps.ledger.settle(claim, outcomeOf(gathered, kept), gathered.interactionId, {
    calls: gathered.calls,
    returned: gathered.images.length,
    kept,
  })
  return settled === 'lease_lost' ? { kind: 'lease_lost', jobId } : { kind: 'settled', jobId, settled }
}
