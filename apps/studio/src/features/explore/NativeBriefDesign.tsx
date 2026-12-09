// Native static design starts beside the accepted Brief without switching away from Studio or Managed Explore.
import { useId, useRef, useState } from 'react'
import type { MissionFrame, NativeStaticDesignPreflight, NativeStaticDesignResource } from '@sophia/contracts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { sameBrief } from './native-design-tab.ts'
import { useNativeDesign } from './useNativeDesign.ts'
import { NativeDesignResult, type DesignReading } from './NativeDesignResult.tsx'
import './native-brief-design.css'

export const NATIVE_STATIC_DESIGN = import.meta.env.VITE_SOPHIA_NATIVE_STATIC_DESIGN === '1'

interface Props {
  projectId: string
  actorId: string
  identity: Identity
  brief: MissionFrame | null
  visible: boolean
}

export function NativeBriefDesign(props: Props) {
  const [open, show] = useState(false)
  const [readingId, read] = useState<string | null>(null)
  const reading = { receiptId: readingId, onChange: read }
  const id = useId()
  const opener = useRef<HTMLButtonElement>(null)
  const at: HeldAt = {
    account: accountOf(props.identity),
    part: 'native-static-design',
    project: JSON.stringify([props.projectId, props.actorId]),
  }
  const scope = { projectId: props.projectId, token: props.identity.token }
  const design = useNativeDesign({ at, scope, brief: props.brief, active: open && props.visible })
  const returnToBrief = (cleared: boolean) => {
    if (!cleared) return
    read(null)
    const next = props.brief
      ? opener.current
      : opener.current?.closest('.side-panel')?.querySelector<HTMLElement>('#side-tab-brief')
    next?.focus({ preventScroll: true })
  }
  if (!props.brief && design.record.kind === 'empty') return null
  return (
    <section className="native-brief-design" aria-label="Native static design">
      <button
        ref={opener}
        type="button"
        className="pill"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => show(!open)}
      >
        {design.record.kind === 'empty' ? 'Design from Brief' : 'Design workspace'}
      </button>
      {open && (
        <div id={id} className="native-design-body">
          <DesignRequest
            {...props}
            at={at}
            design={design}
            onDismiss={() => returnToBrief(design.dismissWithdrawn())}
            onClear={() => returnToBrief(props.visible && design.forget())}
            reading={reading}
          />
        </div>
      )}
    </section>
  )
}

type DesignState = ReturnType<typeof useNativeDesign>

function DesignRequest({
  design,
  onDismiss,
  onClear,
  ...props
}: Props & { at: HeldAt; design: DesignState; onDismiss: () => void; onClear: () => void; reading: DesignReading }) {
  switch (design.record.kind) {
    case 'blocked':
      return <p role="alert">This tab can’t recover a design request. Starting work is held.</p>
    case 'pending':
      return <PendingRequest sending={design.sending} onRetry={design.retry} />
    case 'receipt':
      return design.confirmed ? (
        <NativeDesignResult {...props} receipt={design.confirmed} onClear={onClear} />
      ) : (
        <WaitingReceipt read={design.receipt} onDismiss={design.withdrawn ? onDismiss : undefined} />
      )
    case 'empty':
      return <StartingDesign design={design} brief={props.brief} />
  }
  return null
}

function PendingRequest({ sending, onRetry }: { sending: boolean; onRetry: () => void }) {
  const slow = useSlow(sending)
  const message = sending ? (slow ? SLOW_NOTE : 'Sending the design request…') : 'Not confirmed.'
  return (
    <div role="status">
      <p>{message}</p>
      {!sending && (
        <button type="button" className="pill" onClick={onRetry}>
          Check original request
        </button>
      )}
    </div>
  )
}

function WaitingReceipt({ read, onDismiss }: { read: DesignState['receipt']; onDismiss: (() => void) | undefined }) {
  const slow = useSlow(read.isPending || read.isFetching)
  const message = read.isError
    ? 'The design receipt is unavailable.'
    : slow
      ? SLOW_NOTE
      : 'Checking the design receipt…'
  return (
    <div role="status">
      <p>{message}</p>
      {onDismiss ? (
        <button type="button" className="text-button" onClick={onDismiss}>
          Dismiss unavailable receipt
        </button>
      ) : (
        read.isError && (
          <button type="button" className="text-button" disabled={read.isFetching} onClick={() => void read.refetch()}>
            Check again
          </button>
        )
      )}
    </div>
  )
}

function StartingDesign({ design, brief }: { design: DesignState; brief: MissionFrame | null }) {
  const { notice, terms } = design
  const checking = terms.isPending || terms.isFetching
  const slow = useSlow(checking)
  const message = checking ? (slow ? SLOW_NOTE : 'Checking design resources…') : 'Design resources couldn’t be checked.'
  return (
    <>
      {notice && (
        <p role="alert">
          {notice === 'terms-changed'
            ? 'The design terms changed. Review the current terms before starting.'
            : 'The design request was refused. Check the accepted Brief and current terms.'}
        </p>
      )}
      <DesignTerms
        brief={brief}
        view={terms.isSuccess && !terms.isFetching ? terms.data : null}
        message={message}
        onCheck={() => void terms.refetch()}
        onStart={design.start}
      />
    </>
  )
}

function DesignAllowance({ resource }: { resource: NativeStaticDesignResource }) {
  return (
    <dl className="native-design-meta">
      <div>
        <dt>Resource</dt>
        <dd>{resource.label}</dd>
      </div>
      <div>
        <dt>Payer</dt>
        <dd>{resource.payerLabel}</dd>
      </div>
      <div>
        <dt>Route</dt>
        <dd>{resource.routeId}</dd>
      </div>
      <div>
        <dt>Request cap</dt>
        <dd>
          {resource.currency} {resource.capUsd}
        </dd>
      </div>
    </dl>
  )
}

function DesignTerms(props: {
  brief: MissionFrame | null
  view: NativeStaticDesignPreflight | null
  message: string
  onCheck: () => void
  onStart: (confirmed: string) => void
}) {
  const { brief, view, onStart, onCheck, message } = props
  if (!brief) return <p role="status">A current accepted Brief is required to start a design.</p>
  if (view?.state === 'ready' && sameBrief(brief, view.brief))
    return <ConfirmTerms key={view.termsId} brief={brief} terms={view} onStart={onStart} />
  return (
    <div role="status">
      <p>
        {view?.state === 'unavailable'
          ? 'No qualified design resource is available.'
          : view?.state === 'ready'
            ? 'The accepted Brief changed. Open the Brief again to check the current source.'
            : message}
      </p>
      <button type="button" className="text-button" onClick={onCheck}>
        Check design resources
      </button>
    </div>
  )
}

function ConfirmTerms({
  brief,
  terms,
  onStart,
}: {
  brief: MissionFrame
  terms: Extract<NativeStaticDesignPreflight, { state: 'ready' }>
  onStart: (termsId: string) => void
}) {
  const [selected, select] = useState(false)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (!selected) return
        select(false)
        onStart(terms.termsId)
      }}
    >
      <p className="native-design-brief">
        <strong>Accepted Brief · {brief.revision}</strong>
        <br />
        {brief.statement}
      </p>
      <p className="muted">Saved source · {brief.sha256.slice(0, 12)}</p>
      <DesignAllowance resource={terms.resource} />
      <label className="native-design-confirm">
        <input type="checkbox" checked={selected} onChange={(event) => select(event.target.checked)} />
        Use these design terms
      </label>
      <button type="submit" className="pill primary" disabled={!selected}>
        Start static design
      </button>
    </form>
  )
}
