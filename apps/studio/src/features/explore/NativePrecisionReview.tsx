import { useQuery } from '@tanstack/react-query'
import type {
  ManagedExplorePrecisionChange,
  ManagedExplorePrecisionDraft,
  ManagedExplorePrecisionSave,
  ManagedExplorePrecisionSelection,
} from '@sophia/contracts'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ApiError } from '../../api/client.ts'
import {
  parsePrecisionSave,
  precisionBaseMatches,
  previewExplorePrecision,
  readExplorePrecisionChange,
  samePrecisionValues,
  saveExplorePrecision,
  selectExplorePrecision,
  validPrecisionSpacing,
  validPrecisionText,
  type ExploreScope,
  type ExploreSessionView,
  type ExploreVersion,
} from '../../api/managed-explore.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import { clearExactHeld, retainExactHeld, type HeldAt } from '../../app/held-in-tab.ts'
import { exploreResultPath } from '../../app/route.ts'
import { useSlow } from '../../app/useSlow.ts'
import { restoreExploreIntent } from './useExploreAdmission.ts'
import { PrecisionSelectionRules } from './PrecisionSelectionRules.tsx'
import {
  discardPrecisionFields,
  keepPrecisionFields,
  restorePrecisionFields,
  type PrecisionFieldValues,
} from './precision-fields-tab.ts'
import type { DisplayedExploreView } from './PrototypePreview.tsx'
import './native-precision-review.css'

interface Address {
  scope: ExploreScope
  account: string
  actorId: string
  session: Pick<ExploreSessionView, 'id' | 'versions'>
  version: ExploreVersion
  onOpenVersion: (id: string) => void
}

interface Props extends Address {
  proof: DisplayedExploreView | null
  reopenPreview: () => void
  refused: boolean
  ready: boolean
  mayUsePreview: () => boolean
  mayUseWorkspace: () => boolean
  refreshSession: () => void
  children: ReactNode
  review: ReactNode
}

function precisionAt({ account, actorId, scope, session, version }: Address): HeldAt {
  return {
    account,
    part: 'managed-explore',
    project: scope.projectId,
    path: ['precision-edit', actorId, session.id, version.id, version.manifestSha256, version.entrySha256],
  }
}

function usePrecisionSave(props: Props) {
  const { scope, session, version, refreshSession } = props
  const at = precisionAt(props)
  const [resumed] = useState(() => {
    const held = restoreExploreIntent(at, parsePrecisionSave)
    return held && precisionBaseMatches(held.args.patch.base, version) ? held : null
  })
  const [storageIssue, setStorageIssue] = useState<'occupied' | 'unavailable' | null>(null)
  const admission = useAdmission(
    async (key, body: ManagedExplorePrecisionSave) => {
      const settle = () => {
        if (clearExactHeld(at, { key, args: body })) refreshSession()
      }
      try {
        const receipt = await saveExplorePrecision(scope, session.id, key, body)
        discardPrecisionFields(at, body.patch.base, body.patch.after)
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
  return { ...admission, storageIssue }
}

// Apply the retained preview's resource policy before parsing any draft markup. This opaque frame
// has no served-view proof and never participates in feedback or approval.
const draftPolicy =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'\">"

function DraftFrame({ draft, onLoad }: { draft: ManagedExplorePrecisionDraft; onLoad: () => void }) {
  // The leading meta establishes the policy in the document head before any source element.
  const source = `<!doctype html>${draftPolicy}${draft.html.replace(/^\s*<!doctype html>\s*/iu, '')}`
  return (
    <iframe
      className="managed-prototype-frame"
      srcDoc={source}
      title="Interactive prototype, B3 draft"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      allow="camera 'none'; microphone 'none'; display-capture 'none'; geolocation 'none'; payment 'none'; clipboard-read 'none'; clipboard-write 'none'"
      onLoad={onLoad}
    />
  )
}

function SourceIdentity({ base, entrySha256 }: Pick<ManagedExplorePrecisionChange, 'base'> & { entrySha256?: string }) {
  return (
    <details className="precision-source">
      <summary>Source identity</summary>
      <dl>
        <dt>Component</dt>
        <dd>
          <code>{base.componentId}</code>
        </dd>
        <dt>Mapping</dt>
        <dd>
          <code>{base.mappingRevision}</code>
        </dd>
        {base.mappingSha256 && (
          <>
            <dt>B2 property map SHA-256</dt>
            <dd>
              <code>{base.mappingSha256}</code>
            </dd>
          </>
        )}
        <dt>B2 version</dt>
        <dd>
          <code>{base.versionId}</code>
        </dd>
        <dt>B2 package SHA-256</dt>
        <dd>
          <code>{base.packageSha256}</code>
        </dd>
        <dt>B2 entry SHA-256</dt>
        <dd>
          <code>{base.entrySha256}</code>
        </dd>
        <dt>B2 manifest SHA-256</dt>
        <dd>
          <code>{base.manifestSha256}</code>
        </dd>
        {entrySha256 && (
          <>
            <dt>B3 entry SHA-256</dt>
            <dd>
              <code>{entrySha256}</code>
            </dd>
          </>
        )}
      </dl>
    </details>
  )
}

function PrecisionDiff({ change, saved = false }: { change: ManagedExplorePrecisionChange; saved?: boolean }) {
  return (
    <dl className="precision-diff" aria-label="Explanation label comparison">
      <div>
        <dt>Before · B2</dt>
        <dd>{change.before.text}</dd>
        <dd>{change.before.spacingPx} px</dd>
      </div>
      <div>
        <dt>{saved ? 'After · B3' : 'After · B3 draft'}</dt>
        <dd>{change.after.text}</dd>
        <dd>{change.after.spacingPx} px</dd>
      </div>
    </dl>
  )
}

interface FieldsProps {
  focus: React.RefObject<HTMLHeadingElement | null>
  initial: ManagedExplorePrecisionSelection
  at: HeldAt
  hidden: boolean
  busy: boolean
  allowed: boolean
  addressConfirmed: boolean
  onPreview: (after: ManagedExplorePrecisionSelection['before']) => void
  onDiscard: () => void
}

function PrecisionFieldErrors({
  id,
  textValid,
  spacingValid,
}: {
  id: string
  textValid: boolean
  spacingValid: boolean
}) {
  return (
    <>
      {!textValid && (
        <p className="form-error precision-field-error" id={id + '-text'}>
          Enter one line of 1–120 characters.
        </p>
      )}
      {!spacingValid && (
        <p className="form-error precision-field-error" id={id + '-spacing'}>
          Enter a whole number from 0 to 64.
        </p>
      )}
    </>
  )
}

function PrecisionFieldActions({
  canPreview,
  busy,
  addressConfirmed,
  onDiscard,
}: Pick<FieldsProps, 'busy' | 'addressConfirmed' | 'onDiscard'> & { canPreview: boolean }) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // The confirmation replaces the refresh button. Keep keyboard users at the next action.
    if (addressConfirmed && document.activeElement === document.body) button.current?.focus()
  }, [addressConfirmed])
  return (
    <div className="precision-actions">
      <button ref={button} className="pill" type="submit" disabled={!canPreview}>
        {busy ? 'Preparing preview…' : 'Preview changes'}
      </button>
      <button className="text-button" type="button" onClick={onDiscard}>
        Discard draft
      </button>
    </div>
  )
}

function usePrecisionInputs(at: HeldAt, selection: ManagedExplorePrecisionSelection) {
  const [values, setValues] = useState(() => restorePrecisionFields(at, selection))
  const update = (next: PrecisionFieldValues) => {
    setValues(next)
    keepPrecisionFields(at, selection, next)
  }
  return { ...values, update }
}

function PrecisionFields(props: FieldsProps) {
  const { focus, initial, hidden, busy, allowed, addressConfirmed, onPreview, onDiscard } = props
  const id = useId()
  const { text: label, spacing, update } = usePrecisionInputs(props.at, initial)
  const spacingPx = spacing === '' ? NaN : Number(spacing)
  const textValid = validPrecisionText(label)
  const spacingValid = validPrecisionSpacing(spacingPx)
  const after = { text: label, spacingPx }
  const canPreview =
    allowed && !hidden && !busy && textValid && spacingValid && !samePrecisionValues(after, initial.before)
  return (
    <section className="precision-panel" aria-labelledby={id} hidden={hidden}>
      <h4 id={id} ref={focus} tabIndex={-1}>
        Editing B3 draft from B2
      </h4>
      <p className="muted">Explanation label · Existing role and assignment rules stay in place.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (canPreview) onPreview(after)
        }}
      >
        <label>
          Label text
          <input
            type="text"
            value={label}
            disabled={busy}
            aria-invalid={!textValid}
            aria-describedby={textValid ? undefined : id + '-text'}
            onChange={(event) => update({ text: event.currentTarget.value, spacing })}
          />
        </label>
        <label>
          Spacing below label (px)
          <input
            type="number"
            min={0}
            max={64}
            value={spacing}
            disabled={busy}
            aria-invalid={!spacingValid}
            aria-describedby={spacingValid ? undefined : id + '-spacing'}
            onChange={(event) => update({ text: label, spacing: event.currentTarget.value })}
          />
        </label>
        <PrecisionFieldErrors {...{ id, textValid, spacingValid }} />
        <PrecisionFieldActions {...{ canPreview, busy, addressConfirmed, onDiscard }} />
      </form>
      <SourceIdentity base={initial.base} />
    </section>
  )
}

function usePrecisionDraft(
  { scope, session, refreshSession }: Props,
  selected: ManagedExplorePrecisionSelection | null,
  allowed: () => boolean,
) {
  const [draft, setDraft] = useState<ManagedExplorePrecisionDraft | null>(null)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const request = useRef<AbortController | null>(null)
  const cancel = () => {
    request.current?.abort()
    request.current = null
  }
  useEffect(() => cancel, [])
  const reset = () => {
    cancel()
    setPending(false)
    setFailed(false)
    setDraft(null)
  }
  const preview = async (after: ManagedExplorePrecisionSelection['before']) => {
    if (!selected || !allowed() || request.current) return
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setFailed(false)
    setDraft(null)
    try {
      const response = await previewExplorePrecision(scope, session.id, selected, after, controller.signal)
      if (!controller.signal.aborted && allowed()) setDraft(response)
    } catch (error: unknown) {
      if (!controller.signal.aborted) {
        setFailed(true)
        if (error instanceof ApiError && error.status === 409) refreshSession()
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        setPending(false)
      }
    }
  }
  return { draft, pending, failed, preview, reset }
}

type PrecisionSave = ReturnType<typeof usePrecisionSave>

const staleSave = (save: PrecisionSave) =>
  save.state.status === 'rejected' && save.state.error.code === 'stale_revision'

function saveMessage(save: PrecisionSave, slow: boolean, newer: ExploreVersion | undefined) {
  if (save.storageIssue === 'occupied') return 'A save is already held in this tab. Reload B2 to recover it.'
  if (save.storageIssue === 'unavailable') return 'Allow browser storage to save B3 and recover an interrupted save.'
  const { state } = save
  if (state.status === 'sending') return slow ? 'Still waiting for the B3 save receipt.' : 'Saving B3…'
  if (state.status === 'unknown') return 'B3 save awaiting confirmation. Retry to check the original save.'
  if (state.status === 'done') return 'B3 saved.'
  if (state.status === 'rejected' && !staleSave(save))
    return 'This save was refused. Check your access before saving again.'
  if (newer) {
    const latest = `v${String(newer.number)} is now the latest. Your draft is still based on B2.`
    return state.status === 'rejected' ? `This save was rejected. ${latest}` : latest
  }
  if (staleSave(save)) return 'The save was rejected. Refresh versions to check for a newer version.'
  return ''
}

function PrecisionReceipt({ save, props }: { save: ReturnType<typeof usePrecisionSave>; props: Props }) {
  const { state } = save
  if (state.status !== 'done') return null
  const { result } = state
  const target = props.session.versions.find(
    (item) =>
      item.id === result.versionId &&
      item.parentVersionId === result.parentVersionId &&
      item.number === result.lineageRevision &&
      item.entrySha256 === result.entrySha256 &&
      item.manifestSha256 === result.manifestSha256,
  )
  return target ? (
    <button className="pill primary" type="button" onClick={() => props.onOpenVersion(target.id)}>
      Open saved B3
    </button>
  ) : (
    <button className="pill" type="button" onClick={props.refreshSession}>
      Refresh versions
    </button>
  )
}

function useSelection({ scope, account, actorId, session, version }: Address, enabled: boolean) {
  return useQuery({
    queryKey: [
      'explore-precision-selection',
      account,
      scope.projectId,
      actorId,
      session.id,
      version.id,
      version.entrySha256,
      version.manifestSha256,
    ],
    queryFn: ({ signal }) => selectExplorePrecision(scope, session.id, version, signal),
    enabled,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  })
}

function usePrecisionDispatch(
  save: ReturnType<typeof usePrecisionSave>,
  maySend: () => boolean,
  draft: ManagedExplorePrecisionDraft | null,
) {
  const dispatching = useRef(false)
  return async () => {
    if (!maySend() || dispatching.current) return
    dispatching.current = true
    try {
      if (save.state.status === 'unknown') await save.retry()
      else if (draft) {
        await save.submit({
          patch: { base: draft.base, after: draft.after },
          previewEntrySha256: draft.entrySha256,
          confirmed: true,
        })
      }
    } finally {
      dispatching.current = false
    }
  }
}

const addressRefreshMessage = {
  checking: 'Checking the edit address…',
  confirmed: 'Edit address confirmed. Choose Preview changes to continue.',
  failed: 'The edit address couldn’t be refreshed. Your draft is still here.',
  changed: 'The edit address changed. Your draft still uses the original address.',
}

function useEditAddress(props: Props, canCreate: boolean, locked: boolean) {
  const [selection, setSelected] = useState<{ value: ManagedExplorePrecisionSelection; revision: string } | null>(null)
  const selected = selection?.value ?? null
  const [outcome, setOutcome] = useState<keyof typeof addressRefreshMessage | null>(null)
  const generation = useRef(0)
  const { data, isFetching, refetch } = useSelection(props, canCreate && !locked && !selected)
  const mayUse = () => props.mayUseWorkspace() && props.mayUsePreview()
  const resetRefresh = () => {
    generation.current += 1
    setOutcome(null)
  }
  const select = (next: ManagedExplorePrecisionSelection | null) => {
    if (!next && selected) discardPrecisionFields(precisionAt(props), selected.base)
    resetRefresh()
    setSelected(next ? { value: next, revision: crypto.randomUUID() } : null)
  }
  const refresh = async () => {
    if (!selected || !canCreate || isFetching || !mayUse()) return
    const attempt = ++generation.current
    setOutcome('checking')
    const read = await refetch({ cancelRefetch: false })
    if (generation.current !== attempt) return
    if (!read.isSuccess || !mayUse()) {
      setOutcome('failed')
      return
    }
    // Both selections were normalized by the address reader. Keep the original one in the editor.
    setOutcome(JSON.stringify(read.data) === JSON.stringify(selected) ? 'confirmed' : 'changed')
  }
  const canPreview = canCreate && !isFetching && outcome !== 'changed'
  const confirmed = canCreate && outcome === 'confirmed'
  return {
    data,
    selected,
    select,
    isFetching,
    outcome,
    resetRefresh,
    refresh,
    canPreview,
    confirmed,
    selectionRevision: selection?.revision,
  }
}

function latestVersionAfter(versions: ExploreSessionView['versions'], number: number) {
  return versions.reduce<ExploreVersion | undefined>(
    (latest, item) => (item.number > (latest?.number ?? number) ? item : latest),
    undefined,
  )
}

function usePrecisionEditor(props: Props) {
  const [showAfter, setShowAfter] = useState(true)
  const [rendered, setRendered] = useState<ManagedExplorePrecisionDraft | null>(null)
  const target = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const comparison = useRef<HTMLHeadingElement>(null)
  const save = usePrecisionSave(props)
  const locked = save.state.status === 'sending' || save.state.status === 'unknown'
  const saved = save.state.status === 'done'
  const next = latestVersionAfter(props.session.versions, props.version.number)
  const available = props.ready && !!props.proof?.viewId && !props.refused
  const mayAct = () => props.mayUsePreview() && props.mayUseWorkspace()
  const canCreate = available && next === undefined && !staleSave(save)
  const { data: selection, selected, select, ...address } = useEditAddress(props, canCreate, locked || saved)
  const draftState = usePrecisionDraft(props, selected, mayAct)
  const { draft } = draftState
  const draftReady = rendered === draft && draft !== null
  const pressSave = usePrecisionDispatch(save, () => available && mayAct(), canCreate && draftReady ? draft : null)

  useEffect(() => {
    if (draft) comparison.current?.focus()
    else if (selected) heading.current?.focus()
  }, [selected, draft])

  const reset = () => {
    draftState.reset()
    save.reset()
    setRendered(null)
  }
  const discard = () => {
    reset()
    select(null)
    target.current?.focus({ preventScroll: true })
  }
  return {
    selection,
    address,
    selected,
    select,
    target,
    heading,
    comparison,
    draftState,
    draft,
    draftReady,
    showAfter,
    setShowAfter,
    setRendered,
    pressSave,
    save,
    locked,
    saved,
    available,
    canCreate,
    next,
    mayAct,
    discard,
    editProperties: reset,
  }
}

type Editor = ReturnType<typeof usePrecisionEditor>

function PrecisionSelector({ editor }: { editor: Editor }) {
  const { selection, selected, locked, saved, canCreate, draft } = editor
  if (!selection || saved || (!selected && (locked || !canCreate))) return null
  return (
    <div className="precision-select">
      <button
        ref={editor.target}
        className="pill precision-target"
        type="button"
        aria-pressed={selected !== null}
        disabled={!editor.available}
        onClick={() => {
          if (draft) editor.comparison.current?.focus()
          else if (selected) editor.heading.current?.focus()
          else if (editor.mayAct()) editor.select(selection)
        }}
      >
        <span>Explanation label</span>
        <span>{selected ? 'Selected · B2' : 'Select on B2'}</span>
      </button>
    </div>
  )
}

function DraftActions({ editor }: { editor: Editor }) {
  if (editor.locked || editor.saved) return null
  return (
    <>
      <div className="precision-actions">
        <button
          type="button"
          className="pill primary"
          disabled={!editor.canCreate || !editor.draftReady}
          onClick={() => void editor.pressSave()}
        >
          Save as B3
        </button>
        <button type="button" className="text-button" disabled={!editor.canCreate} onClick={editor.editProperties}>
          Edit properties
        </button>
        <button type="button" className="text-button" onClick={editor.discard}>
          Discard draft
        </button>
      </div>
      <p className="muted">Saving creates a new version with its own approval.</p>
    </>
  )
}

function DraftComparison({ editor, draft }: { editor: Editor; draft: ManagedExplorePrecisionDraft }) {
  const { saved, showAfter, setShowAfter } = editor
  return (
    <section className="precision-panel precision-comparison" aria-label="Compare B2 and B3">
      <h4 ref={editor.comparison} tabIndex={-1}>
        {saved ? 'B3 saved from B2' : 'Editing B3 draft from B2'}
      </h4>
      <PrecisionDiff change={draft} saved={saved} />
      {!saved && (
        <div className="precision-actions" role="group" aria-label="Prototype view">
          <button type="button" className="pill" aria-pressed={!showAfter} onClick={() => setShowAfter(false)}>
            View B2 before
          </button>
          <button type="button" className="pill" aria-pressed={showAfter} onClick={() => setShowAfter(true)}>
            View B3 draft
          </button>
        </div>
      )}
      <SourceIdentity base={draft.base} entrySha256={draft.entrySha256} />
      <DraftActions editor={editor} />
    </section>
  )
}

function HeldPrecisionSave({ body, onDiscard }: { body: ManagedExplorePrecisionSave; onDiscard?: () => void }) {
  return (
    <div className="precision-panel">
      <h4>{onDiscard ? 'B3 draft from B2' : 'B3 from B2 · Pending save'}</h4>
      <p>
        Explanation label · {body.patch.after.text} · {body.patch.after.spacingPx} px
      </p>
      <SourceIdentity base={body.patch.base} entrySha256={body.previewEntrySha256} />
      {onDiscard && (
        <button type="button" className="text-button" onClick={onDiscard}>
          Discard draft
        </button>
      )}
    </div>
  )
}

function OpenNewerVersion({ props, version }: { props: Props; version: ExploreVersion }) {
  const href = exploreResultPath({
    projectId: props.scope.projectId,
    sessionId: props.session.id,
    versionId: version.id,
  })
  return (
    <a className="pill" href={href} target="_blank" rel="noopener noreferrer">
      Open v{version.number} in a new tab
    </a>
  )
}

function PrecisionSaveStatus({ editor, props }: { editor: Editor; props: Props }) {
  const { save, next, selected, locked, saved } = editor
  const { state } = save
  const progress = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // A user-triggered save removes its button. Keep the next Tab near the outcome unless the user moved elsewhere.
    if (state.status === 'sending' && document.activeElement === document.body) {
      progress.current?.focus({ preventScroll: true })
    }
  }, [state.status])
  const slow = useSlow(state.status === 'sending')
  const hasDraft = selected !== null || state.status === 'rejected'
  const newer = hasDraft && !locked && !saved ? next : undefined
  const status = saveMessage(save, slow, newer)
  if (!status) return null
  return (
    <div ref={progress} className="precision-notice" tabIndex={-1}>
      <p role="status">{status}</p>
      {state.status === 'unknown' && (
        <button className="pill" type="button" disabled={!editor.available} onClick={() => void editor.pressSave()}>
          Retry same save
        </button>
      )}
      <PrecisionReceipt save={save} props={props} />
      {newer && <OpenNewerVersion props={props} version={newer} />}
      {!newer && staleSave(save) && (
        <button className="pill" type="button" onClick={props.refreshSession}>
          Refresh versions
        </button>
      )}
    </div>
  )
}

function PrecisionPreviewNotice({ editor }: { editor: Editor }) {
  if (!editor.draftState.failed) return null
  const { canCreate, address } = editor
  const outcome = canCreate ? address.outcome : null
  return (
    <div className="precision-notice">
      <p role="status">{outcome ? addressRefreshMessage[outcome] : 'The draft preview couldn’t be verified.'}</p>
      {canCreate && outcome !== 'confirmed' && (
        <button type="button" className="pill" disabled={address.isFetching} onClick={() => void address.refresh()}>
          Refresh edit address
        </button>
      )}
    </div>
  )
}

function PrecisionControls({ editor, props }: { editor: Editor; props: Props }) {
  const { selected, draft, draftState, locked, saved, save } = editor
  const { state } = save
  const held =
    state.status === 'sending' || state.status === 'unknown' || state.status === 'rejected' ? state.args : null
  return (
    <div>
      <PrecisionSelector editor={editor} />
      {selected && (
        <PrecisionFields
          focus={editor.heading}
          initial={selected}
          at={precisionAt(props)}
          hidden={saved || locked || draft !== null}
          busy={draftState.pending}
          allowed={editor.address.canPreview}
          addressConfirmed={editor.address.confirmed}
          onPreview={(change) => {
            editor.address.resetRefresh()
            editor.setShowAfter(true)
            void draftState.preview(change)
          }}
          onDiscard={editor.discard}
        />
      )}
      <PrecisionPreviewNotice editor={editor} />
      {draft && <DraftComparison editor={editor} draft={draft} />}
      {!draft && held && (
        <HeldPrecisionSave body={held} {...(state.status === 'rejected' ? { onDiscard: editor.discard } : {})} />
      )}
      <PrecisionSaveStatus editor={editor} props={props} />
    </div>
  )
}

function EditorRules({ props, editor, after }: { props: Props; editor: Editor; after: boolean }) {
  const { selected, address } = editor
  const { proof, scope, session, actorId, account, reopenPreview } = props
  const selectionRevision = address.selectionRevision
  if (!selected || !selectionRevision || !proof?.viewId) return null
  return (
    <PrecisionSelectionRules
      key={JSON.stringify([
        account,
        actorId,
        scope.projectId,
        session.id,
        selected.base.versionId,
        selectionRevision,
        proof.viewId,
      ])}
      scope={scope}
      actorId={actorId}
      sessionId={session.id}
      selection={selected}
      selectionRevision={selectionRevision}
      viewId={proof.viewId}
      check={proof.check}
      showingBase={!after}
      ready={editor.available}
      mayUse={editor.mayAct}
      reopen={() => {
        const heading = editor.draft ? editor.comparison : editor.heading
        heading.current?.focus({ preventScroll: true })
        reopenPreview()
      }}
    />
  )
}

export function NativePrecisionReview(props: Props) {
  const editor = usePrecisionEditor(props)
  const draft = editor.saved || props.refused ? null : editor.draft
  const after = draft !== null && editor.showAfter
  return (
    <>
      {!props.refused && <PrecisionControls editor={editor} props={props} />}
      {!props.refused && <EditorRules props={props} editor={editor} after={after} />}
      <div hidden={after}>{props.children}</div>
      {draft && (
        <div hidden={!after}>
          <DraftFrame key={draft.entrySha256} draft={draft} onLoad={() => editor.setRendered(draft)} />
        </div>
      )}
      <div hidden={after}>{props.review}</div>
    </>
  )
}

function UnavailableComparison({ version, onRefetch }: { version: ExploreVersion; onRefetch: () => void }) {
  return (
    <div className="precision-panel precision-retained">
      <p role="status">The source comparison for v{version.number} is unavailable.</p>
      <button className="text-button" type="button" onClick={onRefetch}>
        Check again
      </button>
      <details className="precision-source">
        <summary>Version identity</summary>
        <dl>
          <dt>Version</dt>
          <dd>
            <code>{version.id}</code>
          </dd>
          <dt>Entry SHA-256</dt>
          <dd>
            <code>{version.entrySha256}</code>
          </dd>
        </dl>
      </details>
    </div>
  )
}

export function RetainedPrecisionComparison({
  scope,
  account,
  actorId,
  session,
  version,
  parent,
  approved,
  onOpenVersion,
}: Address & {
  parent: ExploreVersion
  approved: boolean
}) {
  const read = useQuery({
    queryKey: [
      'explore-precision-change',
      account,
      scope.projectId,
      actorId,
      session.id,
      version.id,
      version.manifestSha256,
    ],
    queryFn: ({ signal }) => readExplorePrecisionChange(scope, session.id, version, parent, signal),
    retry: false,
    gcTime: 0,
  })
  if (read.isError) return <UnavailableComparison version={version} onRefetch={() => void read.refetch()} />
  if (!read.data) return null
  return (
    <section className="precision-panel precision-retained" aria-label="Saved B3 comparison">
      <h4>Saved B3 from B2</h4>
      <p className="muted">{approved ? 'B3 approved' : 'B3 awaiting approval'}</p>
      <PrecisionDiff change={read.data} saved />
      <button className="pill" type="button" onClick={() => onOpenVersion(parent.id)}>
        Open B2 before
      </button>
      <SourceIdentity base={read.data.base} entrySha256={read.data.entrySha256} />
    </section>
  )
}
