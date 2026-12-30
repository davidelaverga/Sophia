// Approval and Build in the column beside the design (VP-09): which version is approved, the press that approves the
// one on screen, the handoff of the approved one to Build, and where its Build is, in one line that opens the report.
// The approval and the report come forward in this column; the design stays in its frame.
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { BuildDestination } from '../../api/explore-build-handoff.ts'
import type { ExploreApproval, ExploreVersion } from '../../api/managed-explore.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import { loopKey, type Loop, type LoopScope } from '../studio/source.ts'
import { useRunOut, useShowing } from '../studio/VersionFrame.tsx'
import { labelOf } from '../studio/versions.ts'
import { Approve } from './Approve.tsx'
import {
  APPROVE_MISMATCH,
  APPROVE_UNKNOWN,
  approveRefused,
  heldFrom,
  nameOf,
  recordsNamed,
  type Named,
} from './approval.ts'
import { BuildReport } from './BuildReport.tsx'
import type { Report, RunSource } from './report-view.ts'
import { StageSign } from './signs.tsx'
import { approve, recordKey, remember, remembered, sendToBuild, type BuildAt } from './source.ts'
import { useReport } from './use-build.ts'
import { useWho, WhoBuilds } from './Who.tsx'
import {
  approvedWords,
  handoffRefused,
  HANDOFF_UNKNOWN,
  NONE_APPROVED,
  NO_REPOSITORY,
  NOT_SERVED,
  OPEN_REPORT,
  PART_NAME,
  READING,
  SOURCE_TAG,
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

interface Asked {
  named: Named
  /** The design's state when the approval was first sent: a retry is that same request, word for word. */
  revision: number
}

/** One press at a time, from the press until what it changed has been read again. */
function useOnce() {
  const going = useRef(false)
  const [busy, setBusy] = useState(false)
  const once = async (work: () => Promise<void>) => {
    if (going.current) return
    going.current = true
    setBusy(true)
    try {
      await work()
    } finally {
      going.current = false
      setBusy(false)
    }
  }
  return { busy, once }
}

const conflict = (state: { status: string; error?: { status: number } }): boolean => state.error?.status === 409

/** The approval of the named version: one key for one intent, and the design read again once it is recorded. */
function useApprove(scope: LoopScope, loop: Loop, onDone: (versionId: string) => void) {
  const client = useQueryClient()
  const [mismatch, setMismatch] = useState(false)
  const { busy, once } = useOnce()
  const admission = useAdmission<Asked, ExploreApproval>((key, asked) =>
    approve(scope, asked.named, asked.revision, key),
  )
  const { state } = admission
  const press = (named: Named) =>
    once(async () => {
      setMismatch(false)
      // After no reply the open approval goes again as it was (its own revision); otherwise this is a new one.
      const receipt = await admission.send({ named, revision: loop.revision })
      // Recorded or refused, the design is read again: what is approved is what the record says.
      await client.invalidateQueries({ queryKey: loopKey(scope), exact: true })
      if (!receipt) return
      if (!recordsNamed(receipt, named)) return setMismatch(true)
      admission.reset()
      onDone(named.id)
    })
  const result = (label: string): string | null => {
    if (mismatch) return APPROVE_MISMATCH
    if (state.status === 'unknown') return APPROVE_UNKNOWN(label)
    return state.status === 'rejected' ? approveRefused(conflict(state)) : null
  }
  const reset = () => {
    setMismatch(false)
    admission.reset()
  }
  return { press, result, sending: busy, again: state.status === 'unknown', reset }
}

interface Sent {
  record: BuildDestination
  bindingId: string
}

/**
 * The handoff: one key for one intent, so «Try again» after no reply is that same handoff. What a press came to
 * belongs to the approval it was pressed for: another approval starts clean, under a key of its own.
 */
function useHandoff(at: BuildAt | null) {
  const client = useQueryClient()
  const id = at?.approvalId ?? ''
  const [owner, setOwner] = useState('')
  const { busy, once } = useOnce()
  // The reply is not kept: what was handed over is what the record says, read again after every press.
  const admission = useAdmission<Sent & { at: BuildAt }, null>(async (key, sent) => {
    await sendToBuild(sent.at, sent.record, sent.bindingId, key)
    return null
  })
  const status = owner === id ? admission.state.status : 'idle'
  const press = (sent: Sent) =>
    once(async () => {
      if (!at) return
      setOwner(id)
      await (status === 'unknown' ? admission.retry() : admission.submit({ ...sent, at }))
      await client.invalidateQueries({ queryKey: recordKey(at), exact: true })
    })
  return {
    press,
    sending: busy,
    unknown: status === 'unknown',
    refused: status === 'rejected' ? { changed: conflict(admission.state) } : null,
    /** Taken, by the reply: nothing more is sent, and the record says the rest. */
    taken: status === 'done',
    /** This page sent a handoff for this approval, whatever came of it. */
    made: owner === id && owner !== '',
  }
}

type Handoff = ReturnType<typeof useHandoff>

interface BuildLineProps {
  label: string
  record: ReturnType<typeof useReport>['record']
  report: Report | null
  source: RunSource | null
  handoff: Handoff
  onOpen: () => void
}

/** Where the approved version's Build stands, and the one press that fits it. */
function BuildLine({ label, record, report, source, handoff, onOpen }: BuildLineProps) {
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
  if (data.export) {
    return report && source ? <Standing {...{ report, source, onOpen }} /> : <p className="vb-note">{READING}</p>
  }
  return <Hand label={label} record={data} handoff={handoff} />
}

/** The handoff's one press, with what the last press came to said beside it. */
function Hand({ label, record, handoff }: { label: string; record: BuildDestination; handoff: Handoff }) {
  const binding = record.binding
  if (!binding) return <p className="vb-note">{NO_REPOSITORY(label)}</p>
  if (handoff.taken) return <p className="vb-note">{READING}</p>
  return (
    <>
      <div role="status" id={HANDOFF_SAYS} className="vb-says">
        {handoff.unknown && (
          <p className="vb-held" data-handoff-unknown>
            {HANDOFF_UNKNOWN(label)}
          </p>
        )}
        {handoff.refused && <p className="vb-held">{handoffRefused(handoff.refused.changed)}</p>}
      </div>
      <button
        type="button"
        className="vn-pill"
        data-kind="primary"
        disabled={handoff.sending}
        aria-describedby={`${HANDOFF_SAYS} ${HANDOFF_WARNS}`}
        onClick={() => void handoff.press({ record, bindingId: binding.id })}
      >
        {handoff.sending ? 'Handing over…' : handoff.unknown ? 'Try again' : `Hand ${label} to Build`}
      </button>
    </>
  )
}

const HANDOFF_SAYS = 'vb-handoff-says'
const HANDOFF_WARNS = 'vb-handoff-warns'
/** Only before the handoff does a low quota warn of it; after, the warning's moment has passed. */
const warnsAt = (record: { export: unknown } | null | undefined) =>
  record?.export === null ? HANDOFF_WARNS : undefined

function Standing({ report, source, onOpen }: { report: Report; source: RunSource; onOpen: () => void }) {
  const tag = SOURCE_TAG[source]
  return (
    <>
      {tag && (
        <span className="vb-tag" data-build-tag>
          {tag}
        </span>
      )}
      <p className="vb-line" data-build-line data-stage={report.stage}>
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
  // The frame's own clock: the moment the pass runs out, this is drawn again and the approval is held.
  const out = useRunOut(showing?.expiresAt)
  const until = showing?.expiresAt ?? 0
  const screen = { id: viewed.id, label: labelOf(viewed), entrySha256: viewed.entrySha256, drawn: until > 0 && !out }
  return { screen, until }
}

/** A handoff this device made is kept for Home's card, once its run has said where it comes from. */
function useRemember(account: string, at: BuildAt | null, made: boolean, label: string, source: RunSource | null) {
  const { projectId, sessionId, approvalId } = at ?? { projectId: '', sessionId: '', approvalId: '' }
  useEffect(() => {
    if (approvalId === '' || !source) return
    // Made on this page, or already kept from an earlier one: a Build only looked at is not this device's handoff.
    if (!made && remembered(account)?.approvalId !== approvalId) return
    remember(account, { projectId, sessionId, approvalId, label, source })
  }, [made, account, projectId, sessionId, approvalId, label, source])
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
  const who = useWho(scope, record.data?.export?.manifest.transport)
  // The reply closes the view of the version it answers, and no other that was opened meanwhile.
  const approving = useApprove(scope, loop, (id) =>
    setOpen((now) => (now?.kind === 'approve' && now.named.id === id ? null : now)),
  )
  const { screen, until } = useScreen(scope, viewed)
  useRemember(account, at, handoff.made && Boolean(record.data?.export), label, source)
  const { reset } = approving
  const close = () => {
    reset()
    setOpen(null)
  }
  // An approval with no reply that the design, read again, shows recorded: it is given, and its view is closed for
  // good, with nothing of it left to send again.
  const given = givenNow(open, stands)
  useEffect(() => {
    if (!given) return
    reset()
    setOpen(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `reset` is new each render; only `given` asks for this.
  }, [given])
  const approveNow = (named: Named) => {
    // The press's own look: the frame must be drawing the named version at this very moment.
    if (heldFrom(named, screen) === null && until > Date.now()) void approving.press(named)
  }
  const shown = given ? null : open
  const state = { stands, label, record, report, source, handoff, who }
  return { ...state, open: shown, setOpen, approving, screen, close, approveNow }
}

type Part = ReturnType<typeof usePart>

/** The report, forward, once there is a record and a report to show. */
function Reading({ part, scope, loop }: { part: Part; scope: LoopScope; loop: Loop }) {
  const { stands, record, report, source } = part
  if (!stands || !record.data || !report || !source) return null
  return (
    <BuildReport
      {...{ scope, report, source }}
      who={part.who}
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
      <section className="vt-card vb-card" aria-label={PART_NAME} tabIndex={-1} data-build-part>
        <h2 className="vt-head">{PART_NAME}</h2>
        <p className="vb-approved" data-approved-line>
          {stands ? approvedWords(label) : NONE_APPROVED}
        </p>
        {other && (
          <button
            type="button"
            className="vn-pill"
            data-kind={stands ? undefined : 'primary'}
            disabled={approving.sending}
            onClick={() => {
              // A new approval is a new intent: nothing of an earlier one is sent again under it.
              approving.reset()
              setOpen({ kind: 'approve', named: nameOf(viewed) })
            }}
          >
            Approve {labelOf(viewed)}
          </button>
        )}
        {stands && <WhoBuilds who={part.who} warn={warnsAt(part.record.data)} />}
        {stands && (
          <BuildLine
            {...{ label, record: part.record, report: part.report, source: part.source, handoff: part.handoff }}
            onOpen={() => setOpen({ kind: 'report' })}
          />
        )}
      </section>
      {open?.kind === 'approve' && (
        <Approve
          named={open.named}
          screen={part.screen}
          who={part.who}
          sending={approving.sending}
          again={approving.again}
          result={approving.result(open.named.label)}
          onApprove={() => part.approveNow(open.named)}
          onClose={part.close}
        />
      )}
      {open?.kind === 'report' && <Reading part={part} scope={props.scope} loop={props.loop} />}
    </>
  )
}
