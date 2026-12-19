import { useId, useRef, useState, type Ref } from 'react'
import type {
  ManagedExploreFeedback,
  NativeInteractiveProgress,
  NativeInteractiveRevisionResource,
} from '@sophia/contracts'
import { usePilot } from '../../app/creative-flow-pilot.ts'
import { routePath } from '../../app/route.ts'
import { linkHash, TASK } from '../resources/link.ts'
import { SavedPreviewFeedback } from './SavedPreviewFeedback.tsx'
import { revisionTermsFailure, useNativeInteractiveRevision } from './useNativeInteractiveRevision.ts'
import { eligibleRelated, NativeInteractiveWorkQuestion } from './NativeInteractiveWorkQuestion.tsx'
import './native-brief-design.css'

type State = ReturnType<typeof useNativeInteractiveRevision>
type Ready = Extract<NonNullable<State['read']['data']>, { kind: 'ready' }>

export type NativeInteractiveRevisionContext = Parameters<typeof useNativeInteractiveRevision>[0] & {
  openVersion: (id: string) => void
}

type Props = NativeInteractiveRevisionContext & {
  saved: readonly ManagedExploreFeedback[]
  recent: ManagedExploreFeedback | undefined
  hasSavedReceipt: (feedback: ManagedExploreFeedback) => boolean
}

const PROGRESS: Record<NativeInteractiveProgress['stage'], string> = {
  queued: 'Revision queued.',
  running: 'Finch B2 is in progress.',
  stopping: 'The revision is stopping.',
  stopped: 'The revision stopped.',
  outcome_unknown: 'Sophia is checking the revision outcome.',
  ended_without_result: 'The revision ended without a preview.',
  draft_ready: 'Checking the retained preview…',
}

function ResourceTerms({ resource }: { resource: NativeInteractiveRevisionResource }) {
  return (
    <dl className="native-design-meta">
      <div>
        <dt>Resource</dt>
        <dd>
          {resource.label} · {resource.provider} / {resource.model}
        </dd>
      </div>
      <div>
        <dt>Payer</dt>
        <dd>{resource.payerLabel}</dd>
      </div>
      <div>
        <dt>Maximum for this revision</dt>
        <dd>
          {resource.currency} {resource.capUsd}
        </dd>
      </div>
    </dl>
  )
}

function ConfirmRevision({
  terms,
  busy,
  available,
  onConfirm,
}: {
  terms: Ready
  busy: boolean
  available: boolean
  onConfirm: () => void
}) {
  const [checked, setChecked] = useState(false)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (checked && available && !busy) onConfirm()
      }}
    >
      <details>
        <summary>Current accepted Brief {terms.request.missionRevision}</summary>
        <blockquote>{terms.brief.statement}</blockquote>
        {terms.brief.purpose && <p>{terms.brief.purpose}</p>}
        {terms.brief.destination && <p>{terms.brief.destination}</p>}
        {terms.brief.origin && <p>{terms.brief.origin}</p>}
      </details>
      <ResourceTerms resource={terms.quote.resource} />
      <label className="native-design-confirm">
        <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
        Use these terms for one revision
      </label>
      <button
        className="pill primary"
        type="submit"
        disabled={!checked || !available}
        aria-disabled={busy || undefined}
      >
        {busy ? 'Checking B1…' : 'Start Finch B2 revision'}
      </button>
    </form>
  )
}

function RevisionStatus({ progress }: Pick<State, 'progress'>) {
  if (progress.isError)
    return (
      <p role="status">
        Revision status is unavailable.{' '}
        <button type="button" className="text-button" onClick={() => void progress.refetch()}>
          Check status
        </button>
      </p>
    )
  return <p role="status">{progress.data ? PROGRESS[progress.data.stage] : 'Checking revision status…'}</p>
}

function HeldRevision({
  pending,
  original,
  recover,
}: {
  pending: Extract<State['tab']['record'], { kind: 'pending' }>
  original: ManagedExploreFeedback | undefined
  recover: () => void
}) {
  return (
    <>
      <p role="status">Not confirmed. Resending the revision request can start the original Finch B2 run.</p>
      <p>Original prototype B1 · Accepted Brief {pending.body.missionRevision}</p>
      {original ? <blockquote>{original.text}</blockquote> : <p>The original saved comment is unavailable.</p>}
      <ResourceTerms resource={pending.quote.resource} />
      <button type="button" className="pill" onClick={recover}>
        Resend original revision
      </button>
    </>
  )
}

function TermsStatus({ text, check }: { text: string; check?: () => void }) {
  return (
    <p role="status">
      {text}
      {check && (
        <>
          {' '}
          <button type="button" className="text-button" onClick={check}>
            Check again
          </button>
        </>
      )}
    </p>
  )
}

function RevisionTerms({ state, proof, enter }: { state: State; proof: Props['proof']; enter: () => void }) {
  const { read, checking } = state
  const terms = read.data
  const check = () => {
    enter()
    if (state.resume) state.resume()
    else void read.refetch()
  }
  if (!proof?.viewId) return <TermsStatus text="Reopen B1 to check the revision terms." />
  if (state.resume) return <TermsStatus text="Check current revision terms for this feedback." check={check} />
  if (read.isFetching) return <TermsStatus text="Checking revision terms…" />
  if (read.isError) return <TermsStatus text={revisionTermsFailure(read.error)} check={check} />
  if (terms?.kind === 'unavailable')
    return <TermsStatus text="Sophia has no revision terms for this feedback." check={check} />
  if (terms?.kind !== 'ready') return null
  return (
    <ConfirmRevision
      key={`${terms.request.feedbackId}:${String(read.dataUpdatedAt)}`}
      terms={terms}
      busy={checking}
      available={state.notice !== 'preview'}
      onConfirm={() => {
        enter()
        state.confirm(terms)
      }}
    />
  )
}

function SelectionReview({
  state,
  props,
  enter,
  back,
}: {
  state: State
  props: Props
  enter: () => void
  back: () => void
}) {
  if (!state.picked) return null
  return (
    <>
      {props.hasSavedReceipt(state.picked) ? (
        <>
          <p>Saved feedback on original prototype B1</p>
          <blockquote>{state.picked.text}</blockquote>
          <RevisionTerms state={state} proof={props.proof} enter={enter} />
        </>
      ) : (
        <TermsStatus text="That saved comment is unavailable. Choose a saved comment on B1 to check terms." />
      )}
      <button type="button" className="text-button" aria-disabled={state.checking || undefined} onClick={back}>
        Back to saved feedback
      </button>
    </>
  )
}

function PreviousRevisions({ state, projectId }: { state: State; projectId: string }) {
  const { record } = state.tab
  if (record.kind !== 'pending' && record.kind !== 'receipt') return null
  if (!record.previous.length) return null
  return (
    <details>
      <summary>Earlier revisions</summary>
      <ol>
        {record.previous.map(({ id, taskId }, index) => (
          <li key={id}>
            <a className="text-button" href={`${routePath({ projectId, view: 'work' })}${linkHash(taskId, TASK)}`}>
              Revision attempt {index + 1}
            </a>
          </li>
        ))}
      </ol>
    </details>
  )
}

function revisionAttemptNumber(record: State['tab']['record'], runId: string): number | undefined {
  if (record.kind !== 'pending' && record.kind !== 'receipt') return undefined
  if (record.kind === 'receipt' && record.id === runId) return record.previous.length + 1
  const index = record.previous.findIndex(({ id }) => id === runId)
  return index < 0 ? undefined : index + 1
}

function RevisionSection({
  state,
  props,
  enter,
  back,
  id,
  heading,
}: {
  state: State
  props: Props
  enter: () => void
  back: () => void
  id: string
  heading: Ref<HTMLHeadingElement>
}) {
  const { child, openVersion, saved } = props
  const { tab, notice } = state
  const { record } = tab
  if (!child && record.kind === 'empty' && !state.picked && !notice) return null
  return (
    <section className="native-interactive-revision" aria-labelledby={id}>
      <h4 id={id} ref={heading} tabIndex={-1}>
        Finch B2 revision
      </h4>
      {child && (
        <div>
          <p role="status">Finch B2 is available.</p>
          <button type="button" className="pill" onClick={() => openVersion(child.id)}>
            Open Finch B2
          </button>
        </div>
      )}
      {notice === 'stale' && (
        <p role="status">The revision terms changed before it started. Check current terms before starting.</p>
      )}
      {notice === 'preview' && <p role="status">Reopen B1 before confirming a revision.</p>}
      <RevisionActivity state={state} child={child} saved={saved} enter={enter} />
      <PreviousRevisions state={state} projectId={props.scope.projectId} />
      {state.canChoose && <SelectionReview state={state} props={props} enter={enter} back={back} />}
      <NativeInteractiveWorkQuestion
        account={props.at.account}
        scope={{ ...props.scope, manifestSha256: props.version.manifestSha256 }}
        proof={props.proof}
        mayAct={props.mayAct}
        related={state.progress.isFetchedAfterMount ? eligibleRelated(state.currentWorkProgress()) : undefined}
        checkRelated={(runId) => eligibleRelated(state.currentWorkProgress())?.runId === runId}
        attemptNumber={(runId) => revisionAttemptNumber(record, runId)}
      />
    </section>
  )
}

function RevisionActivity({
  state,
  child,
  saved,
  enter,
}: {
  state: State
  child: Props['child']
  saved: Props['saved']
  enter: () => void
}) {
  const { record, sending } = state.tab
  if (record.kind === 'blocked')
    return <p role="status">This tab couldn’t keep the original revision request. Starting work is held.</p>
  if (sending) return <p role="status">Sending the revision request…</p>
  if (record.kind === 'pending')
    return (
      <HeldRevision
        pending={record}
        original={saved.find(({ id }) => id === record.body.feedbackId)}
        recover={() => {
          enter()
          state.recover()
        }}
      />
    )
  if (!child && record.kind === 'receipt') return <RevisionStatus progress={state.progress} />
  return null
}

export function NativeInteractiveRevision(props: Props) {
  const mountKey = usePilot()?.prototypeIntent?.mountKey
  return <RevisionReview key={mountKey} {...props} />
}

function RevisionReview(props: Props) {
  const state = useNativeInteractiveRevision(props, props.saved, props.hasSavedReceipt)
  const { saved, recent, version } = props
  const heading = useRef<HTMLHeadingElement>(null)
  const savedHeading = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const label = useId()
  const enter = () => heading.current?.focus()
  return (
    <>
      <SavedPreviewFeedback
        number={version.number}
        items={saved}
        recent={recent}
        heading={savedHeading}
        revision={
          state.canChoose
            ? {
                selectedId: state.picked?.id,
                disabled: (feedback) => !props.proof?.viewId || state.checking || !props.hasSavedReceipt(feedback),
                check: (feedback, button) => {
                  if (!state.pick(feedback)) return
                  opener.current = button
                  requestAnimationFrame(enter)
                },
              }
            : undefined
        }
      />
      <RevisionSection
        state={state}
        props={props}
        enter={enter}
        back={() => {
          if (state.checking) return
          state.close()
          const button = opener.current
          if (button?.getClientRects().length) button.focus()
          else savedHeading.current?.focus()
        }}
        id={label}
        heading={heading}
      />
    </>
  )
}
