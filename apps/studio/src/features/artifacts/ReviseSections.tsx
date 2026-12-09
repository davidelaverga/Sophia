// A report's revision sheet opens on the exact version on screen, whatever format is displayed. Designed sections
// come from checked HTML. A version with only checked report text supports an inspection draft using its headings.
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ArtifactRendition, ArtifactVersion, Membership } from '@sophia/contracts'
import { Button, Icon, ReadNote } from '@sophia/ui'
import type { Identity } from '../../app/dev-identity.ts'
import { ShortcutScope } from '../../app/shortcuts.ts'
import { Sheet } from '../../app/Sheet.tsx'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { canInvite, useMembership } from '../access/useAccess.ts'
import { HashMismatch } from './download.ts'
import type { ParsedReport } from './markdown.ts'
import { reportSections } from './page-index.ts'
import { pageSections, type PageSection } from './page-sections.ts'
import { useReportHtml } from './report-html.ts'
import type { Revision } from './revision-tab.ts'
import { currentTaskRead, taskFenced, useTaskAuthority } from './task-detail-read.ts'
import {
  exactAdmission,
  RevisionAdmissionContext,
  revisionStatus,
  useRevisionDraft,
  type BlockedRevision,
  type RevisionAdmission,
  type RevisionControls,
  type RevisionTaskStatus,
} from './revision-draft.ts'

import {
  markdownScope,
  MOST_CHARACTERS,
  MOST_SECTIONS,
  selectSections,
  selectedIds,
  type RevisionScope,
  type RevisionVersion,
} from './revision-target.ts'

interface Props {
  version: ArtifactVersion
  identity: Identity
  current: boolean | null
  page: ArtifactRendition | undefined
  report: ParsedReport | null
  reportFailed: boolean
}

export function ReviseSections(props: Props) {
  const { projectId } = props.version
  const member = useMembership(projectId, props.identity.name, props.identity.token)
  if (!member.data || member.isError || !canInvite(member.data)) return null
  return <RevisionForMember key={member.data.actorId} {...props} member={member.data} />
}

function revisionVersion(version: ArtifactVersion): RevisionVersion {
  return {
    projectId: version.projectId,
    artifactId: version.artifactId,
    versionId: version.id,
    title: version.title ?? 'Report',
    ...(version.versionNumber === undefined ? {} : { versionNumber: version.versionNumber }),
  }
}

function useRevisionScope(props: Props, open: boolean) {
  const { identity, page, report, version, reportFailed } = props
  const html = useReportHtml(identity, version.artifactId, page, open)
  const htmlText = html.isError ? undefined : html.data?.text
  const scope = useMemo<RevisionScope | null>(() => {
    if (page) return htmlText === undefined ? null : { kind: 'designed_html', sections: pageSections(htmlText) }
    return report && !reportFailed ? markdownScope(reportSections(report.blocks)) : null
  }, [page, htmlText, report, reportFailed])
  const error = page ? html.isError : reportFailed
  return {
    scope,
    error,
    retry: page ? () => void html.refetch() : undefined,
    mismatch: html.error instanceof HashMismatch,
  }
}

type ScopeRead = ReturnType<typeof useRevisionScope>

function blockRevision(
  page: ArtifactRendition | undefined,
  current: boolean | null,
  admission: RevisionAdmission | null,
) {
  if (!page) return 'report'
  if (current === false) return 'retained'
  return current && admission ? null : 'unverified'
}

function RevisionForMember(props: Props & { member: Membership }) {
  const [open, setOpen] = useState(false)
  const inSight = useContext(ShortcutScope)
  const visible = open && inSight
  // A project kept for a live call may go out of sight without being unmounted; a portal must go with it.
  if (open && !inSight) setOpen(false)
  const owner = useMemo(
    () => ({ version: revisionVersion(props.version), actorId: props.member.actorId, identity: props.identity }),
    [props.version, props.member.actorId, props.identity],
  )
  const { version } = owner
  const evidence = useContext(RevisionAdmissionContext)
  const admission = props.current ? exactAdmission(owner, evidence) : null
  const source = useRevisionScope(props, visible)
  const blocked = blockRevision(props.page, props.current, admission)
  const draft = useRevisionDraft({ owner, scope: source.scope, blocked, visible })
  const status = revisionStatus(draft.revision)
  return (
    <div className="report-revise">
      <Button kind="ghost" size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="sophia" />
        Revise with Sophia…
      </Button>
      {!visible && status && (
        <span className="report-revise-note" role="status">
          {status}
        </span>
      )}
      {visible &&
        createPortal(
          <ReviseSheet {...{ version, admission, source, blocked, draft }} onClose={() => setOpen(false)} />,
          document.body,
        )}
    </div>
  )
}

const BLOCK_WORDS: Record<BlockedRevision, string> = {
  report:
    'Draft against this version’s report sections. Sending requires the current designed HTML version and a qualified resource.',
  retained: 'Sophia can revise only the current designed version. This draft stays with the version shown here.',
  unverified: 'Sending is unavailable until Sophia can verify the payer, spending cap and how it is enforced.',
}

function Funding({ admission, blocked }: { admission: RevisionAdmission | null; blocked: BlockedRevision | null }) {
  return (
    <div className="revise-funding">
      <dl aria-label="Revision funding">
        <div>
          <dt>Payer</dt>
          <dd>{admission?.payer ?? 'Unverified'}</dd>
        </div>
        <div>
          <dt>Spending cap</dt>
          <dd>{admission?.cap ?? 'Unverified'}</dd>
        </div>
        <div>
          <dt>Cap enforcement</dt>
          <dd>{admission?.enforcement ?? 'Unverified'}</dd>
        </div>
      </dl>
      {blocked && <p id="revise-unavailable">{BLOCK_WORDS[blocked]}</p>}
    </div>
  )
}

interface SheetProps {
  version: RevisionVersion
  source: ScopeRead
  draft: RevisionControls
  admission: RevisionAdmission | null
  blocked: BlockedRevision | null
  onClose: () => void
}

function ReviseSheet({ version, source, draft, admission, blocked, onClose }: SheetProps) {
  return (
    <Sheet id="revise-report-title" title="Revise with Sophia" onClose={onClose}>
      <form
        className="sheet-form revise-form"
        onSubmit={(event) => {
          event.preventDefault()
          void draft.ask()
        }}
      >
        <div className="revise-target">
          <h3>{version.title}</h3>
          <p>
            {version.versionNumber === undefined
              ? `Version ID ${version.versionId}`
              : `Version ${String(version.versionNumber)}`}
          </p>
        </div>
        <DraftFields source={source} draft={draft} />
        {showsSending(draft.revision) && <Funding admission={admission} blocked={blocked} />}
        <ReviseActs projectId={version.projectId} blocked={blocked} draft={draft} onClose={onClose} />
      </form>
    </Sheet>
  )
}

function SectionRead({ scope, error, retry, mismatch }: ScopeRead) {
  if (error)
    return (
      <p role="alert" className="revise-section-note">
        {mismatch
          ? 'The designed page did not match its saved version.'
          : 'The sections for this version couldn’t be loaded.'}{' '}
        {retry && (
          <button className="text-button" type="button" onClick={retry}>
            Try again
          </button>
        )}
      </p>
    )
  if (!scope) return <ReadNote>Reading this version’s sections…</ReadNote>
  return <p className="revise-section-note">This version has no named sections to select.</p>
}

function draftFieldsOf(revision: Revision) {
  const body = 'body' in revision ? revision.body : undefined
  if (heldReference(revision) || (revision.state === 'answered' && !body)) return null
  if (revision.state === 'draft') {
    return { instruction: revision.instruction, ids: selectedIds(revision.selection), held: false }
  }
  return { instruction: body?.instruction ?? '', ids: body?.sections ?? [], held: true }
}

function DraftFields({ source, draft }: { source: ScopeRead; draft: RevisionControls }) {
  const { revision, edit, restoring } = draft
  const fields = draftFieldsOf(revision)
  if (!fields) return null
  if (restoring && source.scope) return <ReadNote>Checking this tab for a saved revision…</ReadNote>
  const { instruction, ids } = fields
  const held = fields.held || restoring
  const sections = source.scope?.sections ?? []
  const chosen = new Set(ids)
  const toggle = (id: string, on: boolean) =>
    edit((was) => ({
      state: 'draft',
      selection: selectSections(source.scope, on ? [...chosen, id] : [...chosen].filter((selected) => selected !== id)),
      instruction: was.instruction,
    }))
  return (
    <>
      {sections.length > 0 ? (
        <SectionChoice {...{ sections, chosen, toggle, held }} reportOnly={source.scope?.kind === 'markdown'} />
      ) : (
        <SectionRead {...source} />
      )}
      <label className="field-label" htmlFor="revise-instruction">
        What to change
      </label>
      <div className="field revise-words">
        <textarea
          id="revise-instruction"
          rows={4}
          maxLength={MOST_CHARACTERS}
          value={instruction}
          readOnly={held}
          onChange={(event) =>
            edit((was) => ({
              state: 'draft',
              selection: selectSections(source.scope, selectedIds(was.selection)),
              instruction: event.target.value,
            }))
          }
        />
      </div>
    </>
  )
}

const STORAGE_WORDS = {
  ready: '',
  page: 'This tab couldn’t update its saved revision. Sending is unavailable.',
  blocked: 'This tab couldn’t read its saved revision. Changes stay on this page and sending is unavailable.',
}

function ReviseActs({
  projectId,
  blocked,
  draft,
  onClose,
}: Pick<SheetProps, 'blocked' | 'draft' | 'onClose'> & { projectId: string }) {
  const { revision } = draft
  const slow = useSlow(revision.state === 'sending')
  const close = useRef<HTMLButtonElement>(null)
  const showsSubmit = showsSending(revision)
  useEffect(() => {
    if (!showsSubmit && document.activeElement === document.body) close.current?.focus()
  }, [showsSubmit])
  const status = revision.state === 'sending' && slow ? SLOW_NOTE : revisionStatus(revision)
  const storageProblem = STORAGE_WORDS[draft.storage ?? 'ready']
  const canDiscard = revision.state === 'draft' && !draft.restoring
  const dismiss = () => {
    if (!canDiscard || draft.discard()) onClose()
  }
  return (
    <>
      <p className="sheet-status" role="status">
        {status}
      </p>
      {storageProblem && (
        <p className="revise-section-note" role="alert" id="revise-recovery">
          {storageProblem}
        </p>
      )}
      {revision.state === 'draft' && revision.refusal && <p role="alert">{revision.refusal}</p>}
      <RevisionCorrelation projectId={projectId} draft={draft} />
      <div className="rename-acts">
        <Button kind="ghost" ref={close} onClick={dismiss}>
          {canDiscard ? 'Discard draft' : 'Close'}
        </Button>
        {showsSubmit && <RevisionSubmit draft={draft} describedBy={submitDescription(storageProblem, blocked)} />}
      </div>
    </>
  )
}

function heldReference(revision: Revision): boolean {
  return revision.state === 'reference' || revision.state === 'expired'
}

function showsSending(revision: Revision): boolean {
  return revision.state !== 'answered' && !heldReference(revision)
}

function RevisionCorrelation({ projectId, draft }: { projectId: string; draft: RevisionControls }) {
  const { revision } = draft
  if (revision.state === 'reference') {
    return (
      <div className="revise-reference">
        <p>
          The original instruction expired from this tab. An authorized Sophia operator can use this reference to check
          the request.
        </p>
        <dl aria-label="Revision reference">
          <div>
            <dt>Request reference</dt>
            <dd>
              <code>{revision.key}</code>
            </dd>
          </div>
          <div>
            <dt>Report version ID</dt>
            <dd>
              <code>{revision.versionId}</code>
            </dd>
          </div>
        </dl>
      </div>
    )
  }
  if (revision.state === 'expired')
    return <p className="revise-section-note">This tab has no reference for the original request.</p>
  if (revision.state !== 'answered' || !revision.taskId) return null
  return (
    <RevisionTaskReference
      key={revision.taskId}
      account={draft.account}
      projectId={projectId}
      taskId={revision.taskId}
      checkTask={draft.checkTask}
    />
  )
}

const TASK_STATUS: Record<RevisionTaskStatus['outcome'], string> = {
  designing: 'The revision is being designed.',
  reviewing: 'The revision is under review.',
  cancelled: 'The revision was stopped.',
  failed: 'The revision request failed.',
  published: 'The revision was published.',
  superseded: 'The revision was superseded.',
}

type TaskCheck = { state: 'idle' | 'reading' | 'failed' } | { state: 'checked'; status: RevisionTaskStatus }

interface RevisionTaskReferenceProps {
  account: string
  projectId: string
  taskId: string
  checkTask: RevisionControls['checkTask']
}

function useRevisionTaskCheck(taskId: string, checkTask: RevisionControls['checkTask']) {
  const [check, setCheck] = useState<TaskCheck>({ state: 'idle' })
  const ongoing = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => ongoing.current?.abort(), [])
  const update = async () => {
    ongoing.current?.abort()
    const request = new AbortController()
    ongoing.current = request
    setCheck({ state: 'reading' })
    try {
      const status = await checkTask(taskId, request.signal)
      if (!request.signal.aborted) setCheck({ state: 'checked', status })
    } catch {
      if (!request.signal.aborted) setCheck({ state: 'failed' })
    }
  }
  return { check, update }
}

function RevisionTaskReference({ account, projectId, taskId, checkTask }: RevisionTaskReferenceProps) {
  const fence = useTaskAuthority({ account, projectId, taskId })
  const { check, update } = useRevisionTaskCheck(taskId, checkTask)
  const status =
    check.state === 'checked' && currentTaskRead(fence, check.status.readFrom)
      ? TASK_STATUS[check.status.outcome]
      : null
  const failure = taskFenced(fence)
    ? 'Task status is unavailable to you.'
    : check.state === 'failed'
      ? 'Couldn’t verify the task status from this report.'
      : null
  return (
    <div className="revise-reference">
      <dl aria-label="Revision task">
        <div>
          <dt>Task reference</dt>
          <dd>
            <code>{taskId}</code>
          </dd>
        </div>
      </dl>
      <Button kind="ghost" size="sm" disabled={check.state === 'reading'} onClick={() => void update()}>
        {check.state === 'reading' ? 'Checking task status…' : 'Check task status'}
      </Button>
      {status && (
        <p aria-label="Checked task status" role="status">
          {status}
        </p>
      )}
      {failure && <p role="alert">{failure}</p>}
    </div>
  )
}

function submitDescription(storageProblem: string, blocked: BlockedRevision | null): string | undefined {
  if (storageProblem) return 'revise-recovery'
  return blocked ? 'revise-unavailable' : undefined
}

function RevisionSubmit({ draft, describedBy }: { draft: RevisionControls; describedBy: string | undefined }) {
  const state = draft.revision.state
  const label = state === 'sending' ? 'Sending…' : state === 'unknown' ? 'Reconcile request' : 'Ask Sophia'
  return (
    <Button kind="primary" type="submit" aria-disabled={!draft.askable || undefined} aria-describedby={describedBy}>
      {label}
    </Button>
  )
}

interface SectionChoiceProps {
  sections: readonly PageSection[]
  chosen: ReadonlySet<string>
  toggle: (id: string, on: boolean) => void
  held: boolean
  reportOnly: boolean
}

function SectionChoice({ sections, chosen, toggle, held, reportOnly }: SectionChoiceProps) {
  return (
    <fieldset className="revise-sections" disabled={held}>
      <legend className="field-label">{reportOnly ? 'Report sections' : 'Designed page sections'}</legend>
      {sections.map((s) => (
        <label key={s.id} className="revise-section">
          <input
            type="checkbox"
            checked={chosen.has(s.id)}
            disabled={!chosen.has(s.id) && chosen.size >= MOST_SECTIONS}
            onChange={(event) => toggle(s.id, event.target.checked)}
          />
          {s.label}
        </label>
      ))}
    </fieldset>
  )
}
