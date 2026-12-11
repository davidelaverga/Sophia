// The compact mission view (M01 §9): the direction, constraints and lessons the team accepted, the one proposal waiting
// for a decision, the newest notes and whether Sophia keeps notes; behind one disclosure, the rest of the notes and the
// history of notes and decisions. It reads the same MissionContext Sophia reads by voice. It is not a form: nothing
// here must be typed for the conversation to work, and an empty field is one plain line, not an empty card. It
// refreshes with the project's events (the snapshot cursor) and after each write.
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useState, type ReactNode } from 'react'
import type { MissionContext, MissionEntry, MissionFrame, MissionReceipt } from '@sophia/contracts'
import { Tag, Tip } from '@sophia/ui'
import {
  getMission,
  decideMissionChange,
  proposeMissionChange,
  setNoteConsent,
  setNotePolicy,
} from '../../api/mission.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { authorLabel } from '../conversation/conversation-view.ts'
import {
  AGREED_KIND,
  BRIEF_LEDE,
  citesLine,
  decidedBy,
  direction,
  missionKey,
  notesLine,
  OUTCOME,
  pendingFocus,
  PROPOSAL_KIND,
  SAVE_DIRECTION_NOTE,
  writeControls,
} from './mission-view.ts'
import { AddNote, MoreNotes, NewestNotes } from './MissionNotes.tsx'

interface Props {
  projectId: string
  identity: Identity
  /** The snapshot's cursor: a new project event is a new read. */
  cursor: string | undefined
  me: string
  names: ReadonlyMap<string, string>
  onRevision?: (revision: number) => void
  exploreNote?: ((entry: MissionEntry) => ReactNode) | undefined
  nativeDesign?: ((brief: MissionFrame | null) => ReactNode) | undefined
}

/** The order the agreed kinds are read in. */
const AGREED_ORDER = ['mission', 'constraint', 'lesson'] as const satisfies readonly (keyof typeof AGREED_KIND)[]

/**
 * What the team agreed, each kind under its word, said once (docs/plans/say-less.md): the word stood as a tag on every
 * line, «Constraint» five times in the demo's brief. Headed as the notes under it are (`NewestNotes`).
 */
function Agreed({ agreed }: { agreed: MissionContext['constraints'] }) {
  const kinds = AGREED_ORDER.filter((kind) => agreed.some((d) => d.kind === kind))
  return (
    <div className="brief-sections" role="group" aria-label="Agreed constraints and lessons">
      {kinds.map((kind) => (
        <section key={kind} aria-label={AGREED_KIND[kind]}>
          <h3>{AGREED_KIND[kind]}</h3>
          <ul className="mission-agreed">
            {agreed
              .filter((d) => d.kind === kind)
              .map((d) => (
                <li key={d.id}>{d.statement}</li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function MissionPanel({ projectId, identity, cursor, me, names, onRevision, exploreNote, nativeDesign }: Props) {
  const mission = useQuery({
    queryKey: [...missionKey(projectId), identity.name, cursor],
    queryFn: () => getMission(identity.token, projectId),
    placeholderData: keepPreviousData,
  })
  useEffect(() => {
    if (mission.data) onRevision?.(mission.data.ledgerRevision)
  }, [mission.data, onRevision])
  const [frozen, freeze] = useState<MissionContext | null>(null)
  const [editors, setEditors] = useState<ReadonlySet<string>>(new Set())
  const editing = (id: string, on: boolean) => {
    if (on && editors.size === 0 && mission.data) freeze(mission.data)
    const next = new Set(editors)
    if (on) next.add(id)
    else next.delete(id)
    setEditors(next)
    if (next.size === 0) freeze(null)
  }
  if (mission.isPending) return null
  // Unavailable is said as such: it is never shown as an empty mission.
  if (mission.isError) return <p className="mission muted">The brief couldn’t be read just now.</p>
  const ctx = frozen ?? mission.data
  const parts = { ctx, projectId, identity, me, names, onEditing: editing, exploreNote }
  return (
    <section className="mission">
      <p className="mission-lede muted">{BRIEF_LEDE}</p>
      <DirectionLine ctx={ctx} />
      {nativeDesign?.(mission.isPlaceholderData || frozen ? null : mission.data.mission)}
      {ctx.capabilities.propose.available && (
        <EditDirection ctx={ctx} projectId={projectId} identity={identity} onEditing={editing} />
      )}
      {frozen && mission.data.ledgerRevision > frozen.ledgerRevision && (
        <p className="muted">
          The brief changed. Your edit is kept; review the latest version after saving or cancelling.
        </p>
      )}
      {ctx.constraints.length > 0 && <Agreed agreed={ctx.constraints} />}
      <PendingDecision {...parts} />
      <NewestNotes {...parts} />
      {ctx.capabilities.recordNote.available && <AddNote {...parts} />}
      <NoteConsent ctx={ctx} projectId={projectId} identity={identity} />
      <MoreNotes {...parts} decisions={<Decided ctx={ctx} me={me} names={names} />}>
        <CaptureOff ctx={ctx} projectId={projectId} identity={identity} />
      </MoreNotes>
    </section>
  )
}

/** The brief the team accepted, or how a new project begins; nothing while there is none to show. */
function DirectionLine({ ctx }: { ctx: MissionContext }) {
  const aim = direction(ctx)
  if (!aim) return null
  return (
    <p className="mission-direction">
      <span className={aim.accepted ? '' : 'muted'}>{aim.statement}</span>
      {aim.purpose && <span className="mission-purpose muted">{aim.purpose}</span>}
    </p>
  )
}

interface PartProps {
  ctx: MissionContext
  projectId: string
  identity: Identity
  me: string
  names: ReadonlyMap<string, string>
}

function useDirectionEdit({
  ctx,
  projectId,
  identity,
  onEditing,
}: {
  ctx: MissionContext
  projectId: string
  identity: Identity
  onEditing: (id: string, on: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const queryClient = useQueryClient()
  const write = useAdmission<string, MissionReceipt>(async (key, statement) => {
    const receipt = await proposeMissionChange(identity.token, projectId, key, {
      kind: 'mission',
      statement,
      purpose: ctx.mission?.purpose ?? null,
      destination: ctx.mission?.destination ?? null,
      origin: ctx.mission?.origin ?? null,
      supersedesDecisionId: ctx.mission?.decisionId ?? null,
    })
    await queryClient.invalidateQueries({ queryKey: missionKey(projectId) })
    return receipt
  })
  const controls = writeControls(write.state.status)
  const close = () => {
    setOpen(false)
    onEditing('direction', false)
  }
  const save = async () => {
    if (await write.submit(text.trim())) close()
  }
  const retry = async () => {
    if (await write.retry()) close()
  }
  const begin = () => {
    setText(ctx.mission?.statement ?? '')
    setOpen(true)
    onEditing('direction', true)
  }
  return { open, text, setText, write, controls, close, save, retry, begin }
}

function EditDirection({
  ctx,
  projectId,
  identity,
  onEditing,
}: {
  ctx: MissionContext
  projectId: string
  identity: Identity
  onEditing: (id: string, on: boolean) => void
}) {
  const { open, text, setText, write, controls, close, save, retry, begin } = useDirectionEdit({
    ctx,
    projectId,
    identity,
    onEditing,
  })
  // Who accepts it, said in Save's tip and to a screen reader, not as a sentence under it («Say less»: Codex on #331).
  const noteId = useId()
  if (!open)
    return (
      <button type="button" className="text-button" onClick={begin}>
        {ctx.mission ? 'Edit brief' : 'Add brief'}
      </button>
    )
  return (
    <div className="mission-edit">
      <label htmlFor="brief-direction">Brief</label>
      <textarea id="brief-direction" value={text} maxLength={2000} rows={3} onChange={(e) => setText(e.target.value)} />
      <div className="control-row">
        <button
          type="button"
          className="pill has-tip"
          aria-describedby={noteId}
          disabled={!text.trim() || !controls.canSubmit}
          onClick={() => void save()}
        >
          Save brief
          <Tip label={SAVE_DIRECTION_NOTE} />
        </button>
        <span id={noteId} className="sr-only">
          {SAVE_DIRECTION_NOTE}
        </span>
        <button type="button" className="text-button" disabled={!controls.canSubmit} onClick={close}>
          Cancel
        </button>
        {controls.canRetry && (
          <button type="button" className="text-button" onClick={() => void retry()}>
            Not confirmed: try again
          </button>
        )}
      </div>
      {write.state.status === 'rejected' && <p role="status">{write.state.error.message}</p>}
    </div>
  )
}

interface Choice {
  proposalId: string
  revision: number
  decision: 'accept' | 'reject'
}

/** The newest pending proposal, who proposed it, and the member's own Accept or Reject when they may decide. */
function PendingDecision({ ctx, projectId, identity, me, names }: PartProps) {
  const queryClient = useQueryClient()
  const decide = useAdmission<Choice, MissionReceipt>(async (key, c) => {
    try {
      return await decideMissionChange(identity.token, projectId, c.proposalId, key, {
        decision: c.decision,
        expectedRevision: c.revision,
      })
    } finally {
      void queryClient.invalidateQueries({ queryKey: missionKey(projectId) })
    }
  })
  const focus = pendingFocus(ctx)
  if (!focus) return null
  const { proposal, alternatives } = focus
  const cites = citesLine(ctx, proposal)
  // After no reply only Try again (the same key) is offered: a fresh Accept could decide twice.
  const controls = writeControls(decide.state.status)
  const choose = (decision: Choice['decision']) =>
    void decide.submit({ proposalId: proposal.id, revision: proposal.revision, decision })
  return (
    <div className="mission-pending">
      <span className="eyebrow">{PROPOSAL_KIND[proposal.kind]}</span>
      <p>{proposal.statement}</p>
      {cites && <p className="muted">{cites}</p>}
      <p className="muted">
        Proposed by {authorLabel(proposal.proposedBy, me, names, proposal.proposedByName ?? null)}
        {alternatives > 0 ? `; ${String(alternatives)} other proposal${alternatives > 1 ? 's' : ''} pending` : ''}.
        {proposal.stale ? ' The accepted brief changed since; it can’t be accepted as it is.' : ''}
      </p>
      {ctx.capabilities.decide.available && (
        <div className="control-row">
          <button
            type="button"
            className="pill primary"
            disabled={!controls.canSubmit || proposal.stale}
            onClick={() => choose('accept')}
          >
            Accept
          </button>
          <button type="button" className="pill" disabled={!controls.canSubmit} onClick={() => choose('reject')}>
            Reject
          </button>
        </div>
      )}
      <p className="outcome" role="status" aria-live="polite">
        {decide.state.status === 'unknown' && (
          <>
            <Tag tone="amber">Not confirmed</Tag>
            <button type="button" className="text-button" onClick={() => void decide.retry()}>
              Try again
            </button>
          </>
        )}
        {decide.state.status === 'rejected' && <Tag tone="rose">{decide.state.error.message}</Tag>}
      </p>
    </div>
  )
}

/** The newest decided proposals: what each was, what became of it, and who decided it where. */
function Decided({ ctx, me, names }: Pick<PartProps, 'ctx' | 'me' | 'names'>) {
  if (ctx.decided.length === 0) return null
  return (
    <ol className="mission-notes history" aria-label="Decided proposals">
      {ctx.decided.map((d) => {
        const by = decidedBy(d, me, names)
        return (
          <li key={d.id} className="mission-note">
            <Tag tone={d.state === 'accepted' ? 'teal' : 'muted'}>{OUTCOME[d.state]}</Tag>
            <span>
              {AGREED_KIND[d.kind]}: {d.statement}
            </span>
            {by && <span className="muted">{by}</span>}
          </li>
        )
      })}
    </ol>
  )
}

type PolicyProps = Omit<PartProps, 'me' | 'names'>

/** A note-policy write: its refusal is shown beside the control, and the mission is read again either way. */
function usePolicyWrite(projectId: string) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const change = async (write: () => Promise<unknown>) => {
    setError(null)
    try {
      await write()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Not changed')
    } finally {
      void queryClient.invalidateQueries({ queryKey: missionKey(projectId) })
    }
  }
  return { change, error }
}

/**
 * Whether Sophia keeps notes for this person, and their own choice: as easy to take back as to give. With notes off
 * for the project there is no choice to make; an admin can turn them on right here.
 */
function NoteConsent({ ctx, projectId, identity }: PolicyProps) {
  const { change, error } = usePolicyWrite(projectId)
  const line = notesLine(ctx.notePolicy)
  const off = ctx.notePolicy.capture === 'off'
  const accepted = ctx.notePolicy.consent === 'accepted'
  const choose = () => change(() => setNoteConsent(identity.token, projectId, accepted ? 'declined' : 'accepted'))
  const turnOn = () =>
    change(() =>
      setNotePolicy(identity.token, projectId, { capture: 'automatic', expectedRevision: ctx.notePolicy.revision }),
    )
  return (
    <div className="mission-policy">
      <Tag tone={line.tone}>Notes</Tag>
      <span>{line.text}</span>
      {!off && (
        <button
          type="button"
          className="text-button"
          aria-label={accepted ? 'Stop keeping notes from my turns' : 'Agree to notes from my turns'}
          onClick={() => void choose()}
        >
          {accepted ? 'Stop' : 'Agree'}
        </button>
      )}
      {off && ctx.capabilities.setNotePolicy.available && (
        <button type="button" className="text-button" onClick={() => void turnOn()}>
          Turn on
        </button>
      )}
      {error && <Tag tone="rose">{error}</Tag>}
    </div>
  )
}

/** An admin's switch, kept behind the disclosure while notes are on: off for everyone (on sits beside Notes). */
function CaptureOff({ ctx, projectId, identity }: PolicyProps) {
  const { change, error } = usePolicyWrite(projectId)
  if (!ctx.capabilities.setNotePolicy.available || ctx.notePolicy.capture === 'off') return null
  const turnOff = () =>
    change(() =>
      setNotePolicy(identity.token, projectId, { capture: 'off', expectedRevision: ctx.notePolicy.revision }),
    )
  return (
    <div className="mission-policy">
      <span>Note capture is on for members who agree.</span>
      <button type="button" className="text-button" onClick={() => void turnOff()}>
        Turn note capture off
      </button>
      {error && <Tag tone="rose">{error}</Tag>}
    </div>
  )
}
