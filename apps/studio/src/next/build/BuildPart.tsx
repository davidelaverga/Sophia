// Approval and Build in the column beside the design (VP-09): which version is approved, the press that approves the
// one on screen, the handoff of the approved one to Build, and where its Build is, in one line that opens the report.
// The approval and the report come forward in this column; the design stays in its frame.
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { BuildDestination } from '../../api/explore-build-handoff.ts'
import type { ExploreApproval, ExploreVersion } from '../../api/managed-explore.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import { loopKey, type Loop, type LoopScope } from '../studio/source.ts'
import { useShowing } from '../studio/VersionFrame.tsx'
import { labelOf } from '../studio/versions.ts'
import { Approve } from './Approve.tsx'
import { APPROVE_MISMATCH, APPROVE_REFUSED, APPROVE_UNKNOWN, nameOf, recordsNamed, type Named } from './approval.ts'
import { BuildReport } from './BuildReport.tsx'
import type { Report, RunSource } from './report-view.ts'
import { StageSign } from './signs.tsx'
import { approve, recordKey, remember, sendToBuild, type BuildAt } from './source.ts'
import { useReport } from './use-build.ts'
import {
  approvedWords,
  HANDOFF_REFUSED,
  HANDOFF_UNKNOWN,
  NONE_APPROVED,
  NO_REPOSITORY,
  NOT_SERVED,
  OPEN_REPORT,
  PART_NAME,
  READING,
  UNREAD,
} from './words.ts'

interface Props {
  scope: LoopScope
  account: string
  loop: Loop
  viewed: ExploreVersion
}

/** The approval that stands: the most recent one of a version that is here, with the version it names. */
function standing(loop: Loop): { approval: ExploreApproval; version: ExploreVersion } | null {
  const latest = loop.approvals.toSorted((a, b) => Date.parse(a.approvedAt) - Date.parse(b.approvedAt)).at(-1)
  const version = loop.versions.find((v) => v.id === latest?.versionId)
  return latest && version ? { approval: latest, version } : null
}

/** The approval of the named version: one key for one intent, and the design read again once it is recorded. */
function useApprove(scope: LoopScope, loop: Loop, onDone: () => void) {
  const client = useQueryClient()
  const [mismatch, setMismatch] = useState(false)
  const admission = useAdmission<Named, ExploreApproval>((key, named) => approve(scope, named, loop.revision, key))
  const { state } = admission
  const press = async (named: Named) => {
    setMismatch(false)
    const receipt = await admission.send(named)
    // Recorded or refused, the design is read again: what is approved is what the record says.
    await client.invalidateQueries({ queryKey: loopKey(scope), exact: true })
    if (!receipt) return
    if (!recordsNamed(receipt, named)) return setMismatch(true)
    admission.reset()
    onDone()
  }
  const result = (label: string): string | null => {
    if (mismatch) return APPROVE_MISMATCH
    if (state.status === 'unknown') return APPROVE_UNKNOWN(label)
    return state.status === 'rejected' ? APPROVE_REFUSED : null
  }
  return {
    press,
    result,
    sending: state.status === 'sending',
    again: state.status === 'unknown',
    reset: admission.reset,
  }
}

interface Sent {
  record: BuildDestination
  bindingId: string
}

/** The handoff: one key for one intent, so «Try again» after no reply is that same handoff. */
function useHandoff(at: BuildAt | null) {
  const client = useQueryClient()
  // The reply is not kept: what was handed over is what the record says, read again after every press.
  const admission = useAdmission<Sent, null>(async (key, sent) => {
    if (at) await sendToBuild(at, sent.record, sent.bindingId, key)
    return null
  })
  const { state } = admission
  const press = async (sent: Sent) => {
    await admission.send(sent)
    if (at) await client.invalidateQueries({ queryKey: recordKey(at), exact: true })
  }
  return {
    press,
    sending: state.status === 'sending',
    unknown: state.status === 'unknown',
    refused: state.status === 'rejected',
  }
}

interface BuildLineProps {
  label: string
  record: ReturnType<typeof useReport>['record']
  report: Report | null
  handoff: ReturnType<typeof useHandoff>
  onOpen: () => void
}

/** Where the approved version's Build stands, and the one press that fits it. */
function BuildLine({ label, record, report, handoff, onOpen }: BuildLineProps) {
  if (record.isPending) return <p className="vb-note">{READING}</p>
  if (record.isError) {
    return (
      <p className="vb-note" role="status">
        {UNREAD}{' '}
        <button type="button" className="vn-pill" onClick={() => void record.refetch()}>
          Try again
        </button>
      </p>
    )
  }
  const data = record.data
  if (!data) return <p className="vb-note">{NOT_SERVED(label)}</p>
  if (data.export) return report ? <Standing report={report} onOpen={onOpen} /> : <p className="vb-note">{READING}</p>
  const binding = data.binding
  if (!binding) return <p className="vb-note">{NO_REPOSITORY(label)}</p>
  return (
    <>
      {handoff.unknown && (
        <p className="vb-held" role="status" data-handoff-unknown>
          {HANDOFF_UNKNOWN(label)}
        </p>
      )}
      {handoff.refused && (
        <p className="vb-held" role="status">
          {HANDOFF_REFUSED}
        </p>
      )}
      <button
        type="button"
        className="vn-pill"
        data-kind="primary"
        disabled={handoff.sending}
        onClick={() => void handoff.press({ record: data, bindingId: binding.id })}
      >
        {handoff.sending ? 'Handing over…' : handoff.unknown ? 'Try again' : `Hand ${label} to Build`}
      </button>
    </>
  )
}

function Standing({ report, onOpen }: { report: Report; onOpen: () => void }) {
  return (
    <>
      <p className="vb-line" role="status" data-build-line data-stage={report.stage}>
        <StageSign stage={report.stage} />
        <span>{report.line}</span>
      </p>
      <button type="button" className="vn-pill" onClick={onOpen}>
        {OPEN_REPORT}
      </button>
    </>
  )
}

type Open = { kind: 'approve'; named: Named } | { kind: 'report' } | null

/** The report is asked for by the address (Home's card opens it): once, as the page opens. */
const askedReport = (): Open =>
  new URLSearchParams(window.location.search).get('build') === 'report' ? { kind: 'report' } : null

type Stands = ReturnType<typeof standing>

/** An approval with no reply that the design, read again, shows recorded: it is given, and its view goes. */
const givenNow = (open: Open, stands: Stands): boolean =>
  open?.kind === 'approve' && stands?.version.id === open.named.id && recordsNamed(stands.approval, open.named)

/** What the frame draws now: the version on screen, and whether its pass was given and has not run out. */
function useScreen(scope: LoopScope, viewed: ExploreVersion) {
  const showing = useShowing(scope, viewed).data
  const drawn = Boolean(showing) && (showing?.expiresAt ?? 0) > Date.now()
  return { id: viewed.id, label: labelOf(viewed), entrySha256: viewed.entrySha256, drawn }
}

/** A handoff this device made is kept for Home's card, once its run has said where it comes from. */
function useRemember(account: string, at: BuildAt | null, handed: boolean, label: string, source: RunSource | null) {
  const { projectId, sessionId, approvalId } = at ?? { projectId: '', sessionId: '', approvalId: '' }
  useEffect(() => {
    if (!handed || approvalId === '' || !source) return
    remember(account, { projectId, sessionId, approvalId, label, source })
  }, [handed, account, projectId, sessionId, approvalId, label, source])
}

/** Everything the part shows, worked out from the design as read and the Build record of what is approved. */
function usePart({ scope, account, loop, viewed }: Props) {
  const [open, setOpen] = useState<Open>(askedReport)
  const stands = standing(loop)
  const label = stands ? labelOf(stands.version) : ''
  const approvalId = stands?.approval.id
  const at = approvalId ? { ...scope, approvalId } : null
  const { record, report, source } = useReport(at, label)
  const handoff = useHandoff(at)
  const approving = useApprove(scope, loop, () => setOpen(null))
  const screen = useScreen(scope, viewed)
  useRemember(account, at, Boolean(record.data?.export), label, source)
  const close = () => {
    approving.reset()
    setOpen(null)
  }
  const shown = givenNow(open, stands) ? null : open
  return { open: shown, setOpen, stands, label, record, report, source, handoff, approving, screen, close }
}

type Part = ReturnType<typeof usePart>

/** The report, forward, once there is a record and a report to show. */
function Reading({ part, scope, loop }: { part: Part; scope: LoopScope; loop: Loop }) {
  const { stands, record, report, source } = part
  if (!stands || !record.data || !report || !source) return null
  return (
    <BuildReport
      {...{ scope, report, source }}
      record={record.data}
      version={stands.version}
      before={loop.versions.find((v) => v.id === stands.version.parentVersionId) ?? null}
      onClose={part.close}
    />
  )
}

export function BuildPart(props: Props) {
  const part = usePart(props)
  const { open, setOpen, stands, label, approving } = part
  const { viewed } = props
  const other = viewed.id !== stands?.version.id
  return (
    <>
      <section className="vt-card vb-card" aria-label={PART_NAME}>
        <h2 className="vt-head">{PART_NAME}</h2>
        <p className="vb-approved" data-approved-line>
          {stands ? approvedWords(label) : NONE_APPROVED}
        </p>
        {other && (
          <button
            type="button"
            className="vn-pill"
            data-kind={stands ? undefined : 'primary'}
            onClick={() => {
              // A new approval is a new intent: nothing of an earlier one is sent again under it.
              approving.reset()
              setOpen({ kind: 'approve', named: nameOf(viewed) })
            }}
          >
            Approve {labelOf(viewed)}
          </button>
        )}
        {stands && (
          <BuildLine
            {...{ label, record: part.record, report: part.report, handoff: part.handoff }}
            onOpen={() => setOpen({ kind: 'report' })}
          />
        )}
      </section>
      {open?.kind === 'approve' && (
        <Approve
          named={open.named}
          screen={part.screen}
          sending={approving.sending}
          again={approving.again}
          result={approving.result(open.named.label)}
          onApprove={() => void approving.press(open.named)}
          onClose={part.close}
        />
      )}
      {open?.kind === 'report' && <Reading part={part} scope={props.scope} loop={props.loop} />}
    </>
  )
}
