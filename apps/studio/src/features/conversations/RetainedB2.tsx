import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { RetainedB2DigestReview } from '@sophia/contracts'
import {
  approveB2,
  currentReview,
  readB2,
  readB2ForDownload,
  sameB2Approval,
  type RetainedWork,
} from '../../api/retained-b2.ts'
import { saveBlob } from '../artifacts/download.ts'
import { assembleB2Transfer, samePacket, verifyReviewPacket, type ReviewPacket } from './retained-b2-packet.ts'
import './retained-b2.css'

export function RetainedB2(props: Omit<RetainedWork, 'current'> & { access: (() => boolean) | undefined }) {
  const { access, ...address } = props
  const [credential, setCredential] = useState({ token: props.token, generation: 0 })
  const [attemptedFor, setAttemptedFor] = useState('')
  const scope = JSON.stringify([credential.generation, props.actorId, props.projectId, props.conversationId])
  if (credential.token !== props.token) {
    setCredential({ token: props.token, generation: credential.generation + 1 })
    return null
  }
  if (!access) return null
  return (
    <CurrentReview
      key={scope}
      work={{ ...address, current: access }}
      attempted={attemptedFor === scope}
      startAttempt={() => setAttemptedFor(scope)}
    />
  )
}

interface AttemptState {
  attempted: boolean
  startAttempt: () => void
}

function CurrentReview({ work, ...attempt }: { work: RetainedWork } & AttemptState) {
  const instance = useId()
  const read = useQuery({
    queryKey: ['retained-b2-digest', instance, work.actorId, work.projectId, work.conversationId],
    queryFn: ({ signal }) => readB2(work, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
  })
  const review = read.data
  const [expired, expire] = useState('')
  useEffect(() => {
    if (!review) return undefined
    const delay = Math.min(2147483647, Math.max(0, Date.parse(review.expiresAt) - Date.now()))
    const timer = setTimeout(() => expire(review.expiresAt), delay)
    return () => clearTimeout(timer)
  }, [review])
  if (!review || !read.isSuccess || !currentReview(review, work) || expired === review.expiresAt) return null
  return (
    <ReviewPanel
      key={JSON.stringify([review.versionId, review.packageSha256, review.expiresAt])}
      work={work}
      review={review}
      checking={read.isFetching}
      {...attempt}
      refresh={() => void read.refetch({ cancelRefetch: false })}
    />
  )
}

type ReviewProps = { work: RetainedWork; review: RetainedB2DigestReview; checking: boolean; refresh: () => void }

function ReviewPanel(props: ReviewProps & AttemptState) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const close = () => setOpen(false)
    window.addEventListener('pagehide', close)
    return () => window.removeEventListener('pagehide', close)
  }, [])
  return (
    <details
      className="retained-b2"
      open={open}
      onToggle={(event) => {
        if (event.target === event.currentTarget) setOpen(event.currentTarget.open)
      }}
    >
      <summary>{props.review.receipt ? 'Sealed B2 transfer' : 'Review retained B2'}</summary>
      {open && <ReviewActions {...props} />}
    </details>
  )
}

type Issue = 'file' | 'download' | null

function useOperation(work: RetainedWork, review: RetainedB2DigestReview) {
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState<Issue>(null)
  const active = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => active.current?.abort(), [])
  const run = async (failure: Issue, operation: (signal: AbortSignal) => Promise<() => void>) => {
    if (active.current || !currentReview(review, work)) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setIssue(null)
    try {
      const finish = await operation(controller.signal)
      if (!controller.signal.aborted && currentReview(review, work)) finish()
    } catch {
      if (!controller.signal.aborted) setIssue(failure)
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return { run, busy, issue }
}

function usePacketActions({ work, review, checking, refresh, attempted, startAttempt }: ReviewProps & AttemptState) {
  const [packet, setPacket] = useState<ReviewPacket>()
  const latestReview = useRef(review)
  useLayoutEffect(() => {
    latestReview.current = review
  }, [review])
  const { run, busy, issue } = useOperation(work, review)
  const matched = packet && samePacket(packet, work, review) ? packet : undefined
  const select = (file: File) =>
    void run('file', async (signal) => {
      const verified = await verifyReviewPacket(file, work, review, signal)
      return () => setPacket(verified)
    })
  const seal = () => {
    if (checking || !matched || attempted || review.viewed || review.receipt) return
    void run(null, async (signal) => {
      startAttempt()
      await approveB2(work, review, signal)
      return refresh
    })
  }
  const download = () => {
    if (checking || !matched) return
    void run('download', async (signal) => {
      const fresh = await readB2ForDownload(work, review, signal)
      const transfer = await assembleB2Transfer(matched, work, fresh)
      return () => {
        if (!sameB2Approval(fresh, latestReview.current)) throw new Error('B2 approval changed.')
        saveBlob(new Blob([JSON.stringify(transfer)], { type: 'application/json' }), 'b2-transfer.json')
      }
    })
  }
  return { matched, select, seal, download, busy, issue }
}

function ReviewActions(props: ReviewProps & AttemptState) {
  const { review, checking, refresh, attempted } = props
  const { matched, select, seal, download, busy, issue } = usePacketActions(props)
  const pending = !review.receipt && (attempted || review.viewed)
  return (
    <div>
      {checking && <p role="status">Checking transfer…</p>}
      {!checking && pending && <Unconfirmed busy={busy} refresh={refresh} />}
      {!pending && (
        <div hidden={checking}>
          {review.receipt && <Receipt receipt={review.receipt} />}
          {matched ? (
            <ConfirmedPacket packet={matched} review={review} busy={busy} seal={seal} download={download} />
          ) : (
            <ChoosePacket busy={busy} select={select} />
          )}
          {issue === 'file' && <p role="alert">This file could not be verified. Choose the original B2 review file.</p>}
          {issue === 'download' && <p role="alert">The transfer could not be verified. No file was saved.</p>}
        </div>
      )}
    </div>
  )
}

function ChoosePacket({ busy, select }: { busy: boolean; select: (file: File) => void }) {
  const inputId = useId()
  return (
    <>
      <label htmlFor={inputId}>Choose your private B2 review file</label>
      <input
        id={inputId}
        className="b2-packet"
        type="file"
        accept=".json,application/json"
        disabled={busy}
        onChange={(event) => {
          const { files } = event.currentTarget
          const file = files?.length === 1 ? files.item(0) : null
          event.currentTarget.value = ''
          if (file) select(file)
        }}
      />
      <p>Studio checks the file on this device. Keep it to reopen the transfer.</p>
      {busy && <p role="status">Verifying the review file…</p>}
    </>
  )
}

function Unconfirmed({ busy, refresh }: { busy: boolean; refresh: () => void }) {
  return (
    <div>
      <p role="status">
        {busy ? 'Recording the approval…' : 'Transfer awaiting confirmation. Check the original receipt.'}
      </p>
      <button className="pill" type="button" disabled={busy} onClick={refresh}>
        Check transfer
      </button>
    </div>
  )
}

function ConfirmedPacket({
  packet,
  review,
  busy,
  seal,
  download,
}: {
  packet: ReviewPacket
  review: RetainedB2DigestReview
  busy: boolean
  seal: () => void
  download: () => void
}) {
  const [confirmed, confirm] = useState(false)
  return (
    <>
      <RecordDetails packet={packet} expiresAt={review.expiresAt} />
      <VerifiedSource file={packet.files['index.html']} />
      {review.receipt ? (
        <button type="button" className="pill" disabled={busy} onClick={download}>
          Download sealed transfer
        </button>
      ) : (
        <>
          <label className="b2-consent">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={(event) => confirm(event.target.checked)}
            />
            <span>I reviewed this B2 and confirm the reason and destination.</span>
          </label>
          <button
            type="button"
            className="pill primary"
            disabled={!confirmed || busy}
            onClick={() => confirmed && seal()}
          >
            Approve B2 and seal transfer
          </button>
        </>
      )}
    </>
  )
}

function RecordDetails({ packet, expiresAt }: { packet: ReviewPacket; expiresAt: string }) {
  const { destination, criteria, archiveContext, statement } = packet
  return (
    <div className="retained-b2-record">
      <h4>Archived B2</h4>
      <dl>
        <dt>Feedback on viewed B2</dt>
        <dd>{archiveContext.text}</dd>
        <dt>Acceptance criteria</dt>
        {criteria.map((criterion, index) => (
          <dd key={index}>{criterion}</dd>
        ))}
        <dt>Owner’s reason for this transfer</dt>
        <dd>{statement}</dd>
        <dt>Private repository</dt>
        <dd>
          {destination.repository} · {destination.repositoryId}
        </dd>
        <dt>Implementation branch</dt>
        <dd>
          <code>{destination.ref}</code>
        </dd>
        <dt>Seed commit</dt>
        <dd>
          <code>{destination.seedCommit}</code>
        </dd>
        <dt>Access expires</dt>
        <dd>
          <time dateTime={expiresAt}>{new Date(expiresAt).toUTCString()}</time>
        </dd>
      </dl>
      <RecordDigests packet={packet} />
      <p>
        Signing creates a fresh approval and transfer for this Work. Build requires separate approval in signed-in Codex
        using your subscription.
      </p>
    </div>
  )
}

function RecordDigests({ packet }: { packet: ReviewPacket }) {
  const { versionId, manifestSha256, sourcePackageSha256, packageSha256 } = packet
  return (
    <details>
      <summary>Revision and SHA-256 digests</summary>
      <dl>
        <dt>Archived version</dt>
        <dd>
          <code>{versionId}</code>
        </dd>
        <dt>Prototype manifest</dt>
        <dd>
          <code>{manifestSha256}</code>
        </dd>
        <dt>Source package</dt>
        <dd>
          <code>{sourcePackageSha256}</code>
        </dd>
        <dt>Review file</dt>
        <dd>
          <code>{packageSha256}</code>
        </dd>
      </dl>
    </details>
  )
}

// Inert transcription of the published B2 fixture. Other verified files are reviewable as escaped source text.
const B2_ENTRY_DIGEST = 'e77eb460dc1e132cb48541227f95d477a2849f7ecd76eaa3b9e66a30d4b55016'
function VerifiedSource({ file }: { file: ReviewPacket['files']['index.html'] }) {
  return (
    <>
      {file.sha256 === B2_ENTRY_DIGEST && <StaticPreview />}
      <details>
        <summary>Verified B2 source</summary>
        <pre tabIndex={0}>{file.text}</pre>
      </details>
    </>
  )
}

function StaticPreview() {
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
    </>
  )
}

function Receipt({ receipt }: { receipt: NonNullable<RetainedB2DigestReview['receipt']> }) {
  return (
    <div role="status">
      <p>Sealed on {new Date(receipt.sealedAt).toUTCString()}. Build has not started.</p>
      <dl>
        <dt>New approval</dt>
        <dd>{receipt.approvalId}</dd>
        <dt>Transfer</dt>
        <dd>{receipt.transferId}</dd>
        <dt>Review file SHA-256</dt>
        <dd>
          <code>{receipt.packageSha256}</code>
        </dd>
      </dl>
    </div>
  )
}
