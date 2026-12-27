import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useState } from 'react'
import type { RetainedB2RecoveryReceipt, RetainedB2RecoveryStatus } from '@sophia/contracts'
import {
  currentRecovery,
  readB2Recovery,
  recoverB2,
  recoveryAttempt,
  type RetainedWork,
} from '../../api/retained-b2.ts'
import { Waiting } from '../../app/Waiting.tsx'
import { saveBlob, sha256Hex, utf8 } from '../artifacts/download.ts'
import { B2File, B2Panel, useOperation } from './B2Controls.tsx'
import {
  assembleRecoveredB2,
  samePacket,
  savedB2Matches,
  verifyReviewPacket,
  type ReviewPacket,
} from './retained-b2-packet.ts'

type Scope = {
  work: RetainedWork
  permit: RetainedB2RecoveryStatus
  slot: string
  resumed: boolean
  checking: boolean
}

type Output = {
  receipt: RetainedB2RecoveryReceipt['receipt']
  bytes: number
  sha256: string
}

async function recoveryStatus(work: RetainedWork, signal: AbortSignal) {
  const permit = await readB2Recovery(work, signal)
  const { actorId, projectId, conversationId } = work
  const { versionId, packageSha256, recoveryExpiresAt } = permit
  const address = JSON.stringify([actorId, projectId, conversationId, versionId, packageSha256, recoveryExpiresAt])
  const slot = 'b2-recovery:' + (await sha256Hex(utf8(address)))
  signal.throwIfAborted()
  const resumed = sessionStorage.getItem(slot) !== null
  if (permit.consumed && !resumed) return null
  return { permit, slot, resumed }
}

export function B2Recovery({ work }: { work: RetainedWork }) {
  const instance = useId()
  const read = useQuery({
    queryKey: ['retained-b2-recovery', instance, work.actorId, work.projectId, work.conversationId],
    queryFn: ({ signal }) => recoveryStatus(work, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
  })
  const expiry = read.data?.permit.recoveryExpiresAt
  const [expired, expire] = useState('')
  useEffect(() => {
    if (!expiry) return undefined
    const delay = Math.min(2147483647, Math.max(0, Date.parse(expiry) - Date.now()))
    const timer = setTimeout(() => expire(expiry), delay)
    return () => clearTimeout(timer)
  }, [expiry])
  if (!read.isSuccess || !read.data || !currentRecovery(read.data.permit, work) || expired === expiry) return null
  return (
    <B2Panel key={read.data.slot} title="Recover signed B2">
      <RecoveryActions {...read.data} work={work} checking={read.isFetching} />
    </B2Panel>
  )
}

function useRecovery({ work, permit, slot, checking, resumed }: Scope) {
  const { run, busy, issue } = useOperation(() => currentRecovery(permit, work))
  const [packet, setPacket] = useState<ReviewPacket>()
  const [started, setAttempted] = useState(false)
  const attempted = started || resumed
  const [output, setOutput] = useState<Output>()
  const [verified, setVerified] = useState(false)
  const select = (file: File) =>
    void run('file', async (signal) => {
      const match = await verifyReviewPacket(file, work, permit, signal)
      return () => setPacket(match)
    })

  const download = () => {
    if (checking || !packet || !samePacket(packet, work, permit)) return
    void run('download', async (signal) => {
      const key = recoveryAttempt(sessionStorage, slot, attempted || permit.consumed)
      setAttempted(true)
      setVerified(false)
      setOutput(undefined)
      const signed = await recoverB2(work, permit, key, signal)
      const transfer = await assembleRecoveredB2(packet, work, signed)
      const bytes = utf8(JSON.stringify(transfer))
      const sha256 = await sha256Hex(bytes)
      return () => {
        saveBlob(new Blob([bytes], { type: 'application/json' }), 'b2-transfer.json')
        setOutput({ receipt: signed.receipt, bytes: bytes.byteLength, sha256 })
      }
    })
  }
  const verify = (file: File) =>
    void run('verify', async () => {
      setVerified(false)
      if (!output || !(await savedB2Matches(file, output))) throw new Error('Unverified transfer.')
      return () => setVerified(true)
    })
  return { packet, busy, issue, attempted, select, download, verify, output, verified }
}

function RecoveryActions(props: Scope) {
  const { permit, checking } = props
  const { packet, busy, issue, attempted, select, download, verify, output, verified } = useRecovery(props)
  const disabled = busy || checking
  return (
    <div>
      <p>Signing is closed. This retrieves the original transfer only. Build stays off.</p>
      <p>
        Download access ends{' '}
        <time dateTime={permit.recoveryExpiresAt}>{new Date(permit.recoveryExpiresAt).toUTCString()}</time>.
      </p>
      <p>Both files stay on this device. Choose a private save location in your browser.</p>
      {!packet ? (
        <B2File label="Choose your private B2 review file" busy={disabled} select={select} />
      ) : (
        <>
          <p>Original B2 review file verified.</p>
          {output && (
            <>
              <p>
                Transfer {output.receipt.transferId} · sealed {new Date(output.receipt.sealedAt).toUTCString()}
              </p>
              <p>Download requested. Check Downloads and choose the saved b2-transfer.json below.</p>
              <B2File label="Verify saved transfer" busy={disabled} select={verify} />
            </>
          )}
          {verified ? (
            <p role="status">Saved transfer verified. All six files and the signed record match.</p>
          ) : (
            <>
              <button type="button" className="pill" disabled={disabled} onClick={download}>
                {attempted ? 'Resume B2 download' : 'Download signed B2'}
              </button>
            </>
          )}
        </>
      )}
      <Waiting waiting={disabled} words="Checking signed B2…" />
      {issue === 'file' && <p role="alert">This file could not be verified. Choose the original B2 review file.</p>}
      {issue === 'download' && <p role="alert">Download unconfirmed. Check Downloads before resuming in this tab.</p>}
      {issue === 'verify' && <p role="alert">This file does not match the signed B2 transfer.</p>}
    </div>
  )
}
