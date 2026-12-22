// Owner-scoped project choices. Every displayed cap belongs to the binding being inspected.
import { useId, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CreativeFlowLiveResourceBinding,
  CreativeFlowLiveResourceView,
  CreativeFlowResourceBinding,
  CreativeFlowResourceChange,
  CreativeFlowResourceView,
} from '@sophia/contracts'
import { ConfirmButton } from '@sophia/ui'
import { ApiError } from '../../api/client.ts'
import { changeCreativeFlowResource, readCreativeFlowResources } from '../../api/creative-flow-resources.ts'
import { changeLiveResource, canUseLiveResource } from '../../api/creative-flow-live.ts'
import { liveSelectionKey, useLiveWorkSelection } from './useLiveWorkSelection.ts'

interface Scope {
  projectId: string
  token: string
  subject: string
}

export const UNVERIFIED_FUNDING = 'Eligible OpenAI and Claude grants and any purchased API balance are unverified here.'

type Binding = CreativeFlowResourceBinding | CreativeFlowLiveResourceBinding
type ResourceView = CreativeFlowResourceView | CreativeFlowLiveResourceView

const statusWords: Record<CreativeFlowResourceBinding['status'], string> = {
  eligible: 'Eligible for simulation',
  unknown: 'Eligibility unknown',
  expired: 'Expired',
  revoked: 'Revoked',
}
const liveStatusWords = { ...statusWords, eligible: 'Qualified for live Work' }

function connectionWords(connected: Binding | undefined, live: boolean): string {
  if (!connected) return 'No binding connected.'
  return `Connected to ${connected.providerProject}${live ? ' for live Work' : ' for simulation'}.`
}

const expiryFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})
const usdFormat = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 6,
  currencyDisplay: 'code',
})

const fundingWords: Record<Binding['fundingEvidence'], string> = {
  verified_no_cash: 'Verified promotional funding',
  verified_simulated: 'Verified for simulation',
  unknown: 'Unknown',
}

function BindingDetails({ binding, live }: { binding: Binding; live: boolean }) {
  const expiry = binding.expiresAt
  const fields = [
    ['Organization', binding.organization],
    ['Provider project', binding.providerProject],
    ['Payer', binding.payer],
    ['Model', binding.model],
    ['Tools', binding.allowedTools.join(', ') || 'None enabled'],
    ['Funding evidence', fundingWords[binding.fundingEvidence]],
    [
      live ? 'Cap for this binding' : 'Simulated cap',
      binding.capMicros === null ? 'Unknown' : usdFormat.format(binding.capMicros / 1_000_000),
    ],
    [
      'Expiry (UTC)',
      expiry === null ? (
        'Unknown'
      ) : (
        <time key={expiry} dateTime={expiry}>
          {expiryFormat.format(new Date(expiry))}
        </time>
      ),
    ],
  ] as const
  return (
    <dl>
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

interface ChoicesProps {
  view: ResourceView
  busy: boolean
  change: (action: CreativeFlowResourceChange['action'], resourceId: string) => void
}

function canConnect(binding: Binding | undefined, live: boolean): boolean {
  if (!binding) return false
  return live ? canUseLiveResource(binding) : binding.status === 'eligible'
}

function BindingChoices({ view, busy, change }: ChoicesProps) {
  const [picked, setPicked] = useState('')
  const fieldId = useId()
  const select = useRef<HTMLSelectElement>(null)
  const { connectedResourceId, resources } = view
  const live = view.mode === 'live'
  const connected = resources.find(({ resourceId }) => resourceId === connectedResourceId)
  const binding = resources.find(({ resourceId }) => resourceId === (picked || connectedResourceId))
  const disabled = !canConnect(binding, live) || binding?.resourceId === connectedResourceId
  const labels = live ? liveStatusWords : statusWords
  return (
    <>
      <p role="status">{connectionWords(connected, live)}</p>
      <label htmlFor={fieldId}>OpenAI binding</label>
      <select
        ref={select}
        id={fieldId}
        value={binding?.resourceId ?? ''}
        disabled={live && busy}
        onChange={(event) => setPicked(event.currentTarget.value)}
      >
        <option value="" disabled>
          Choose a binding
        </option>
        {resources.map((item) => (
          <option value={item.resourceId} key={item.resourceId}>
            {item.organization} / {item.providerProject} ({labels[item.status]})
          </option>
        ))}
      </select>
      {binding && <BindingDetails binding={binding} live={live} />}
      <div className="creative-flow-resource-actions">
        <button
          type="button"
          className="pill primary"
          disabled={busy || disabled}
          onClick={() => binding && change('connect', binding.resourceId)}
        >
          {connected ? 'Switch binding' : 'Connect binding'}
        </button>
        {connected && (
          <ConfirmButton
            label="Revoke connected binding"
            warning={`${connected.providerProject} will no longer be eligible for selection.`}
            confirm="Revoke binding"
            disabled={busy}
            confirmDisabled={busy}
            onConfirm={() => {
              setPicked(connected.resourceId)
              change('revoke', connected.resourceId)
              select.current?.focus()
            }}
          />
        )}
      </div>
    </>
  )
}

function useResourceSelection(scope: Scope) {
  const client = useQueryClient()
  const queryKey = ['creative-flow-resources', scope.subject, scope.projectId] as const
  const read = useQuery({
    queryKey,
    queryFn: ({ signal }) => readCreativeFlowResources(scope, signal),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const change = useMutation({
    mutationFn: (body: CreativeFlowResourceChange) => changeCreativeFlowResource(scope, body),
    onMutate: () => client.cancelQueries({ queryKey, exact: true }),
    onSuccess: async (view) => {
      // A focus refetch might have started while the change was being committed.
      await client.cancelQueries({ queryKey, exact: true })
      client.setQueryData(queryKey, view)
    },
    onError: () => client.invalidateQueries({ queryKey, exact: true }),
  })
  return { read, change }
}

export function CreativeFlowResources(scope: Scope) {
  const { read, change } = useResourceSelection(scope)
  if (read.isPending) return <p role="status">Checking OpenAI bindings…</p>
  if (read.isError) {
    if (read.error instanceof ApiError && [401, 403, 404].includes(read.error.status))
      return <p>{UNVERIFIED_FUNDING}</p>
    return (
      <div role="status">
        <p>OpenAI bindings couldn’t be verified.</p>
        <button type="button" className="text-button" onClick={() => void read.refetch()}>
          Check bindings again
        </button>
      </div>
    )
  }
  if (read.data.resources.length === 0) return <p>No simulated OpenAI binding is available in this project.</p>
  const { selectionRevision } = read.data
  return (
    <div className="creative-flow-resource">
      <p>OpenAI simulation only. Live grants and purchased balances are unverified.</p>
      <BindingChoices
        view={read.data}
        busy={read.isFetching || change.isPending}
        change={(action, resourceId) => change.mutate({ action, resourceId, selectionRevision })}
      />
      {change.isPending && <p role="status">Checking the selection…</p>}
      {change.isError && (
        <p role="status">The change couldn’t be confirmed. Review the current selection before trying again.</p>
      )}
    </div>
  )
}

export function LiveCreativeFlowResources({
  mayRead,
  authorizeChange,
  ...scope
}: Scope & { mayRead: () => boolean; authorizeChange: () => (() => boolean) | undefined }) {
  const client = useQueryClient()
  const read = useLiveWorkSelection(scope, true, mayRead)
  const queryKey = liveSelectionKey(scope)
  const change = useMutation({
    mutationFn: ({ body, authorized }: { body: CreativeFlowResourceChange; authorized: () => boolean }) => {
      if (!authorized()) throw new Error('Live Work scope is unavailable.')
      return changeLiveResource(scope, body, authorized)
    },
    onMutate: () => client.cancelQueries({ queryKey, exact: true }),
    // Even a refused or unconfirmed write can follow a selection change in another tab.
    onSettled: () => client.invalidateQueries({ queryKey, exact: true }),
    retry: false,
  })
  if (change.isPending || read.isFetching) return <p role="status">Checking live OpenAI bindings…</p>
  if (!read.isSuccess) {
    if (read.error instanceof ApiError && [401, 403, 404].includes(read.error.status))
      return <p>{UNVERIFIED_FUNDING}</p>
    return (
      <div role="status">
        <p>Live OpenAI bindings couldn’t be verified.</p>
        <button type="button" className="text-button" onClick={() => void read.refetch()}>
          Check bindings again
        </button>
      </div>
    )
  }
  if (read.data.resources.length === 0) return <p>No live OpenAI binding is available in this project.</p>
  const { selectionRevision } = read.data
  return (
    <div className="creative-flow-resource">
      <BindingChoices
        view={read.data}
        busy={false}
        change={(action, resourceId) => {
          const authorized = authorizeChange()
          if (authorized) change.mutate({ body: { action, resourceId, selectionRevision }, authorized })
        }}
      />
      {change.isError && (
        <p role="status">The change couldn’t be confirmed. Review the current selection before trying again.</p>
      )}
    </div>
  )
}
