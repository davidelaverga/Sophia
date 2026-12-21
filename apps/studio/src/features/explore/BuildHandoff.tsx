import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError } from '../../api/client.ts'
import {
  buildTransferFilename,
  findBuildTransfer,
  fullVerificationUnavailable,
  getAvailableBuildDestination,
  getBuildTransfer,
  getBuildTransferBrief,
  getBuildTransferBundle,
  getFullBuildVerification,
  getVerifiedBuildBlob,
  getVerifiedBuildManifest,
  gitShaPattern,
  matchesCurrentFullBuildVerification,
  parseBuildAction,
  parseTransferLocator,
  repositoryPattern,
  sendBuildAction,
  transferIdPattern,
  type BuildAction,
  type BuildDestination,
  type BuildEvidence,
  type BuildScope,
  type BuildTransfer,
  type BuildTransferStatus,
  type FullVerificationStatus,
  type RepositoryBinding,
  type SourceDestinationEvidence,
  type SourceEvidenceReceipt,
  type SourceMatch,
  type TransferLocator,
  type VerifiedBuildExport,
  type VerificationChecks,
  type VerificationReceipt,
} from '../../api/explore-build-handoff.ts'
import { keepTabDrafts, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'
import { usePilot } from '../../app/creative-flow-pilot.ts'
import { buildReviewPath, type BuildReviewAddress } from '../../app/route.ts'
import type { getExploreHandoff } from '../../api/managed-explore.ts'
import { saveBlob } from '../artifacts/download.ts'
import {
  CurrentVerificationChecks,
  FullVerificationHistory,
  FullVerificationState,
  SourceEvidenceFacts,
  verificationKindLabel,
} from './BuildVerificationEvidence.tsx'
import { useExploreAdmission } from './useExploreAdmission.ts'
import { BuildInspection } from './BuildInspection.tsx'

interface Props {
  account: string
  scope: BuildScope
  approved: Awaited<ReturnType<typeof getExploreHandoff>>
  versionNumber: number
  native?: boolean
}

function buildDraft({ account, scope }: Pick<Props, 'account' | 'scope'>, ...path: string[]): HeldAt {
  const project = JSON.stringify(['build', scope.projectId, scope.sessionId, scope.approvalId])
  return { account, part: 'managed-explore', project, path }
}

function storedTransfer(at: HeldAt) {
  try {
    return parseTransferLocator(readTabDrafts(at))
  } catch {
    return null
  }
}

const transferKey = (account: string, scope: BuildScope, readInstance: string) =>
  ['explore-build-transfer', account, scope.projectId, scope.sessionId, scope.approvalId, readInstance] as const

function useReturnFocus() {
  const [lastReturn, setLastReturn] = useState<string>()
  const returnFocus = useRef<string>(undefined)
  return {
    lastReturn,
    remember: (id: string) => {
      returnFocus.current = id
      setLastReturn(id)
    },
    takeReturnFocus: (id: string) => {
      if (returnFocus.current !== id) return false
      returnFocus.current = undefined
      return true
    },
  }
}

function useBuild({ account, scope }: Props) {
  const parts = [scope.projectId, scope.sessionId, scope.approvalId]
  const client = useQueryClient()
  const readInstance = useId()
  const transferAt = buildDraft({ account, scope }, 'transfer')
  const [locator, setLocator] = useState(() => storedTransfer(transferAt))
  const { remember, ...focus } = useReturnFocus()
  const rememberTransfer = (next: TransferLocator) => {
    const saved = parseTransferLocator(next)
    keepTabDrafts(transferAt, saved)
    setLocator(saved)
  }
  const read = useQuery({
    queryKey: ['explore-build-destination', account, ...parts, readInstance],
    queryFn: ({ signal }) => getAvailableBuildDestination(scope, signal),
    retry: false,
    gcTime: 0,
  })
  const pending = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => pending.current?.abort(), [scope.token])
  const write = useExploreAdmission(
    { account, part: 'managed-explore', project: JSON.stringify(['build', ...parts]) },
    parseBuildAction,
    async (key, action) => {
      const controller = new AbortController()
      pending.current = controller
      try {
        const receipt = await sendBuildAction(scope, action, key, controller.signal)
        if ('manifestSha256' in receipt) rememberTransfer(receipt)
        const draft = actionDraft({ account, scope }, action)
        if (draft) keepTabDrafts(draft, null)
        if ('status' in receipt) remember(receipt.id)
        return receipt
      } finally {
        if (pending.current === controller) pending.current = null
        if (!controller.signal.aborted) {
          void read.refetch()
          void client.invalidateQueries({ queryKey: transferKey(account, scope, readInstance) })
        }
      }
    },
  )
  const status = write.state.status
  const canSend = read.isSuccess && !read.isFetching && status !== 'sending' && status !== 'unknown'
  const fullPending =
    (status === 'sending' || status === 'unknown') &&
    (write.state.args.kind === 'transfers' || write.state.args.kind === 'transfer-return')
  return {
    read,
    readInstance,
    recheckDestination: () => void read.refetch(),
    write,
    canSend,
    locator,
    rememberTransfer,
    fullPending,
    ...focus,
    cancel: () => pending.current?.abort(),
  }
}

function actionDraft(props: Pick<Props, 'account' | 'scope'>, action: BuildAction) {
  if (action.kind === 'repository-binding') return buildDraft(props, 'binding')
  if (action.kind === 'returns') return buildDraft(props, 'return', action.body.exportId)
  if (action.kind === 'transfer-return') return buildDraft(props, 'return', action.transferId)
  return undefined
}

function BuildNotice({
  write,
  cancel,
  native,
}: Pick<ReturnType<typeof useBuild>, 'write' | 'cancel'> & { native?: boolean | undefined }) {
  if (write.state.status === 'sending')
    return (
      <p role="status">
        Saving the Build handoff…{' '}
        <button className="text-button" type="button" onClick={cancel}>
          Stop waiting
        </button>
      </p>
    )
  if (write.state.status === 'unknown')
    return (
      <p role="status">
        The request may have reached Sophia.{' '}
        <button type="button" className="text-button" onClick={() => void write.retry()}>
          Retry same request
        </button>
      </p>
    )
  if (write.state.status === 'rejected') {
    const { error, args } = write.state
    if (native && error.code === 'not_found' && args.kind === 'repository-binding')
      return <p role="status">No Build grant matches this repository and base.</p>
    if (native && error.code === 'not_found' && args.kind === 'transfers')
      return <p role="status">Full transfer access could not be confirmed for this approval.</p>
    return <p role="status">{error.message}</p>
  }
  return null
}

export function BuildHandoff(props: Props) {
  const { account, approved, scope } = props
  const [credential, setCredential] = useState({ token: scope.token, generation: 0 })
  if (credential.token !== scope.token) {
    setCredential({ token: scope.token, generation: credential.generation + 1 })
    return null
  }
  const key = JSON.stringify([
    account,
    scope.projectId,
    scope.sessionId,
    scope.approvalId,
    approved.versionId,
    credential.generation,
  ])
  return <ScopedBuildHandoff key={key} {...props} />
}

function ScopedBuildHandoff(props: Props) {
  const build = useBuild(props)
  const { read, write, canSend } = build
  if (read.isPending) return <p role="status">Checking Build availability…</p>
  if (read.isError)
    return (
      <p role="status">
        Manual Build exchange is unavailable.{' '}
        <button className="text-button" type="button" onClick={() => void read.refetch()}>
          Check again
        </button>
      </p>
    )
  const onAction = (action: BuildAction) => {
    if (canSend) void write.submit(action)
  }
  const { destination, source } = read.data
  return (
    <section className="build-exchange" aria-label="Manual Build exchange">
      <BuildNotice {...build} native={props.native} />
      {destination.binding ? (
        <BoundHandoff
          {...props}
          destination={destination}
          source={source}
          readInstance={build.readInstance}
          recheckDestination={build.recheckDestination}
          binding={destination.binding}
          locator={build.locator}
          rememberTransfer={build.rememberTransfer}
          fullPending={build.fullPending}
          lastReturn={build.lastReturn}
          takeReturnFocus={build.takeReturnFocus}
          disabled={!canSend}
          onAction={onAction}
        />
      ) : (
        <>
          {props.native && <p>A separate Build grant is required to bind a private repository.</p>}
          <BindingForm
            at={buildDraft(props, 'binding')}
            revision={destination.revision}
            disabled={!canSend}
            onAction={onAction}
          />
        </>
      )}
    </section>
  )
}

type OnAction = (action: BuildAction) => void
function Field({
  name,
  label,
  pattern,
  maxLength = 255,
  required = false,
  initial,
  disabled,
}: {
  name: string
  label: string
  pattern?: string
  maxLength?: number
  required?: boolean
  initial?: string
  disabled?: boolean
}) {
  return (
    <label>
      {label}
      <span className="field">
        <input
          name={name}
          pattern={pattern}
          maxLength={maxLength}
          required={required}
          defaultValue={initial}
          disabled={disabled}
        />
      </span>
    </label>
  )
}

function value(data: FormData, name: string): string {
  const entry = data.get(name)
  return typeof entry === 'string' ? entry.trim() : ''
}
function useBuildForm(at: HeldAt) {
  const [saved] = useState(() => readTabDrafts(at))
  return {
    initial(name: string) {
      if (typeof saved !== 'object' || saved === null) return ''
      const field: unknown = Reflect.get(saved, name)
      return typeof field === 'string' ? field : ''
    },
    keep: (event: FormEvent<HTMLFormElement>) =>
      keepTabDrafts(at, Object.fromEntries(new FormData(event.currentTarget))),
  }
}

const bindingFields = [
  { name: 'repository', label: 'GitHub repository (owner/name)' },
  { name: 'repositoryId', label: 'GitHub repository ID', pattern: '[0-9]+', maxLength: 30 },
  { name: 'defaultBranch', label: 'Default branch' },
  { name: 'seedCommit', label: 'Full seed commit', maxLength: 64 },
] as const

function bindingTarget(data: FormData) {
  const repository = value(data, 'repository')
  const repositoryId = value(data, 'repositoryId')
  const defaultBranch = value(data, 'defaultBranch')
  const seedCommit = value(data, 'seedCommit').toLowerCase()
  if (
    !defaultBranch ||
    !repositoryPattern.test(repository) ||
    !/^\d{1,30}$/u.test(repositoryId) ||
    !gitShaPattern.test(seedCommit)
  )
    return null
  return { repository, repositoryId, defaultBranch, seedCommit }
}

function BindingForm({
  at,
  revision,
  disabled,
  onAction,
}: {
  at: HeldAt
  revision: number
  disabled: boolean
  onAction: OnAction
}) {
  const draft = useBuildForm(at)
  const [confirmed, confirm] = useState(() => draft.initial('privateConfirmed') === 'on')
  const [error, setError] = useState(false)
  const submit = (data: FormData) => {
    const target = bindingTarget(data)
    setError(!target)
    if (!target) return
    onAction({
      kind: 'repository-binding',
      body: { expectedRevision: revision, ...target, privateConfirmed: true },
    })
  }
  return (
    <form
      className="build-fields"
      onInput={draft.keep}
      onSubmit={(event) => {
        event.preventDefault()
        if (confirmed && !disabled) submit(new FormData(event.currentTarget))
      }}
    >
      {bindingFields.map((field) => (
        <Field key={field.name} {...field} initial={draft.initial(field.name)} disabled={disabled} required />
      ))}
      <label className="build-confirm">
        <input
          type="checkbox"
          name="privateConfirmed"
          checked={confirmed}
          disabled={disabled}
          onChange={(event) => confirm(event.target.checked)}
        />
        I confirm the repository is private and starts at this approved seed commit, either an empty initial commit or a
        README seed.
      </label>
      {error && <p role="status">Enter the full repository name, numeric ID, branch and seed commit.</p>}
      <button type="submit" className="pill primary" disabled={disabled || !confirmed}>
        Bind repository
      </button>
    </form>
  )
}

interface BoundProps extends Props {
  destination: BuildDestination
  source: SourceDestinationEvidence | undefined
  binding: RepositoryBinding
  disabled: boolean
  onAction: OnAction
  locator: TransferLocator | null
  rememberTransfer: (locator: TransferLocator) => void
  fullPending: boolean
  lastReturn: string | undefined
  takeReturnFocus: (returnId: string) => boolean
  readInstance: string
  recheckDestination: () => void
}
function BoundHandoff(props: BoundProps) {
  const { binding, destination, disabled, onAction } = props
  const pendingExport = destination.export
  return (
    <>
      <h4>{binding.repository}</h4>
      <p className="muted">
        Private · repository {binding.repositoryId} · {binding.defaultBranch}
      </p>
      <p className="muted">
        {binding.provenance === 'reported'
          ? 'Repository details reported by founder'
          : 'Repository details independently checked'}
      </p>
      <details>
        <summary>Seed commit</summary>
        <code>{binding.seedCommit}</code>
      </details>
      {pendingExport ? (
        <PreparedExport {...props} record={pendingExport} />
      ) : (
        <button
          type="button"
          className="pill primary"
          disabled={disabled}
          onClick={() =>
            onAction({ kind: 'exports', body: { expectedRevision: destination.revision, bindingId: binding.id } })
          }
        >
          Prepare export
        </button>
      )}
    </>
  )
}

type ExportRecord = NonNullable<BuildDestination['export']>
function PreparedExport(props: BoundProps & { record: ExportRecord }) {
  const { approved, binding, record, account, scope, readInstance } = props
  const entry = approved.files[0]
  const read = useQuery({
    queryKey: [
      'explore-build-manifest',
      account,
      scope.projectId,
      scope.sessionId,
      scope.approvalId,
      binding.id,
      record.id,
      record.sha256,
      readInstance,
    ],
    queryFn: ({ signal }) => {
      if (!entry) throw new Error('Approved source is unavailable')
      return getVerifiedBuildManifest(
        scope,
        {
          record,
          binding,
          versionId: approved.versionId,
          prototypeManifestSha256: approved.manifestSha256,
          acceptanceCriteria: approved.acceptanceCriteria,
          entrySha256: entry.sha256,
          entryByteCount: entry.byteCount,
        },
        signal,
      )
    },
    retry: false,
    gcTime: 0,
  })
  if (read.isPending) return <p role="status">Checking the export manifest…</p>
  if (read.isError)
    return (
      <p role="status">
        The prepared export could not be verified.{' '}
        <button className="text-button" type="button" onClick={() => void read.refetch()}>
          Check again
        </button>
      </p>
    )
  return <TransferExchange key={read.data.id} {...props} verified={read.data} />
}

type PackageProps = BoundProps & { verified: VerifiedBuildExport }

function useTransferExchange({
  account,
  scope,
  readInstance,
  verified,
  locator,
  rememberTransfer,
  native,
}: PackageProps) {
  const [requestedId, request] = useState<string>()
  const id = locator?.id ?? requestedId
  const read = useQuery({
    queryKey: [...transferKey(account, scope, readInstance), verified.id, verified.sha256, id],
    queryFn: async ({ signal }) => {
      if (!id) {
        const found = await findBuildTransfer(scope, verified, signal)
        if (native && found.status && !found.status.transfer.manifest.native)
          throw new Error('The transfer does not match the approved native design.')
        return found
      }
      const status = await getBuildTransfer(scope, id, verified, signal)
      if (native && !status.transfer.manifest.native)
        throw new Error('The transfer does not match the approved native design.')
      if (
        locator &&
        (locator.sha256 !== status.transfer.sha256 || locator.manifestSha256 !== status.transfer.manifestSha256)
      )
        throw new Error('The transfer differs from its sealed receipt.')
      return { mode: 'current' as const, status }
    },
    retry: false,
    gcTime: 0,
  })
  const loaded = read.data?.status?.transfer
  useEffect(() => {
    if (loaded && !locator) rememberTransfer(loaded)
  }, [loaded, locator, rememberTransfer])

  return { read, request, canChangeId: requestedId !== undefined && !locator }
}

function TransferExchange(props: PackageProps) {
  const { read, request, canChangeId } = useTransferExchange(props)
  if (read.isPending) return <p role="status">Checking the full Build transfer…</p>
  if (read.isError)
    return (
      <p role="status">
        The full Build transfer could not be loaded.{' '}
        <button type="button" className="text-button" onClick={() => void read.refetch()}>
          Check again
        </button>
        {canChangeId && (
          <button type="button" className="text-button" onClick={() => request(undefined)}>
            Use another transfer ID
          </button>
        )}
      </p>
    )
  if (read.data.mode === 'legacy')
    return props.fullPending || props.native ? (
      <p role="status">Full Build transfer is temporarily unavailable.</p>
    ) : (
      <BuildPackage {...props} />
    )
  if (read.data.status)
    return (
      <SealedTransfer
        {...props}
        status={read.data.status}
        disabled={props.disabled || read.isFetching}
        recheckTransfer={() => void read.refetch()}
      />
    )
  const disabled = props.disabled || read.isFetching
  if (read.data.mode === 'lookup-unavailable')
    return (
      <>
        <p role="status">
          Full Build transfer lookup is temporarily unavailable.{' '}
          <button type="button" className="text-button" onClick={() => void read.refetch()}>
            Check again
          </button>
        </p>
        <OpenTransfer disabled={disabled} onOpen={request} />
      </>
    )
  return <PrepareTransfer {...props} disabled={disabled} onOpen={request} byId={read.data.mode === 'by-id'} />
}

function PrepareTransfer(
  props: PackageProps & {
    onOpen: (id: string) => void
    byId: boolean
  },
) {
  const { destination, verified, disabled, onAction, onOpen, scope, source, byId } = props
  const records = byId ? reportedReturns(destination, verified) : []
  return (
    <>
      <h4>Full Build transfer</h4>
      <p className="muted">Sealing requires separate full-transfer access for this approval.</p>
      {byId && <p>Use the transfer ID to reopen a transfer on this server.</p>}
      <button
        type="button"
        className="pill primary"
        disabled={disabled}
        onClick={() =>
          onAction({
            kind: 'transfers',
            body: { expectedRevision: destination.revision, exportId: verified.id, exportSha256: verified.sha256 },
          })
        }
      >
        Seal full Build transfer
      </button>
      {byId && <OpenTransfer disabled={disabled} onOpen={onOpen} />}
      {!byId && !props.native && <BuildPackage {...props} renderOnly />}
      {records.length > 0 && (
        <BuildEvidenceHistory scope={scope} records={records} verification={destination.verification} source={source} />
      )}
    </>
  )
}

function OpenTransfer({ disabled, onOpen }: { disabled: boolean; onOpen: (id: string) => void }) {
  return (
    <details>
      <summary>Open a sealed transfer</summary>
      <form
        className="build-fields"
        onSubmit={(event) => {
          event.preventDefault()
          const id = value(new FormData(event.currentTarget), 'transferId').toLowerCase()
          if (!disabled && transferIdPattern.test(id)) onOpen(id)
        }}
      >
        <Field
          name="transferId"
          label="Transfer ID"
          pattern="[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"
          maxLength={36}
          required
          disabled={disabled}
        />
        <button type="submit" className="pill" disabled={disabled}>
          Open transfer
        </button>
      </form>
    </details>
  )
}

interface SealedTransferProps extends PackageProps {
  status: BuildTransferStatus
  recheckTransfer: () => void
}

function SealedTransfer(props: SealedTransferProps) {
  const verification = useFullTransferVerification(props)
  const agrees = matchesTransferDestination(props) && verification.matches
  const refused = scopeRefused(verification.read.error)
  const showCurrent = agrees && !props.disabled && !refused
  const history = refused ? undefined : verification.read.data
  return (
    <>
      <h4>Full Build transfer · v{props.status.transfer.manifest.versionNumber}</h4>
      {agrees ? (
        <CurrentTransferResult props={props} verification={verification} showCurrent={showCurrent} />
      ) : (
        <FullVerificationNotice message="The Build return or its checks changed." recheck={verification.recheck} />
      )}
      {agrees && <SealedTransferActions {...props} />}
      <TransferHistory {...props} showCurrent={showCurrent} />
      {history && <FullVerificationHistory status={history} showCurrent={showCurrent && !!verification.projection} />}
    </>
  )
}

function SealedTransferActions(props: SealedTransferProps) {
  const { status, scope, disabled, onAction, lastReturn } = props
  const { transfer, revision } = status
  const { manifest } = transfer
  return (
    <>
      <SealedDestination transfer={transfer} />
      <DownloadBuildFile
        token={scope.token}
        filename={buildTransferFilename}
        label="Download full source bundle"
        read={(signal) => getBuildTransferBundle(scope, transfer, signal)}
      />
      <CopyTransferBrief scope={scope} transfer={transfer} />
      {manifest.native && <OwnerImplementationGuidance transfer={transfer} />}
      <ReturnForm
        key={lastReturn}
        at={buildDraft(props, 'return', transfer.id)}
        disabled={disabled}
        title="Return full-transfer evidence"
        onSave={(observed) =>
          onAction({
            kind: 'transfer-return',
            transferId: transfer.id,
            body: {
              transferSha256: transfer.sha256,
              evidence: {
                ...observed,
                expectedRevision: revision,
                exportId: manifest.exportId,
                exportSha256: manifest.exportSha256,
                repositoryId: manifest.repositoryId,
              },
            },
          })
        }
      />
    </>
  )
}

function OwnerImplementationGuidance({ transfer }: { transfer: BuildTransfer }) {
  const boundary =
    'Supplemental guidance outside the immutable seal. Use only the access and local effects in the sealed receipt.'
  const testing = transfer.manifest.native?.effects.includes('run_local_tests')
    ? 'Run backend tests for direct role checks and recovery in a fresh authorized session. Retain the results.'
    : 'Test execution awaits separate authorization. Once authorized, retain the direct role and fresh-session test results.'
  const steps = [
    'Open Codex with your own signed-in account. Check your subscription allowance before starting.',
    'Bring the verified full bundle to your authorized checkout. Use its retained behavior contract and test vectors.',
    'Where the preview simulates roles or resets state, implement the contract with authenticated roles, server-enforced permissions and durable storage.',
    testing,
    'Return the source diff, candidate commit and applicable PR or merge evidence against this transfer. Include release evidence only under separate release authorization.',
  ]
  const text = [
    'Owner implementation guidance',
    boundary,
    `Transfer ID: ${transfer.id}`,
    `Bundle SHA-256: ${transfer.sha256}`,
    ...steps.map((step, index) => `${String(index + 1)}. ${step}`),
  ].join('\n\n')
  return (
    <details>
      <summary>Owner implementation guidance</summary>
      <p>{boundary}</p>
      <ol>
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <CopyBuildText name="Owner implementation guidance" text={text} />
    </details>
  )
}

function SealedDestination({ transfer }: { transfer: BuildTransfer }) {
  const { manifest } = transfer
  return (
    <>
      <dl className="build-verification-checks">
        <div>
          <dt>Private repository</dt>
          <dd>
            {manifest.repository} · {manifest.repositoryId}
          </dd>
        </div>
        <div>
          <dt>Approved base</dt>
          <dd>
            <code>{manifest.defaultBranch}</code>
          </dd>
        </div>
        <div>
          <dt>Base commit</dt>
          <dd>
            <code>{manifest.seedCommit}</code>
          </dd>
        </div>
        <div>
          <dt>Implementation branch</dt>
          <dd>
            <code>{manifest.implementationBranch}</code>
          </dd>
        </div>
      </dl>
      {manifest.native && <NativeTransferBoundary manifest={manifest} details={manifest.native} />}
      <details>
        <summary>Transfer receipt</summary>
        <EvidenceFact label="Transfer ID" detail={transfer.id} />
        <EvidenceFact label="Bundle SHA-256" detail={transfer.sha256} />
        <EvidenceFact label="Manifest SHA-256" detail={transfer.manifestSha256} />
        <EvidenceFact label="Bundle bytes" detail={transfer.byteCount} />
        <CopyBuildText name="Transfer ID" text={transfer.id} />
      </details>
    </>
  )
}

function NativeTransferBoundary({
  manifest,
  details,
}: {
  manifest: BuildTransfer['manifest']
  details: NonNullable<BuildTransfer['manifest']['native']>
}) {
  return (
    <dl className="build-verification-checks">
      <div>
        <dt>Authorized Sophia holder</dt>
        <dd>
          <code>{manifest.recipient}</code>
        </dd>
      </div>
      <div>
        <dt>Selected direction</dt>
        <dd>{details.selected}</dd>
      </div>
      <div>
        <dt>Unselected alternative</dt>
        <dd>{details.notSelected.join(', ')} in the retained behavior contract</dd>
      </div>
      <div>
        <dt>Permitted local effects</dt>
        <dd>
          {details.effects
            .map((effect) => (effect === 'edit_checkout' ? 'Edit the local checkout' : 'Run local tests'))
            .join(' · ')}
        </dd>
      </div>
    </dl>
  )
}

function TransferHistory({
  destination,
  verified,
  source,
  status,
  showCurrent,
}: SealedTransferProps & { showCurrent: boolean }) {
  const { currentReturn, currentReturnScope } = status
  const records = reportedReturns(destination, verified)
  if (currentReturn && !records.some(({ id }) => id === currentReturn.id)) records.push(currentReturn)
  const receipts = destination.verification?.receipts ?? []
  const sourceReceipts = source && new Map(source.sourceEvidenceReceipts.map((item) => [item.receiptId, item]))
  return (
    <div className="build-evidence-history">
      {records.length > 0 && (
        <ReportedEvidence
          records={records}
          currentId={showCurrent ? currentReturn?.id : undefined}
          currentScope={currentReturnScope}
          receipts={receipts}
          sourceReceipts={sourceReceipts}
        />
      )}
    </div>
  )
}

function useFullTransferVerification(props: SealedTransferProps) {
  const { account, scope, readInstance, status, recheckDestination, recheckTransfer } = props
  const { transfer, currentReturn, currentReturnScope } = status
  const returnId = currentReturnScope === 'full_transfer' ? (currentReturn?.id ?? null) : null
  const read = useQuery({
    queryKey: [...transferKey(account, scope, readInstance), 'verification', transfer.id, transfer.sha256, returnId],
    queryFn: ({ signal }) => getFullBuildVerification(scope, transfer, signal),
    // A previous response for this transfer can fill history while the new return's check loads.
    placeholderData: (previous, query) =>
      query?.queryKey.at(-3) === transfer.id && query.queryKey.at(-2) === transfer.sha256 ? previous : undefined,
    retry: false,
    gcTime: 0,
  })
  const recheck = () => {
    recheckDestination()
    recheckTransfer()
    void read.refetch()
  }
  const fresh = read.isSuccess && !read.isFetching && !read.isPlaceholderData
  const matches =
    !fresh || (read.data.revision === status.revision && matchesCurrentFullBuildVerification(read.data, status))
  return { read, recheck, returnId, matches, projection: fresh && matches ? read.data : undefined }
}

function scopeRefused(error: unknown) {
  return (
    error instanceof ApiError &&
    (error.status === 401 || error.status === 403 || (error.status === 404 && !fullVerificationUnavailable(error)))
  )
}

function matchesTransferDestination({ destination, status }: SealedTransferProps) {
  const current = destination.returns.at(-1) ?? null
  return (
    status.revision === destination.revision &&
    (!destination.verification || destination.verification.currentReturnId === (current?.id ?? null)) &&
    JSON.stringify(current) === JSON.stringify(status.currentReturn)
  )
}

function CurrentTransferResult({
  props,
  verification,
  showCurrent,
}: {
  props: SealedTransferProps
  verification: ReturnType<typeof useFullTransferVerification>
  showCurrent: boolean
}) {
  const report = showCurrent ? currentReportedReturn(props) : undefined
  const { status } = props
  return (
    <>
      {report && (
        <InspectReportedBuild
          key={report.id}
          props={props}
          report={report}
          transfer={status.currentReturnScope === 'full_transfer' ? status.transfer : undefined}
          verification={verification.projection}
        />
      )}
      <FullTransferVerification props={props} verification={verification} />
    </>
  )
}

function FullTransferVerification({
  props,
  verification,
}: {
  props: SealedTransferProps
  verification: ReturnType<typeof useFullTransferVerification>
}) {
  const { read, recheck, returnId, projection } = verification
  if (props.disabled || read.isFetching || read.isPending)
    return <p role="status">Checking full-transfer verification…</p>
  if (read.isError)
    return <FullVerificationFailure error={read.error} hasFullReturn={returnId !== null} recheck={recheck} />
  if (!projection) return <FullVerificationNotice message="The Build return or its checks changed." recheck={recheck} />
  return (
    <section aria-label="Current full-transfer verification">
      <h4>Current full-transfer verification</h4>
      <FullVerificationState status={projection} />
      <button type="button" className="text-button" onClick={recheck}>
        Refresh verification status
      </button>
      {returnId && projection.sourceTarget && (
        <FullTransferReviewLink address={{ ...props.scope, transferId: props.status.transfer.id, returnId }} />
      )}
    </section>
  )
}

function FullTransferReviewLink({ address }: { address: BuildReviewAddress }) {
  const grant = usePilot()?.grant
  const destination =
    grant?.kind === 'signed' && grant.scope.projectId === address.projectId
      ? { ...address, conversationId: grant.scope.conversationId }
      : address
  return (
    <CopyBuildText
      name="Full-transfer reviewer link"
      text={new URL(buildReviewPath(destination), window.location.origin).href}
    />
  )
}

function FullVerificationFailure({
  error,
  hasFullReturn,
  recheck,
}: {
  error: unknown
  hasFullReturn: boolean
  recheck: () => void
}) {
  const unavailable = fullVerificationUnavailable(error)
  if (unavailable && error.status === 404) {
    return (
      <section aria-label="Full-transfer source review">
        <h4>Full-transfer source review</h4>
        <p role="status">
          {hasFullReturn ? 'Awaiting full-transfer source review' : 'Awaiting a return for this full transfer'}
        </p>
      </section>
    )
  }
  const message = unavailable
    ? 'Full-transfer verification is temporarily unavailable.'
    : 'Current full-transfer verification could not be loaded.'
  return <FullVerificationNotice message={message} recheck={recheck} />
}

function FullVerificationNotice({ message, recheck }: { message: string; recheck: () => void }) {
  return (
    <p role="status">
      {message}{' '}
      <button type="button" className="text-button" onClick={recheck}>
        Check again
      </button>
    </p>
  )
}

function lineList(items: readonly string[]) {
  return items.map((item) => `- ${item}`).join('\n')
}
function buildBrief({ approved }: Props, { id, manifest, file, sha256 }: VerifiedBuildExport) {
  return [
    'Build the approved application in your signed-in Codex account.',
    approved.seedText,
    `Verify the private target ${manifest.repository} (repository ID ${manifest.repositoryId}) on ${manifest.defaultBranch} at seed ${manifest.seedCommit}.`,
    `Keep the downloaded ${file.path} as the approved source reference (${String(file.byteCount)} bytes, SHA-256 ${file.sha256}).`,
    `Approval ${manifest.approvalId}, version ${manifest.versionId}, prototype manifest SHA-256 ${manifest.prototypeManifestSha256}.`,
    `Build export ${id}, SHA-256 ${sha256}. Carry the export ID into your pull request.`,
    `Acceptance criteria\n${lineList(manifest.acceptanceCriteria)}`,
    ...briefNotes(approved),
    'Test the approved behavior and persistence with the required roles. Return the candidate commit, PR, merge and deployment evidence as it becomes available.',
  ].join('\n\n')
}
function briefNotes(approved: Props['approved']) {
  const sections = [
    ['Simulated behavior to replace', approved.mockReplacements],
    ['Open issues', approved.limitations],
  ] as const
  return sections.filter(([, items]) => items.length > 0).map(([title, items]) => `${title}\n${lineList(items)}`)
}

function reportedReturns(destination: BuildDestination, verified: VerifiedBuildExport) {
  return destination.returns.filter(
    (item) =>
      item.exportId === verified.id &&
      item.exportSha256 === verified.sha256 &&
      item.repositoryId === verified.manifest.repositoryId,
  )
}

function currentReportedReturn({ destination, verified, disabled }: PackageProps) {
  // The destination lists returns in server revision order. Never fall back to an earlier matching return.
  const current = destination.returns.at(-1)
  if (
    !disabled &&
    current &&
    (!destination.verification || destination.verification.currentReturnId === current.id) &&
    current.exportId === verified.id &&
    current.exportSha256 === verified.sha256 &&
    current.repositoryId === verified.manifest.repositoryId
  )
    return current
  return undefined
}

function InspectReportedBuild({
  props,
  report,
  transfer,
  verification,
}: {
  props: PackageProps
  report: BuildDestination['returns'][number]
  transfer?: BuildTransfer | undefined
  verification?: FullVerificationStatus | undefined
}) {
  const { approved, takeReturnFocus, verified, versionNumber } = props
  return (
    <BuildInspection
      report={report}
      repository={verified.manifest.repository}
      version={{ number: versionNumber, id: approved.versionId, approvalId: approved.approvalId }}
      takeFocus={takeReturnFocus}
      transfer={transfer}
      verification={verification}
    />
  )
}

function BuildPackage(props: PackageProps & { renderOnly?: boolean }) {
  const { verified, scope, destination, source, disabled, onAction, lastReturn, renderOnly = false } = props
  const records = reportedReturns(destination, verified)
  const report = currentReportedReturn(props)
  return (
    <>
      <h4>Render-only Build export</h4>
      {report && <InspectReportedBuild key={`inspect-${report.id}`} props={props} report={report} />}
      <details>
        <summary>Destination-bound export SHA-256</summary>
        <code>{verified.sha256}</code>
      </details>
      <p className="muted">For {verified.manifest.recipient} · manual transfer to the signed-in Codex checkout</p>
      <CopyBuildText name="Build brief" text={buildBrief(props, verified)} />
      <DownloadBuildFile
        token={scope.token}
        filename={verified.file.path}
        label="Download approved source"
        read={(signal) => getVerifiedBuildBlob(scope, verified, signal)}
      />
      <ReturnForm
        key={lastReturn}
        at={buildDraft(props, 'return', verified.id)}
        disabled={disabled}
        title="Return render-only evidence"
        onSave={(observed) =>
          onAction({
            kind: 'returns',
            body: {
              ...observed,
              expectedRevision: destination.revision,
              exportId: verified.id,
              exportSha256: verified.sha256,
              repositoryId: verified.manifest.repositoryId,
            },
          })
        }
      />
      {records.length > 0 && (
        <BuildEvidenceHistory
          scope={scope}
          records={records}
          verification={destination.verification}
          source={source}
          renderOnly={renderOnly}
        />
      )}
    </>
  )
}

function CopyBuildText({ name, text }: { name: string; text: string }) {
  const [copied, copyState] = useState<'idle' | 'copied' | 'manual'>('idle')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      copyState('copied')
    } catch {
      copyState('manual')
    }
  }
  return (
    <>
      <button type="button" className="pill" onClick={() => void copy()}>
        Copy {name.toLowerCase()}
      </button>
      {copied === 'copied' && <p role="status">{name} copied.</p>}
      {copied === 'manual' && (
        <label>
          {name}
          <textarea readOnly rows={5} value={text} onFocus={(event) => event.currentTarget.select()} />
        </label>
      )}
    </>
  )
}

function useBuildFile(token: string) {
  const [status, show] = useState<'idle' | 'reading' | 'failed'>('idle')
  const pending = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => pending.current?.abort(), [token])
  const run = async (receive: (signal: AbortSignal) => Promise<void>) => {
    const controller = new AbortController()
    pending.current = controller
    show('reading')
    try {
      await receive(controller.signal)
      if (!controller.signal.aborted) show('idle')
    } catch {
      if (!controller.signal.aborted) show('failed')
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }
  const cancel = () => {
    pending.current?.abort()
    show('idle')
  }
  return { status, run, cancel }
}

function DownloadBuildFile({
  token,
  filename,
  label,
  read,
}: {
  token: string
  filename: string
  label: string
  read: (signal: AbortSignal) => Promise<Blob>
}) {
  const { status, run, cancel } = useBuildFile(token)
  const save = () =>
    run(async (signal) => {
      const blob = await read(signal)
      if (!signal.aborted) saveBlob(blob, filename)
    })
  return (
    <>
      <button type="button" className="pill primary" disabled={status === 'reading'} onClick={() => void save()}>
        {label}
      </button>
      {status === 'reading' && (
        <p role="status">
          Checking the approved file…{' '}
          <button type="button" className="text-button" onClick={cancel}>
            Cancel download
          </button>
        </p>
      )}
      {status === 'failed' && <p role="status">The approved file could not be verified. Try the download again.</p>}
    </>
  )
}

function CopyTransferBrief({ scope, transfer }: { scope: BuildScope; transfer: BuildTransfer }) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState<string>()
  const { status, run, cancel } = useBuildFile(scope.token)
  const copy = () =>
    run(async (signal) => {
      setCopied(false)
      setManual(undefined)
      const brief = await getBuildTransferBrief(scope, transfer, signal)
      signal.throwIfAborted()
      try {
        await navigator.clipboard.writeText(brief)
        if (!signal.aborted) setCopied(true)
      } catch {
        if (!signal.aborted) setManual(brief)
      }
    })
  return (
    <>
      <button type="button" className="pill" disabled={status === 'reading'} onClick={() => void copy()}>
        Copy sealed Build brief
      </button>
      {status === 'reading' && (
        <p role="status">
          Checking the sealed brief…{' '}
          <button type="button" className="text-button" onClick={cancel}>
            Cancel brief read
          </button>
        </p>
      )}
      {status === 'failed' && <p role="status">The sealed brief could not be verified. Try copying it again.</p>}
      {copied && <p role="status">Sealed Build brief copied.</p>}
      {manual !== undefined && (
        <label>
          Sealed Build brief
          <textarea readOnly rows={5} value={manual} onFocus={(event) => event.currentTarget.select()} />
        </label>
      )}
    </>
  )
}

const evidenceFields = [
  { name: 'candidateSha', label: 'Candidate commit', maxLength: 64 },
  { name: 'pullRequestNumber', label: 'Pull request number', maxLength: 16, pattern: '[0-9]+' },
  { name: 'mergeSha', label: 'Merge commit', maxLength: 64 },
  { name: 'deploymentReference', label: 'Deployment reference', maxLength: 1024 },
  { name: 'deployedSha', label: 'Deployed commit', maxLength: 64 },
] as const
function evidenceOf(data: FormData): BuildEvidence | null {
  const candidateSha = value(data, 'candidateSha').toLowerCase() || undefined
  const mergeSha = value(data, 'mergeSha').toLowerCase() || undefined
  const deployedSha = value(data, 'deployedSha').toLowerCase() || undefined
  const deploymentReference = value(data, 'deploymentReference') || undefined
  const pr = value(data, 'pullRequestNumber')
  const pullRequestNumber = pr ? Number(pr) : undefined
  if ([candidateSha, mergeSha, deployedSha].some((sha) => sha && !gitShaPattern.test(sha))) return null
  if (
    pullRequestNumber !== undefined &&
    (!/^\d+$/u.test(pr) || !Number.isSafeInteger(pullRequestNumber) || pullRequestNumber < 1)
  )
    return null
  const evidence = { candidateSha, pullRequestNumber, mergeSha, deploymentReference, deployedSha }
  return Object.values(evidence).some((item) => item !== undefined) ? evidence : null
}

function ReturnForm({
  at,
  disabled,
  title,
  onSave,
}: {
  at: HeldAt
  disabled: boolean
  title: string
  onSave: (evidence: BuildEvidence) => void
}) {
  const draft = useBuildForm(at)
  const [invalid, setInvalid] = useState(false)
  const submit = (data: FormData) => {
    const evidence = evidenceOf(data)
    setInvalid(!evidence)
    if (!evidence) return
    onSave(evidence)
  }
  return (
    <form
      className="build-fields build-return-form"
      onInput={draft.keep}
      onSubmit={(event) => {
        event.preventDefault()
        if (!disabled) submit(new FormData(event.currentTarget))
      }}
    >
      <h4>{title}</h4>
      {evidenceFields.map((field) => (
        <Field key={field.name} {...field} initial={draft.initial(field.name)} disabled={disabled} />
      ))}
      {invalid && <p role="status">Enter at least one result. Use full commit hashes and a positive PR number.</p>}
      <button type="submit" className="pill" disabled={disabled}>
        Save reported evidence
      </button>
    </form>
  )
}

function founderVerificationStatus(
  verification: BuildDestination['verification'],
  current: BuildDestination['returns'][number] | undefined,
  sourceMatch: SourceMatch | undefined,
) {
  if (!verification) return 'Independent verification status unavailable'
  if (verification.status === 'reported') return reportedVerificationStatus(current)
  if (!current) return 'Independent verification status unavailable'
  const checks = verification.checks
  if (checks) {
    const issue = verificationIssue(checks)
    if (issue) return issue
    if (checks.sourceReview === 'pending' || checks.deployedApp === 'pending' || sourceMatch === 'pending')
      return 'Awaiting independent verification'
  }
  if (verification.status === 'verified_in_app') return recordedPassHeadline(checks, sourceMatch)
  return checks ? 'Independent verification incomplete' : 'Awaiting independent verification'
}

function reportedVerificationStatus(current: BuildEvidence | undefined) {
  if (
    current?.candidateSha &&
    current.pullRequestNumber &&
    current.mergeSha &&
    current.deployedSha &&
    current.deploymentReference
  )
    return 'Render-only verification unavailable for this return'
  return 'An exact PR, merge and deployment are needed for verification'
}

function recordedPassHeadline(checks: VerificationChecks | undefined, sourceMatch: SourceMatch | undefined) {
  if (sourceMatch === undefined) return 'Recorded checks passed · exact source match unavailable'
  if (sourceMatch === 'matched' && checks?.sourceReview === 'passed' && checks.deployedApp === 'passed')
    return 'Verified in app'
  return 'Independent verification incomplete'
}

const checkIssues = {
  failed: ['Source review failed', 'Last recorded deployed app check failed'],
  authority_withdrawn: ['Source reviewer authority withdrawn', 'Deployed app reviewer authority withdrawn'],
  blocked: ['Source review blocked', 'Last recorded deployed app check blocked'],
  unknown: ['Source review outcome unknown', 'Last recorded deployed app check outcome unknown'],
  passed: [],
  pending: [],
} satisfies Record<VerificationChecks[keyof VerificationChecks], readonly string[]>

function verificationIssue({ sourceReview, deployedApp }: VerificationChecks) {
  if (sourceReview === 'failed' && deployedApp === 'failed') {
    return 'Source review and last recorded deployed app check failed'
  }
  return [checkIssues[sourceReview][0], checkIssues[deployedApp][1]].filter(Boolean).join(' · ')
}

function BuildEvidenceHistory({
  scope,
  records,
  verification,
  source,
  renderOnly = false,
}: {
  scope: BuildScope
  records: BuildDestination['returns']
  verification: BuildDestination['verification']
  source: SourceDestinationEvidence | undefined
  renderOnly?: boolean
}) {
  const current = records.find((record) => record.id === verification?.currentReturnId)
  const receipts = verification?.receipts ?? []
  const sourceReceipts = source && new Map(source.sourceEvidenceReceipts.map((item) => [item.receiptId, item]))
  return (
    <div className="build-evidence-history">
      <CurrentVerification
        scope={scope}
        current={current}
        verification={verification}
        sourceMatch={source?.sourceMatch}
      />
      <ReportedEvidence
        records={records}
        currentId={current?.id}
        receipts={receipts}
        sourceReceipts={sourceReceipts}
        renderOnly={renderOnly}
      />
    </div>
  )
}

function CurrentVerification({
  scope,
  current,
  verification,
  sourceMatch,
}: {
  scope: BuildScope
  current: BuildDestination['returns'][number] | undefined
  verification: BuildDestination['verification']
  sourceMatch: SourceMatch | undefined
}) {
  const currentId = current?.id
  const reviewableId = verification?.status === 'reported' ? undefined : currentId
  const checks = verification?.checks
  return (
    <section aria-label="Current independent verification">
      <h4>Current independent verification</h4>
      <p role="status">{founderVerificationStatus(verification, current, sourceMatch)}</p>
      {currentId && checks && (reviewableId || sourceMatch) && (
        <CurrentVerificationChecks checks={checks} sourceMatch={sourceMatch} />
      )}
      {reviewableId && (
        <CopyBuildText
          name="Reviewer link"
          text={new URL(buildReviewPath({ ...scope, returnId: reviewableId }), window.location.origin).href}
        />
      )}
    </section>
  )
}

function ReportedEvidence({
  records,
  currentId,
  currentScope,
  receipts,
  sourceReceipts,
  renderOnly,
}: {
  records: BuildDestination['returns']
  currentId: string | undefined
  currentScope?: BuildTransferStatus['currentReturnScope']
  receipts: NonNullable<BuildDestination['verification']>['receipts']
  sourceReceipts: ReadonlyMap<string, SourceEvidenceReceipt> | undefined
  renderOnly?: boolean
}) {
  return (
    <section aria-label="Saved build evidence">
      <h4>Reported evidence</h4>
      <ul>
        {records.map((record) => (
          <li key={record.id}>
            {currentId && <p>{record.id === currentId ? 'Current return' : 'Earlier return'}</p>}
            {(renderOnly || (record.id === currentId && currentScope === 'render_only')) && <p>Render-only return</p>}
            {record.id === currentId && currentScope === 'full_transfer' && <p>Full-transfer return</p>}
            {evidenceFields.map(({ name, label }) => (
              <EvidenceFact
                key={name}
                label={name === 'deploymentReference' ? 'Reported deployment reference' : label}
                detail={record[name]}
              />
            ))}
            <RecordedObservations
              receipts={receipts.filter(({ target }) => target.returnId === record.id)}
              sourceReceipts={sourceReceipts}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
function RecordedObservations({
  receipts,
  sourceReceipts,
}: {
  receipts: VerificationReceipt[]
  sourceReceipts: ReadonlyMap<string, SourceEvidenceReceipt> | undefined
}) {
  if (receipts.length === 0) return null
  return (
    <div className="build-recorded-observations">
      <p className="muted">Recorded observations · Render-only review</p>
      {receipts.map((receipt) => (
        <RecordedObservation key={receipt.id} receipt={receipt} sourceReceipts={sourceReceipts} />
      ))}
    </div>
  )
}
function RecordedObservation({
  receipt,
  sourceReceipts,
}: {
  receipt: VerificationReceipt
  sourceReceipts: ReadonlyMap<string, SourceEvidenceReceipt> | undefined
}) {
  const source = receipt.kind === 'source_review' ? sourceReceipts?.get(receipt.id) : undefined
  return (
    <details>
      <summary>
        {verificationKindLabel[receipt.kind]} · {receipt.outcome}
      </summary>
      <EvidenceFact label="Scenario" detail={receipt.scenario} />
      <EvidenceFact label="Expected" detail={receipt.expected} />
      <EvidenceFact label="Observed" detail={receipt.observed} />
      <EvidenceFact label="Evidence reference" detail={receipt.evidenceReference} />
      {source && <SourceEvidenceFacts evidence={source} />}
      {receipt.kind === 'source_review' && sourceReceipts && !source && <p>No structured source evidence recorded</p>}
      <EvidenceFact label="Mapped source commit" detail={receipt.mappingSourceSha} />
      <EvidenceFact label="Observed deployed commit" detail={receipt.observedDeployedSha} />
      <EvidenceFact label="Observed deployment URL" detail={receipt.observedDeploymentReference} />
      <p>
        Recorded <time dateTime={receipt.recordedAt}>{receipt.recordedAt}</time>
      </p>
    </details>
  )
}
function EvidenceFact({ label, detail }: { label: string; detail: ReactNode }) {
  if (!detail) return null
  return (
    <p>
      {label} <code>{detail}</code>
    </p>
  )
}
