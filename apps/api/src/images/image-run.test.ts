import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import type { ImageJobClaim, ImageSettleOutcome, StoredRef } from '@sophia/persistence'
import type { SendOptions, SendResult } from './google-image-send.ts'
import type { GeneratedImage } from './google-image.ts'
import { runImageJobOnce, type ImageByteCarrier, type ImageJobLedger, type ImageRunDeps } from './image-run.ts'

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const IHDR = [0x49, 0x48, 0x44, 0x52]
const png = (w: number, h: number) =>
  new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...u32(13),
    ...IHDR,
    ...u32(w),
    ...u32(h),
    8,
    6,
    0,
    0,
    0,
  ])
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

const BRIEF = new TextEncoder().encode('A quiet harbour at dawn, ink and violet')
const BASE = png(100, 100)
const MASK = png(100, 100)

interface Stored {
  ref: StoredRef
  bytes: Uint8Array
}
const stored = (sourceId: string, bytes: Uint8Array): Stored => ({
  ref: { sourceId, sha256: sha(bytes), byteLength: bytes.byteLength, storageKey: `objects/project-1/${sourceId}` },
  bytes,
})

function claimOf(outputCount: number, inputs: ImageJobClaim['inputs'] = []): ImageJobClaim {
  return {
    jobId: 'job-1',
    projectId: 'project-1',
    leaseToken: 'lease-1',
    leaseUntil: '2026-12-18T12:05:00Z',
    model: 'gemini-nano-banana-3',
    imageSize: '1K',
    outputCount,
    request: { aspectRatio: '16:9', background: 'opaque' },
    brief: { ...stored('brief', BRIEF).ref, text: null },
    inputs,
  }
}

const regionInputs = (mask: Uint8Array = MASK): ImageJobClaim['inputs'] => [
  { ...stored('base', BASE).ref, ordinal: 0, role: 'base_image', mime: 'image/png' },
  { ...stored('mask', mask).ref, ordinal: 1, role: 'mask', mime: 'image/png' },
]

const answered = (image: Uint8Array): SendResult => ({
  kind: 'answered',
  elapsedMs: 900,
  answer: {
    id: 'int-7',
    status: 'completed',
    steps: [{ type: 'model_output', content: [{ type: 'image', data: b64(image), mime_type: 'image/png' }] }],
    usage: { total_output_tokens: 1120 },
  },
})

interface Trace {
  events: string[]
  settled: Array<{ outcome: ImageSettleOutcome; usage: unknown }>
  bodies: unknown[]
}

interface FakeOptions {
  claim: ImageJobClaim | null
  bytes?: Record<string, Uint8Array | null>
  send?: (options: SendOptions) => Promise<SendResult>
  keep?: boolean
  markSent?: 'sent' | 'lease_lost'
}

function fake(options: FakeOptions): { deps: ImageRunDeps; trace: Trace } {
  const trace: Trace = { events: [], settled: [], bodies: [] }
  const files: Record<string, Uint8Array | null> = { brief: BRIEF, base: BASE, mask: MASK, ...options.bytes }
  const ledger: ImageJobLedger = {
    claim: () => Promise.resolve(options.claim),
    markSent: () => {
      trace.events.push('markSent')
      return Promise.resolve(options.markSent ?? 'sent')
    },
    cancelUnsent: (_c, reason) => {
      trace.events.push(`cancel:${reason}`)
      return Promise.resolve('cancelled')
    },
    settle: (c, outcome, _id, usage) => {
      trace.settled.push({ outcome, usage })
      return Promise.resolve({ jobId: c.jobId, outcome, settledMicros: 0, candidates: 0 })
    },
  }
  const bytes: ImageByteCarrier = {
    read: (_c, ref) => Promise.resolve(files[ref.sourceId] ?? null),
    keep: (_c, ordinal, image: GeneratedImage) => {
      trace.events.push(`keep:${ordinal}:${image.width}`)
      return Promise.resolve(options.keep ?? true)
    },
  }
  const send = (o: SendOptions) => {
    trace.events.push('send')
    trace.bodies.push(o.body)
    return options.send ? options.send(o) : Promise.resolve(answered(png(1024, 576)))
  }
  return { deps: { ledger, bytes, apiKey: 'test-key', timeoutMs: 1000, send }, trace }
}

test('nothing waiting: idle, nothing sent', async () => {
  const { deps, trace } = fake({ claim: null })
  assert.deepEqual(await runImageJobOnce(deps), { kind: 'idle' })
  assert.deepEqual(trace.events, [])
})

test('a job asking for two candidates sends two requests after marking sent, keeps both, settles once', async () => {
  const { deps, trace } = fake({ claim: claimOf(2) })
  const result = await runImageJobOnce(deps)
  assert.equal(result.kind, 'settled')
  assert.deepEqual(trace.events, ['markSent', 'send', 'send', 'keep:0:1024', 'keep:1:1024'])
  assert.equal(trace.settled.length, 1)
  assert.equal(trace.settled[0]?.outcome, 'images')
  assert.deepEqual(trace.bodies[0], {
    model: 'gemini-nano-banana-3',
    input: [{ type: 'text', text: 'A quiet harbour at dawn, ink and violet' }],
    response_format: {
      type: 'image',
      mime_type: 'image/png',
      aspect_ratio: '16:9',
      image_size: '1K',
      background: 'opaque',
    },
    store: false,
  })
})

test('an inline text brief is read from the claim, not the store', async () => {
  const text = 'A quiet harbour at dawn'
  const bytes = new TextEncoder().encode(text)
  const claim = { ...claimOf(1), brief: { ...stored('inline', bytes).ref, storageKey: 'inline/project-1/x', text } }
  const { deps, trace } = fake({ claim, bytes: { brief: null } })
  assert.equal((await runImageJobOnce(deps)).kind, 'settled')
  assert.deepEqual(trace.events, ['markSent', 'send', 'keep:0:1024'])
})

test('the store away: the job waits; bytes that changed since admission: cancelled before sending', async () => {
  const away = fake({ claim: claimOf(1, regionInputs()), bytes: { base: null } })
  assert.equal((await runImageJobOnce(away.deps)).kind, 'waiting')
  assert.deepEqual(away.trace.events, [])
  const changed = fake({ claim: claimOf(1, regionInputs()), bytes: { base: png(100, 101) } })
  assert.deepEqual(await runImageJobOnce(changed.deps), { kind: 'cancelled', jobId: 'job-1', reason: 'input_changed' })
  assert.deepEqual(changed.trace.events, ['cancel:input_changed'])
})

test('a mask of another size is cancelled with the adapter reason, never sent', async () => {
  const small = png(50, 50)
  const { deps, trace } = fake({ claim: claimOf(1, regionInputs(small)), bytes: { mask: small } })
  assert.deepEqual(await runImageJobOnce(deps), { kind: 'cancelled', jobId: 'job-1', reason: 'mask_size_mismatch' })
  assert.deepEqual(trace.events, ['cancel:mask_size_mismatch'])
})

test('a lease lost before the send sends nothing', async () => {
  const { deps, trace } = fake({ claim: claimOf(1), markSent: 'lease_lost' })
  assert.deepEqual(await runImageJobOnce(deps), { kind: 'lease_lost', jobId: 'job-1' })
  assert.deepEqual(trace.events, ['markSent'])
})

const outcomeFor = async (send: FakeOptions['send'], keep = true) => {
  const { deps, trace } = fake({ claim: claimOf(1), keep, ...(send ? { send } : {}) })
  await runImageJobOnce(deps)
  return trace.settled[0]?.outcome
}

const timeout = (): Promise<SendResult> => Promise.resolve({ kind: 'uncertain', reason: 'timeout', elapsedMs: 1000 })
const busy = (): Promise<SendResult> =>
  Promise.resolve({ kind: 'http_error', status: 429, message: 'Resource exhausted', elapsedMs: 40 })
const refusal = (): Promise<SendResult> =>
  Promise.resolve({
    kind: 'answered',
    elapsedMs: 500,
    answer: {
      id: 'int-2',
      status: 'completed',
      steps: [{ type: 'model_output', content: [{ type: 'text', text: 'No.' }] }],
    },
  })

test('each answer settles truthfully: timeout unknown, 429 http_error, refusal refused, unkept unknown', async () => {
  assert.equal(await outcomeFor(timeout), 'outcome_unknown')
  assert.equal(await outcomeFor(busy), 'http_error')
  assert.equal(await outcomeFor(refusal), 'refused')
  assert.equal(await outcomeFor(undefined, false), 'outcome_unknown')
})
