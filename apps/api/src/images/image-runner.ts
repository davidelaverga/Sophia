// The API's image runner (S1-06 slice 1b). Davide decided on 18 Dec 2026 to generate images on the deployment's own
// Google key first. The API runs the jobs because it alone holds the byte store credential (D5): it reads each input
// from the store, checked against its recorded hash, and writes each image once at objects/<project>/<source> before
// recording it. One pass runs one job; a few passes run side by side, since a job waits on Google for up to a minute.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import {
  cancelUnsentImageJob,
  claimImageJob,
  markImageJobSent,
  recordImageCandidate,
  settleImageJob,
  withService,
  type ImageJobClaim,
  type StoredRef,
} from '@sophia/persistence'
import { objectPath, storedKey, type ByteStore } from '../byte-store.ts'
import { sha256Hex } from '../s3-sign.ts'
import type { GeneratedImage } from './google-image.ts'
import {
  runImageJobOnce,
  type ImageByteCarrier,
  type ImageJobLedger,
  type ImageRunDeps,
  type ImageRunResult,
} from './image-run.ts'

/** The largest input image read from the store (the candidate bound, 0206). */
const MAX_INPUT_BYTES = 32 * 1024 * 1024
/** Google's answer for one image usually comes in 10 to 60 seconds; the lease is 5 minutes. */
const SEND_TIMEOUT_MS = 150_000

export function imageLedger(pool: pg.Pool): ImageJobLedger {
  return {
    claim: () => withService(pool, (c) => claimImageJob(c)),
    markSent: (claim) => withService(pool, (c) => markImageJobSent(c, claim)),
    cancelUnsent: (claim, reason) => withService(pool, (c) => cancelUnsentImageJob(c, claim, reason)),
    settle: (claim, outcome, id, usage) => withService(pool, (c) => settleImageJob(c, claim, outcome, id, usage)),
  }
}

/** Bytes through the API's write-once store. A read that fails answers null: the job waits and is claimed again. */
export function storeCarrier(pool: pg.Pool, store: ByteStore): ImageByteCarrier {
  const read = async (claim: ImageJobClaim, ref: StoredRef): Promise<Uint8Array | null> => {
    if (ref.storageKey !== storedKey(claim.projectId, ref.sourceId) || ref.byteLength > MAX_INPUT_BYTES) return null
    const path = objectPath(claim.projectId, ref.sourceId)
    try {
      return store.getExact
        ? await store.getExact(path, { expectedBytes: ref.byteLength, maxBytes: MAX_INPUT_BYTES })
        : await store.get(path)
    } catch {
      return null
    }
  }
  const keep = async (claim: ImageJobClaim, ordinal: number, image: GeneratedImage): Promise<boolean> => {
    const sourceId = randomUUID()
    await store.put(objectPath(claim.projectId, sourceId), image.bytes, image.mime)
    const recorded = await withService(pool, (c) =>
      recordImageCandidate(c, claim, {
        ordinal,
        sourceId,
        sha256: sha256Hex(image.bytes),
        byteLength: image.bytes.byteLength,
        mime: image.mime,
        width: image.width,
        height: image.height,
      }),
    )
    return recorded === 'recorded'
  }
  return { read, keep }
}

export interface ImageRunnerOptions {
  readonly apiKey: string
  readonly log: (line: string) => void
  /** How many jobs run at once. */
  readonly lanes?: number
  readonly everyMs?: number
  /** Tests: a stand-in for Google. */
  readonly send?: ImageRunDeps['send']
}

function describe(r: Exclude<ImageRunResult, { kind: 'idle' }>): string {
  if (r.kind === 'settled') return `image job ${r.jobId} settled: ${r.settled.outcome} (${r.settled.candidates} kept)`
  if (r.kind === 'cancelled') return `image job ${r.jobId} cancelled before sending: ${r.reason}`
  if (r.kind === 'waiting') return `image job ${r.jobId} waits: ${r.reason}`
  return `image job ${r.jobId} lease lost`
}

/** Polls for admitted jobs; `nudge` starts a pass at once after an admission. */
export class ImageRunner {
  private timer: ReturnType<typeof setInterval> | null = null
  private busy = 0
  private readonly stopper = new AbortController()
  private readonly lanes: number
  private readonly ledger: ImageJobLedger
  private readonly bytes: ImageByteCarrier
  private readonly options: ImageRunnerOptions

  constructor(pool: pg.Pool, store: ByteStore, options: ImageRunnerOptions) {
    this.options = options
    this.lanes = options.lanes ?? 3
    this.ledger = imageLedger(pool)
    this.bytes = storeCarrier(pool, store)
  }

  start(): void {
    this.timer = setInterval(() => this.nudge(), this.options.everyMs ?? 3000)
  }

  nudge(): void {
    if (this.busy >= this.lanes || this.stopper.signal.aborted) return
    this.busy += 1
    void this.lane().finally(() => {
      this.busy -= 1
    })
  }

  /** Runs jobs until none is waiting. */
  private async lane(): Promise<void> {
    for (;;) {
      let result: ImageRunResult
      try {
        result = await runImageJobOnce({
          ledger: this.ledger,
          bytes: this.bytes,
          apiKey: this.options.apiKey,
          timeoutMs: SEND_TIMEOUT_MS,
          stop: this.stopper.signal,
          ...(this.options.send ? { send: this.options.send } : {}),
        })
      } catch (err: unknown) {
        this.options.log(`image pass failed: ${err instanceof Error ? err.message.slice(0, 300) : 'unknown'}`)
        return
      }
      if (result.kind === 'idle' || this.stopper.signal.aborted) return
      this.options.log(describe(result))
    }
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.stopper.abort()
  }
}
