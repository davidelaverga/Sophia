import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { RetainedB2Review, RetainedB2View } from '@sophia/contracts'
import { currentReview, downloadB2, readB2, sealB2, viewB2, type RetainedWork } from '../../api/retained-b2.ts'
import { saveBlob } from '../artifacts/download.ts'
import './retained-b2.css'

interface Intent {
  grantId: string
  open: boolean
  view?: RetainedB2View
  confirmed?: boolean
}
type Saved = RefObject<Intent | null>
type ReviewProps = { work: RetainedWork; review: RetainedB2Review; refresh: () => void; saved: Saved }

function recordOpen(node: HTMLDetailsElement, saved: Saved, grantId: string) {
  if (saved.current?.grantId === grantId) saved.current.open = node.open
  else saved.current = { grantId, open: node.open }
}

// During focus refresh the signed Work receipt disappears. Keep the review only in this mounted Work.
// Nothing can render again until a fresh authority read for the same immutable grant.
export function RetainedB2(props: Omit<RetainedWork, 'current'> & { access: (() => boolean) | undefined }) {
  const { access, ...address } = props
  const saved = useRef<Intent | null>(null)
  useLayoutEffect(
    () => () => {
      saved.current = null
    },
    [props.token, props.actorId, props.projectId, props.conversationId],
  )
  return access ? <CurrentReview work={{ ...address, current: access }} saved={saved} /> : null
}

function CurrentReview({ work, saved }: Pick<ReviewProps, 'work' | 'saved'>) {
  const instance = useId()
  const read = useQuery({
    queryKey: ['retained-b2', instance, work.actorId, work.projectId, work.conversationId],
    queryFn: ({ signal }) => readB2(work, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
  })
  const review = read.data
  const [expired, expire] = useState('')
  useEffect(() => {
    if (!review) return undefined
    const deadline = Date.parse(review.expiresAt)
    const timer = setTimeout(() => expire(review.grantId), Math.min(2147483647, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [review])
  if (!review || !read.isSuccess || !currentReview(review, work) || expired === review.grantId) return null
  return (
    <details
      className="retained-b2"
      key={review.grantId}
      ref={(node) => {
        if (node && saved.current?.grantId === review.grantId) node.open = saved.current.open
      }}
      onToggle={(event) => {
        if (event.target === event.currentTarget) recordOpen(event.currentTarget, saved, review.grantId)
      }}
    >
      <summary>{review.receipt ? 'Sealed B2 transfer' : 'Review retained B2'}</summary>
      <RecordDetails review={review} />
      {read.isFetching ? (
        <p role="status">Checking transfer…</p>
      ) : (
        <ReviewActions
          key={review.receipt?.transferId ?? review.grantId}
          saved={saved}
          work={work}
          review={review}
          refresh={() => void read.refetch()}
        />
      )}
    </details>
  )
}

function RecordDetails({ review: r }: { review: RetainedB2Review }) {
  return (
    <div className="retained-b2-record">
      <h4>Vessel first · archived B2</h4>
      <p>{r.feedback}</p>
      <dl>
        <dt>Acceptance criterion</dt>
        <dd>{r.criterion}</dd>
        <dt>Owner’s reason for this transfer</dt>
        <dd>{r.ownerStatement}</dd>
        <dt>Private repository</dt>
        <dd>
          {r.repository} · {r.repositoryId}
        </dd>
        <dt>Implementation branch</dt>
        <dd>
          <code>{r.ref}</code>
        </dd>
        <dt>Seed commit</dt>
        <dd>
          <code>{r.seedCommit}</code>
        </dd>
        <dt>Access expires</dt>
        <dd>
          <time dateTime={r.expiresAt}>{new Date(r.expiresAt).toUTCString()}</time>
        </dd>
      </dl>
      <details>
        <summary>Revision and SHA-256 digests</summary>
        <dl>
          <dt>Archived version</dt>
          <dd>
            <code>{r.versionId}</code>
          </dd>
          <dt>Prototype manifest</dt>
          <dd>
            <code>{r.manifestSha256}</code>
          </dd>
          <dt>Source package</dt>
          <dd>
            <code>{r.sourcePackageSha256}</code>
          </dd>
          <dt>HTML entry</dt>
          <dd>
            <code>{r.entrySha256}</code>
          </dd>
        </dl>
      </details>
      <p>
        Signing creates a fresh approval and transfer for this Work. Build stays off. Checkout edits and local tests
        require separate approval in signed-in Codex. Subscription only. No paid fallback, push, merge or deployment.
      </p>
    </div>
  )
}

// A tab marker can only prevent another submission. Only the server can establish a receipt.
function marker(r: RetainedB2Review) {
  return ['b2-seal', r.actorId, r.projectId, r.conversationId, r.grantId].join('/')
}
function pending(r: RetainedB2Review) {
  try {
    return sessionStorage.getItem(marker(r)) !== null
  } catch {
    return true
  }
}

function useOperation({ work, review }: ReviewProps) {
  const active = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  useLayoutEffect(() => () => active.current?.abort(), [])
  const run = async (operation: (signal: AbortSignal) => Promise<() => void>) => {
    if (active.current || !work.current() || !currentReview(review, work)) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError(false)
    try {
      const finish = await operation(controller.signal)
      if (!controller.signal.aborted && work.current() && currentReview(review, work)) finish()
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return { run, busy, error }
}

function ReviewActions(props: ReviewProps) {
  const { work, review, refresh } = props
  const { run, busy, error } = useOperation(props)
  const { saved } = props
  const [view, setView] = useState(() => (saved.current?.grantId === review.grantId ? saved.current.view : undefined))
  const [confirmed, confirm] = useState(() => saved.current?.grantId === review.grantId && !!saved.current.confirmed)
  const [sent, setSent] = useState(() => pending(review))
  const show = () =>
    void run(async (signal) => {
      const verified = await viewB2(work, review, signal)
      return () => {
        saved.current = { grantId: review.grantId, view: verified, open: true }
        setView(verified)
      }
    })
  const seal = () =>
    void run(async (signal) => {
      if (!view || !confirmed || sent || pending(review)) throw new Error('Review required')
      sessionStorage.setItem(marker(review), view.viewId)
      setSent(true)
      await sealB2(work, review, view, signal)
      return refresh
    })
  const download = () =>
    void run(async (signal) => {
      const bundle = await downloadB2(work, review, signal)
      return () => saveBlob(new Blob([JSON.stringify(bundle)], { type: 'application/json' }), 'b2-transfer.json')
    })
  if (review.receipt) return <Receipt receipt={review.receipt} busy={busy} error={error} download={download} />
  if (sent) return <Unconfirmed busy={busy} refresh={refresh} />
  return (
    <div>
      {!view ? (
        <button className="pill" type="button" disabled={busy} onClick={show}>
          Preview B2
        </button>
      ) : (
        <>
          <VerifiedSource view={view} />
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={(event) => {
                if (saved.current) saved.current.confirmed = event.target.checked
                confirm(event.target.checked)
              }}
            />{' '}
            I reviewed this B2 and confirm the reason and destination.
          </label>
          <button type="button" className="pill primary" disabled={!confirmed || busy} onClick={seal}>
            Approve B2 and seal transfer
          </button>
        </>
      )}
      {error && <p role="alert">Couldn’t verify access or save the review. Reload to check the latest state.</p>}
    </div>
  )
}

function Unconfirmed({ busy, refresh }: { busy: boolean; refresh: () => void }) {
  return (
    <div role="status">
      <p>
        {busy ? 'Checking the seal…' : 'The seal is unconfirmed. Check the original transfer without submitting again.'}
      </p>
      <button className="pill" type="button" disabled={busy} onClick={refresh}>
        Check transfer
      </button>
    </div>
  )
}

// Inert transcription of the pinned public fixture. Never put its markup in the Studio document.
function VerifiedSource({ view }: { view: RetainedB2View }) {
  return (
    <>
      <p>Static preview · controls are shown for review only.</p>
      <div className="b2-static">
        <strong>MV Example Finch (fictional)</strong>
        <p>Weekly fuel consumption exceeds the planning estimate by an illustrative 8%.</p>
        <p>Role simulation · disposable page state</p>
        <span>Simulated role</span>
        <select disabled aria-label="Simulated role">
          <option>Chief engineer</option>
          <option>Vessel team member</option>
          <option>Shore analyst</option>
        </select>
        <div>
          <strong>Vessel response</strong>
          <span className="b2-label">Vessel explanation</span>
          <textarea disabled aria-label="Vessel explanation" />
          <button type="button" disabled>
            Submit explanation
          </button>
        </div>
        <div>
          <strong>FINCH-HANDOFF-27</strong>
          <button type="button" disabled>
            Assign follow-up
          </button>
          <p>Awaiting chief engineer</p>
        </div>
      </div>
      <details>
        <summary>Verified B2 source</summary>
        <pre tabIndex={0}>{view.html}</pre>
        <p>Open the saved file offline in isolation.</p>
        <button
          type="button"
          className="pill"
          onClick={() => saveBlob(new Blob([view.html], { type: 'application/octet-stream' }), 'b2.html')}
        >
          Save B2 for offline review
        </button>
      </details>
    </>
  )
}

function Receipt({
  receipt,
  busy,
  error,
  download,
}: {
  receipt: NonNullable<RetainedB2Review['receipt']>
  busy: boolean
  error: boolean
  download: () => void
}) {
  return (
    <div role="status">
      <p>Sealed on {new Date(receipt.sealedAt).toUTCString()}. Build has not started.</p>
      <dl>
        <dt>New approval</dt>
        <dd>{receipt.approvalId}</dd>
        <dt>Transfer</dt>
        <dd>{receipt.transferId}</dd>
        <dt>Manifest SHA-256</dt>
        <dd>
          <code>{receipt.sha256}</code>
        </dd>
      </dl>
      <button className="pill" type="button" disabled={busy} onClick={download}>
        Download sealed transfer
      </button>
      {error && <p>Couldn’t verify the transfer. No file was saved.</p>}
    </div>
  )
}
