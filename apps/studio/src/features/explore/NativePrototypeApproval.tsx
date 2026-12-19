import { useEffect, useId, useRef, useState } from 'react'
import { ApiError } from '../../api/client.ts'
import {
  sendExploreApproval,
  type ExploreApproval,
  type NativeExploreApprovalRequest,
  type ExploreScope,
  type ExploreSessionView,
  type ExploreVersion,
} from '../../api/managed-explore.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import { clearExactHeld, retainExactHeld } from '../../app/held-in-tab.ts'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { ApprovalForm } from './ApprovalForm.tsx'
import type { DisplayedExploreView } from './PrototypePreview.tsx'
import { nativeApprovalAt, restoreNativeApproval } from './native-approval-intent.ts'

export interface NativeApprovalAccess {
  ready: boolean
  authorized: (version: ExploreVersion, revision?: number) => boolean
  refresh: () => Promise<unknown>
}

export const isCurrentChild = (session: Pick<ExploreSessionView, 'versions'>, version: ExploreVersion) =>
  version.parentVersionId !== null && !session.versions.some((item) => item.number > version.number)

interface Props {
  account: string
  actorId: string
  scope: ExploreScope
  session: Pick<ExploreSessionView, 'id' | 'revision' | 'versions'>
  version: ExploreVersion
  access: NativeApprovalAccess
  approval: ExploreApproval | undefined
  proof: DisplayedExploreView | null
  mayUseWorkspace: () => boolean
  mayUsePermit: () => boolean
  reopen: () => void
}

const storageMessages = {
  occupied: 'An approval request is already saved in this tab. Reload the tab to recover it.',
  unavailable: 'This tab couldn’t save the approval for recovery. Make browser storage available, then approve again.',
}

function useNativeApproval({ account, actorId, scope, session, version, access }: Props) {
  const at = nativeApprovalAt({ account, actorId, projectId: scope.projectId, sessionId: session.id }, version)
  const [resumed] = useState(() => restoreNativeApproval(at, version))
  const [storageIssue, setStorageIssue] = useState<'occupied' | 'unavailable' | null>(null)
  const admission = useAdmission(
    async (key, body: NativeExploreApprovalRequest) => {
      const settle = () => {
        if (clearExactHeld(at, { key, args: body })) void access.refresh()
      }
      try {
        const receipt = await sendExploreApproval(scope, session.id, key, body)
        settle()
        return receipt
      } catch (error: unknown) {
        if (error instanceof ApiError && error.retry !== 'same_admission_key') settle()
        throw error
      }
    },
    resumed,
    (intent) => {
      const retained = retainExactHeld(at, intent)
      setStorageIssue(retained === 'retained' ? null : retained)
      return retained === 'retained'
    },
  )
  const error = storageIssue
    ? storageMessages[storageIssue]
    : admission.state.status === 'rejected'
      ? admission.state.error.message
      : null
  return { ...admission, error }
}

function useFreshApproval(
  { access, proof, session, version, mayUseWorkspace, mayUsePermit }: Props,
  submit: ReturnType<typeof useNativeApproval>['submit'],
) {
  const [checking, setChecking] = useState(false)
  const [failedView, setFailedView] = useState<string>()
  const viewFailed = failedView !== undefined && proof?.viewId === failedView
  const inspecting = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const authorized = (revision?: number) =>
    mounted.current && mayUseWorkspace() && mayUsePermit() && access.authorized(version, revision)

  const approve = async (acceptanceCriteria: string[]) => {
    const viewId = proof?.viewId
    const revision = session.revision
    if (!proof || !viewId || inspecting.current || !authorized(revision)) return
    inspecting.current = true
    setChecking(true)
    try {
      const confirmed = await proof.checkApproval().catch(() => false)
      if (!mounted.current) return
      if (!confirmed) {
        setFailedView(viewId)
        return
      }
      if (!authorized(revision)) return
      await submit({
        prototypeVersionId: version.id,
        expectedManifestDigest: version.manifestSha256,
        expectedSessionRevision: revision,
        acceptanceCriteria,
        viewId,
      })
    } finally {
      inspecting.current = false
      if (mounted.current) setChecking(false)
    }
  }
  return { checking, viewFailed, authorized, approve }
}

function useRetryApproval(retry: ReturnType<typeof useNativeApproval>['retry'], authorized: () => boolean) {
  const running = useRef(false)
  return async () => {
    if (running.current || !authorized()) return
    running.current = true
    try {
      await retry()
    } finally {
      running.current = false
    }
  }
}

function PendingApproval({
  number,
  criteria,
  ready,
  onRetry,
}: {
  number: number
  criteria: readonly string[]
  ready: boolean
  onRetry: () => void
}) {
  const title = useId()
  return (
    <section className="prototype-facts prototype-approval-pending" aria-labelledby={title}>
      <h4 id={title} aria-live="polite" aria-atomic="true">
        Approval awaiting confirmation · v{number}
      </h4>
      <ul>
        {criteria.map((criterion, index) => (
          <li key={`${String(index)}-${criterion}`}>{criterion}</li>
        ))}
      </ul>
      <button type="button" className="pill" disabled={!ready} aria-describedby={title} onClick={onRetry}>
        Retry same approval
      </button>
    </section>
  )
}

function ApprovalProgress({ status }: { status: 'sending' | 'done' }) {
  const saved = useRef<HTMLParagraphElement>(null)
  const slow = useSlow(status === 'sending')
  useEffect(() => {
    if (status === 'done') saved.current?.focus({ preventScroll: true })
  }, [status])
  if (status === 'sending') return <p role="status">{slow ? SLOW_NOTE : 'Saving approval…'}</p>
  return (
    <p ref={saved} tabIndex={-1} role="status">
      Approval saved.
    </p>
  )
}

export function NativePrototypeApproval(props: Props) {
  const { access, approval, proof, session, version, reopen } = props
  const { state, submit, retry, error } = useNativeApproval(props)
  const { checking, viewFailed, authorized, approve } = useFreshApproval(props, submit)
  const retryApproval = useRetryApproval(retry, authorized)
  if (state.status === 'unknown')
    return (
      <PendingApproval
        number={version.number}
        criteria={state.args.acceptanceCriteria}
        ready={access.ready}
        onRetry={() => void retryApproval()}
      />
    )
  if (state.status === 'sending' || state.status === 'done') return <ApprovalProgress status={state.status} />
  if (approval || !isCurrentChild(session, version)) return null
  return (
    <>
      {error && <p role="status">{error}</p>}
      <ApprovalForm
        key={session.revision}
        version={version}
        disabled={!access.ready || !proof?.viewId || viewFailed}
        busy={checking}
        onApprove={(criteria) => void approve(criteria)}
      />
      {viewFailed && (
        <p role="status">
          Open the preview again to approve.{' '}
          <button type="button" className="text-button" onClick={reopen}>
            Reopen prototype
          </button>
        </p>
      )}
    </>
  )
}
