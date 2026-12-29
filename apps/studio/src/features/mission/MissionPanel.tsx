// The compact mission view (M01 §9): the direction, constraints and lessons the team accepted, the one proposal waiting
// for a decision, the newest notes and whether Sophia keeps notes; behind one disclosure, the rest of the notes and the
// history of notes and decisions. It reads the same MissionContext Sophia reads by voice. It is not a form: nothing
// here must be typed for the conversation to work, and an empty field is one plain line, not an empty card. It
// refreshes with the project's events (the snapshot cursor) and after each write.
import { Unsure } from '../../app/Unsure.tsx'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { MissionContext, MissionEntry, MissionFrame, MissionReceipt } from '@sophia/contracts'
import { Tag, Tip } from '@sophia/ui'
import { decideMissionChange, proposeMissionChange, setNoteConsent, setNotePolicy } from '../../api/mission.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { settles } from '../../app/came.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import { useStudioBrief } from './useStudioBrief.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { authorLabel } from '../conversation/conversation-view.ts'
import {
  AGREED_KIND,
  BRIEF_LEDE,
  citesLine,
  decidedBy,
  direction,
  missionKey,
  OUTCOME,
  pendingFocus,
  PROPOSAL_KIND,
  SAVE_DIRECTION_NOTE,
  writeControls,
  type RoomSupportState,
} from './mission-view.ts'
import { WORDS } from './brief-words.ts'
import { AddNote, MoreNotes, NewestNotes } from './MissionNotes.tsx'
import { DoneHere } from '../studio/DoneHere.tsx'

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
        <section key={kind} aria-label={WORDS.agreed[kind]}>
          <h3>{WORDS.agreed[kind]}</h3>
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

export function MissionPanel(props: Props) {
  return <ProjectMissionPanel key={JSON.stringify([props.projectId, accountOf(props.identity)])} {...props} />
}

function useBriefRead({ projectId, identity, cursor, onRevision }: Props) {
  const { mission, access } = useStudioBrief(projectId, identity, cursor)
  const last = useRef<{ generation: number; context: MissionContext } | null>(null)
  const previous = last.current?.generation === access.generation ? last.current.context : null
  const status = roomSupportStatus({
    checking: mission.isFetching || mission.isPlaceholderData,
    checked: mission.isSuccess && mission.data.roomNotesAvailable === true,
    paused: mission.isPaused,
  })
  useEffect(() => {
    if (access.denied) {
      last.current = null
      return
    }
    if (!mission.data || !mission.isSuccess || mission.isPlaceholderData || mission.isFetching) return
    const known = last.current?.generation === access.generation ? last.current.context : null
    last.current = {
      generation: access.generation,
      context: waitForRoomNotes(mission.data, status === 'checked' ? null : known),
    }
    onRevision?.(mission.data.ledgerRevision)
  }, [access, mission.data, mission.isSuccess, mission.isPlaceholderData, mission.isFetching, onRevision, status])
  return {
    ctx: access.denied ? null : briefWhileReading(mission.data ?? previous, status, previous),
    status,
    failed: mission.isError || mission.isPaused,
    placeholder: mission.isPlaceholderData,
    denied: access.denied,
    generation: access.generation,
    retry: () => void mission.refetch(),
  }
}

function roomSupportStatus({
  checking,
  checked,
  paused,
}: {
  checking: boolean
  checked: boolean
  paused: boolean
}): RoomSupportState {
  if (paused) return 'unverified'
  if (checking) return 'checking'
  return checked ? 'checked' : 'unverified'
}

function ProjectMissionPanel(props: Props) {
  const brief = useBriefRead(props)
  if (!brief.ctx) return <BriefStatus brief={brief} ctx={null} />
  return <BriefContents key={brief.generation} {...props} brief={brief} context={brief.ctx} />
}

const Lede = () => (WORDS.first === null ? <p className="mission-lede muted">{BRIEF_LEDE}</p> : <h3>{WORDS.first}</h3>)

/** On the pilot what is proposed is right under what it would take the place of. */
function InTurn({ agreed, pending }: { agreed: MissionContext['constraints']; pending: ReactNode }) {
  const all = agreed.length > 0 && <Agreed agreed={agreed} />
  return WORDS.first === null ? (
    <>
      {all}
      {pending}
    </>
  ) : (
    <>
      {pending}
      {all}
    </>
  )
}

function BriefContents({
  projectId,
  identity,
  me,
  names,
  exploreNote,
  nativeDesign,
  brief,
  context,
}: Props & {
  brief: ReturnType<typeof useBriefRead>
  context: MissionContext
}) {
  const [frozen, freeze] = useState<MissionContext | null>(null)
  const [editors, setEditors] = useState<ReadonlySet<string>>(new Set())
  const editing = (id: string, on: boolean) => {
    if (on && editors.size === 0) freeze(withoutRoomNotes(context))
    const next = new Set(editors)
    if (on) next.add(id)
    else next.delete(id)
    setEditors(next)
    if (next.size === 0) freeze(null)
  }
  const ctx = liveRoomNotes(frozen, context)
  const parts = { ctx, projectId, identity, me, names, onEditing: editing, exploreNote, roomSupport: brief.status }
  return (
    <section className="mission" data-first={WORDS.first !== null || undefined}>
      <Lede />
      <DirectionLine ctx={ctx} />
      <BriefStatus brief={brief} ctx={ctx} />
      {nativeDesign?.(brief.placeholder || brief.failed || frozen ? null : context.mission)}
      {ctx.capabilities.propose.available && <EditDirection {...parts} readFailed={brief.failed} />}
      {frozen && context.ledgerRevision > frozen.ledgerRevision && (
        <p className="muted">
          The brief changed. Your edit is kept; review the latest version after saving or cancelling.
        </p>
      )}
      <InTurn agreed={ctx.constraints} pending={<PendingDecision {...parts} />} />
      <NewestNotes {...parts} />
      {ctx.capabilities.recordNote.available && <AddNote {...parts} />}
      <NoteConsent ctx={ctx} projectId={projectId} identity={identity} />
      <MoreNotes {...parts} decisions={<Decided ctx={ctx} me={me} names={names} />}>
        <CaptureOff ctx={ctx} projectId={projectId} identity={identity} />
      </MoreNotes>
    </section>
  )
}

function withoutRoomNotes(ctx: MissionContext): MissionContext {
  return {
    ...ctx,
    entries: ctx.entries.filter((entry) => !entry.roomOrigin),
    history: ctx.history.filter((entry) => !entry.roomOrigin),
  }
}

const hasRoomNotes = (ctx: MissionContext) => [...ctx.entries, ...ctx.history].some((entry) => entry.roomOrigin)

const redactedRoomNotes = (notes: readonly MissionEntry[]) =>
  notes.flatMap((entry) =>
    entry.roomOrigin ? [{ ...entry, text: null, sha256: null, roomOrigin: { ...entry.roomOrigin, sha256: null } }] : [],
  )

/** Keep the exact IDs and attribution of the last read while checking the source again. */
function waitForRoomNotes(ctx: MissionContext, last: MissionContext | null): MissionContext {
  const ordinary = withoutRoomNotes(ctx)
  const known = hasRoomNotes(ctx) ? ctx : last
  return {
    ...ordinary,
    entries: ordinary.entries.concat(redactedRoomNotes(known?.entries ?? [])),
    history: ordinary.history.concat(redactedRoomNotes(known?.history ?? [])),
  }
}

function briefWhileReading(ctx: MissionContext | null, status: RoomSupportState, last: MissionContext | null) {
  return ctx && status !== 'checked' ? waitForRoomNotes(ctx, last) : ctx
}

/** Room notes always use the current read, including while another note or the Brief is being edited. */
function liveRoomNotes(frozen: MissionContext | null, latest: MissionContext): MissionContext {
  if (!frozen) return latest
  return {
    ...frozen,
    entries: frozen.entries.concat(latest.entries.filter((entry) => entry.roomOrigin)),
    history: frozen.history.concat(latest.history.filter((entry) => entry.roomOrigin)),
    pending: latest.pending,
  }
}

function BriefStatus({ brief, ctx }: { brief: ReturnType<typeof useBriefRead>; ctx: MissionContext | null }) {
  if (ctx && hasRoomNotes(ctx)) return <RoomSupportNotice status={brief.status} retry={brief.retry} />
  if (brief.denied)
    return (
      <p className="mission muted" role="status">
        You don’t have access to this Brief.
      </p>
    )
  if (brief.failed) return <BriefReadNotice retry={brief.retry} />
  return null
}

function BriefReadNotice({ retry }: { retry?: (() => void) | undefined }) {
  return (
    <p className="mission muted" role="status">
      The brief couldn’t be read just now. {retry && <ReadAgain retry={retry} />}
    </p>
  )
}

function ReadAgain({ retry }: { retry: () => void }) {
  return (
    <button type="button" className="text-button" onClick={retry}>
      Retry brief
    </button>
  )
}

function RoomSupportNotice({ status, retry }: { status: RoomSupportState; retry: () => void }) {
  if (status === 'checked') return null
  return (
    <p className="muted" role="status">
      {status === 'checking' ? 'Checking supporting Room notes…' : 'Couldn’t check supporting Room notes.'}{' '}
      {status === 'unverified' && <ReadAgain retry={retry} />}
    </p>
  )
}

function citesRoom(ctx: MissionContext, decision: Pick<MissionContext['decided'][number], 'supportingEntryIds'>) {
  return [...ctx.entries, ...ctx.history].some(
    (entry) => entry.roomOrigin && decision.supportingEntryIds.includes(entry.id),
  )
}

/** The brief the team accepted, or how a new project begins; nothing while there is none to show. */
function DirectionLine({ ctx }: { ctx: MissionContext }) {
  const aim = direction(ctx)
  if (!aim) return null
  const accepted = ctx.decided.find((decision) => decision.id === ctx.mission?.decisionId)
  const cites = accepted && citesRoom(ctx, accepted) ? citesLine(ctx, accepted) : null
  return (
    <>
      <p className="mission-direction">
        <span className={aim.accepted ? '' : 'muted'}>{aim.statement}</span>
        {aim.purpose && <span className="mission-purpose muted">{aim.purpose}</span>}
      </p>
      {cites && <p className="muted">{cites}</p>}
    </>
  )
}

interface PartProps {
  ctx: MissionContext
  projectId: string
  identity: Identity
  me: string
  names: ReadonlyMap<string, string>
  roomSupport: RoomSupportState
}

function useDirectionEdit({ ctx, projectId, identity, onEditing }: DirectionProps) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const queryClient = useQueryClient()
  const write = useAdmission<{ statement: string; supportingEntryIds: string[] }, MissionReceipt>(
    async (key, proposal) => {
      const receipt = await proposeMissionChange(identity.token, projectId, key, {
        kind: 'mission',
        ...proposal,
        purpose: ctx.mission?.purpose ?? null,
        destination: ctx.mission?.destination ?? null,
        origin: ctx.mission?.origin ?? null,
        supersedesDecisionId: ctx.mission?.decisionId ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: missionKey(projectId) })
      return receipt
    },
  )
  const controls = writeControls(write.state.status)
  const close = () => {
    setOpen(false)
    onEditing('direction', false)
  }
  const save = async () => {
    if (await write.submit({ statement: text.trim(), supportingEntryIds: selected })) close()
  }
  const retry = async () => {
    if (await write.retry()) close()
  }
  const begin = () => {
    setText(ctx.mission?.statement ?? '')
    setSelected([])
    setOpen(true)
    onEditing('direction', true)
  }
  const toggle = (id: string) => {
    setSelected((ids) => (ids.includes(id) ? ids.filter((entryId) => entryId !== id) : [...ids, id]))
  }
  return { open, text, setText, selected, toggle, write, controls, close, save, retry, begin }
}

type DirectionProps = {
  ctx: MissionContext
  projectId: string
  identity: Identity
  onEditing: (id: string, on: boolean) => void
  roomSupport: RoomSupportState
  readFailed: boolean
}

function EditDirection(props: DirectionProps) {
  const { ctx, roomSupport, readFailed } = props
  const { open, text, setText, selected, toggle, write, controls, close, save, retry, begin } = useDirectionEdit(props)
  // Who accepts it, said in Save's tip and to a screen reader, not as a sentence under it («Say less»: Codex on #331).
  const noteId = useId()
  if (!open)
    return (
      <button type="button" className="text-button" onClick={begin}>
        {ctx.mission ? WORDS.edit : WORDS.add}
      </button>
    )
  const notes = ctx.entries.filter((entry) => entry.roomOrigin?.state === 'current')
  const checked = roomSupport === 'checked'
  const missing = checked ? selected.filter((id) => !notes.some((entry) => entry.id === id)) : []
  const waitingForSelection = !checked && selected.length > 0
  const blocked = readFailed || missing.length > 0 || waitingForSelection
  return (
    <div className="mission-edit">
      <label htmlFor="brief-direction">Brief</label>
      <textarea id="brief-direction" value={text} maxLength={2000} rows={3} onChange={(e) => setText(e.target.value)} />
      <RoomNotePicker
        notes={notes}
        selected={selected}
        disabled={!controls.canSubmit || !checked}
        status={roomSupport}
        missing={missing}
        toggle={toggle}
      />
      <div className="control-row">
        <button
          type="button"
          className="pill has-tip"
          aria-describedby={noteId}
          disabled={!text.trim() || !controls.canSubmit || blocked}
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
          <Unsure
            disabled={waitingForSelection}
            onRetry={() => void retry()}
            today={
              <button type="button" className="text-button" disabled={waitingForSelection} onClick={() => void retry()}>
                Not confirmed: try again
              </button>
            }
          />
        )}
      </div>
      {write.state.status === 'rejected' && <p role="status">{write.state.error.message}</p>}
    </div>
  )
}

function RoomNotePicker({
  notes,
  selected,
  disabled,
  status,
  missing,
  toggle,
}: {
  notes: MissionEntry[]
  selected: string[]
  disabled: boolean
  status: RoomSupportState
  missing: string[]
  toggle: (id: string) => void
}) {
  if (notes.length === 0 && selected.length === 0) return null
  return (
    <fieldset className="mission-room-support" disabled={disabled} aria-busy={status === 'checking' || undefined}>
      <legend>Supporting Room notes</legend>
      {notes.map((entry) => (
        <label key={entry.id}>
          <input
            type="checkbox"
            checked={selected.includes(entry.id)}
            disabled={selected.length >= 8 && !selected.includes(entry.id)}
            onChange={() => toggle(entry.id)}
          />
          <span>
            {entry.text && <>{entry.text} · </>}
            <span className="muted">{entry.roomOrigin?.authorName ?? 'A member'}</span>
          </span>
        </label>
      ))}
      {missing.length > 0 && (
        <button type="button" className="text-button" onClick={() => missing.forEach(toggle)}>
          Remove unavailable notes
        </button>
      )}
    </fieldset>
  )
}

function canAcceptProposal(
  ctx: MissionContext,
  proposal: MissionContext['pending'][number],
  roomSupport: RoomSupportState,
) {
  return !proposal.stale && (roomSupport === 'checked' || !citesRoom(ctx, proposal))
}

interface Choice {
  proposalId: string
  revision: number
  decision: 'accept' | 'reject'
}

/** As their Home had it, and what they answered. */
const answeredOn = ({ id, kind, statement }: MissionContext['pending'][number], decision: Choice['decision']) => ({
  id: `proposal:${id}`,
  words: `${PROPOSAL_KIND[kind]}: “${statement}”`,
  done: decision === 'accept' ? 'Accepted' : 'Not accepted',
})

/** The newest pending proposal, who proposed it, and the member's own Accept or Reject when they may decide. */
function PendingDecision(props: PartProps) {
  const [answered, setAnswered] = useState<Choice['decision'] | null>(null)
  const focus = pendingFocus(props.ctx)
  if (focus) return <Proposal {...props} {...focus} onAnswered={setAnswered} />
  return answered && WORDS.first !== null ? (
    <DoneHere projectId={props.projectId} says={WORDS.answered[answered]} />
  ) : null
}

type Focus = NonNullable<ReturnType<typeof pendingFocus>>
type Answered = (decision: Choice['decision']) => void

/** Its answer goes with one key: after no reply only Try again (the same key) is offered, as a fresh Accept could decide twice. */
function useAnswer({ projectId, identity }: PartProps, proposal: Focus['proposal'], onAnswered: Answered) {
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
  const choose = async (decision: Choice['decision']) => {
    if (!(await decide.submit({ proposalId: proposal.id, revision: proposal.revision, decision }))) return
    onAnswered(decision)
    settles(answeredOn(proposal, decision))
  }
  return { decide, choose, controls: writeControls(decide.state.status) }
}

function Proposal(props: PartProps & Focus & { onAnswered: Answered }) {
  const { ctx, me, names, roomSupport, proposal, alternatives, onAnswered } = props
  const { decide, choose, controls } = useAnswer(props, proposal, onAnswered)
  const canAccept = canAcceptProposal(ctx, proposal, roomSupport)
  const cites = citesLine(ctx, proposal)
  return (
    <div className="mission-pending">
      <span className="eyebrow">{PROPOSAL_KIND[proposal.kind]}</span>
      <p>{proposal.statement}</p>
      {cites && <p className="muted">{cites}</p>}
      <p className="muted">
        Proposed by {authorLabel(proposal.proposedBy, me, names, proposal.proposedByName ?? null)}
        {alternatives > 0 ? `; ${String(alternatives)} other proposal${alternatives > 1 ? 's' : ''} pending` : ''}.
        {proposal.stale ? ' The brief or its supporting notes changed. This proposal can’t be accepted.' : ''}
      </p>
      {ctx.capabilities.decide.available && (
        <div className="control-row">
          <button
            type="button"
            className="pill primary"
            disabled={!controls.canSubmit || !canAccept}
            onClick={() => void choose('accept')}
          >
            {WORDS.accept}
          </button>
          <button type="button" className="pill" disabled={!controls.canSubmit} onClick={() => void choose('reject')}>
            {WORDS.reject(proposal.kind, ctx.mission !== null)}
          </button>
        </div>
      )}
      <p className="outcome" role="status" aria-live="polite">
        {decide.state.status === 'unknown' && (
          <Unsure
            onRetry={() => void decide.retry()}
            today={
              <>
                <Tag tone="amber">Not confirmed</Tag>
                <button type="button" className="text-button" onClick={() => void decide.retry()}>
                  Try again
                </button>
              </>
            }
          />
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

type PolicyProps = Omit<PartProps, 'me' | 'names' | 'roomSupport'>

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
  const line = WORDS.policy(ctx.notePolicy)
  const off = ctx.notePolicy.capture === 'off'
  const accepted = ctx.notePolicy.consent === 'accepted'
  const choose = () => change(() => setNoteConsent(identity.token, projectId, accepted ? 'declined' : 'accepted'))
  const turnOn = () =>
    change(() =>
      setNotePolicy(identity.token, projectId, { capture: 'automatic', expectedRevision: ctx.notePolicy.revision }),
    )
  return (
    <div className="mission-policy">
      {WORDS.tag !== null && <Tag tone={line.tone}>{WORDS.tag}</Tag>}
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
