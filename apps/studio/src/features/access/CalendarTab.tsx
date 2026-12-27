// The room's calendar: put a session on it (in your own time zone) and take one off. The room shows how long
// until it begins; invitations do not carry sessions yet, and the tab says so rather than promise it. The form
// says when a time overlaps another session, and after scheduling it moves on, so a second click is no twin.
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { RoomSession, SessionCreate } from '@sophia/contracts'
import { ConfirmButton, Segmented } from '@sophia/ui'
import { cancelSession, scheduleSession } from '../../api/access.ts'
import { useAdmission, type AdmissionState } from '../../api/useAdmission.ts'
import { grows } from '../../app/panel/worn.ts'
import { slotsFrom } from '../../app/soon.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import {
  admissionLabel,
  clashWith,
  countdown,
  formSlot,
  plannedSession,
  scheduleLines,
  sessionFromForm,
  sessionLabel,
} from './access-view.ts'
import { AdmissionNote } from './AdmissionNote.tsx'
import { canInvite, type SheetContext } from './useAccess.ts'
import { clock } from '../../app/time-words.ts'
import { useNow } from '../../app/use-now.ts'

const DURATIONS = [30, 45, 60, 90] as const
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** The zone as people say it ("Atlantic Time"), not its identifier ("Etc/GMT+4"). */
function zoneName(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'longGeneric' }).formatToParts(new Date())
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? zone()
  } catch {
    return zone()
  }
}

/** Today's date and the next half hour, as the form's starting values. */
function nextSlot(): { date: string; time: string } {
  const d = new Date(Date.now() + 30 * 60_000)
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0)
  return formSlot(d)
}

/** What it begins with: in the panel, the first of the times it offers. */
function firstSlot(): { date: string; time: string } {
  const [first] = grows() ? slotsFrom(new Date(), zone(), '', 1) : []
  return first ? slotOf(first.session) : nextSlot()
}

/** A time that is offered, in the form's fields: the same hour as its own words say. */
function slotOf({ startsAt }: Pick<SessionCreate, 'startsAt'>): { date: string; time: string } {
  const from = new Date(startsAt)
  return { ...formSlot(from), time: clock(from) }
}

export function CalendarTab({ context }: { context: SheetContext }) {
  const queryClient = useQueryClient()
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: snapshotKey(context.projectId, context.identity.name) })
  const editable = canInvite(context.membership)
  return (
    <section className="sheet-tab-body" aria-label="Calendar">
      {grows() ? (
        <p className="sheet-lead">Everyone in the project sees it on their day.</p>
      ) : (
        <p className="sheet-lead">
          When the room meets, in your time ({zoneName()}). Everyone in the room sees what’s next; invitations don’t
          include sessions yet.
        </p>
      )}
      {editable ? (
        <SessionForm context={context} onScheduled={refresh} />
      ) : (
        <p className="sheet-status">Only editors and admins set the calendar.</p>
      )}
      <SessionList sessions={context.sessions} token={context.identity.token} editable={editable} onChange={refresh} />
    </section>
  )
}

interface SessionFields {
  title: string
  date: string
  time: string
  minutes: number
}

function SessionForm({ context, onScheduled }: { context: SheetContext; onScheduled: () => void }) {
  const [form, setForm] = useState<SessionFields>(() => ({ title: 'Room session', ...firstSlot(), minutes: 60 }))
  const schedule = useAdmission<SessionCreate, RoomSession>((key, body) =>
    scheduleSession(context.identity.token, context.projectId, key, body),
  )
  const set = (patch: Partial<SessionFields>) => setForm((f) => ({ ...f, ...patch }))
  const scheduled = (created: RoomSession | undefined) => {
    if (!created) return
    set(formSlot(new Date(created.endsAt)))
    onScheduled()
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    scheduled(await schedule.send(sessionFromForm(form, zone())))
  }
  // After no reply the session asked for is still open: its fields wait, locked, until Try again answers.
  const frozen = schedule.state.status === 'unknown'
  const planned = plannedSession(form, zone())
  const clash = planned ? clashWith(context.sessions, planned) : null
  return (
    <form className="sheet-form calendar-form" onSubmit={(e) => void submit(e)}>
      <label className="field-label" htmlFor="session-title">
        Title
      </label>
      <input
        id="session-title"
        required
        maxLength={180}
        value={form.title}
        readOnly={frozen}
        onChange={(e) => set({ title: e.target.value })}
      />
      <When form={form} set={set} frozen={frozen} said={planned !== null} />
      {planned && <WhenSaid planned={planned} />}
      <button type="submit" className="pill primary" disabled={schedule.state.status === 'sending'}>
        {admissionLabel(schedule.state.status, 'Schedule the session', 'Scheduling…')}
      </button>
      <p className="sheet-status" role="status">
        <ScheduleNote state={schedule.state} clash={clash} onRetry={() => void schedule.retry().then(scheduled)} />
      </p>
    </form>
  )
}

/** When the session starts, and for how long: one row where they fit, the date on its own row where not. */
interface WhenProps {
  form: SessionFields
  set: (patch: Partial<SessionFields>) => void
  frozen: boolean
  /** Whether the fields are read back under them (`WhenSaid`), which then describes them. */
  said: boolean
}

const WHEN_SAID = 'calendar-when-said'

/**
 * The date and time as the Studio says them (docs/plans/words-whole.md): the fields are the browser's own and follow
 * the system («06:30 PM», «12/15/2026»); under them, the same moment on the Studio's 24-hour clock, as the calendar
 * will list it.
 */
function WhenSaid({ planned }: { planned: Pick<RoomSession, 'startsAt' | 'endsAt'> }) {
  const now = useNow()
  return (
    <p id={WHEN_SAID} className="when-said">
      {sessionLabel(planned, now)}
    </p>
  )
}

const LENGTHS = DURATIONS.map((m) => ({ id: String(m), label: `${String(m)} min` }))

/** In the panel the times people usually meet at come first, a press each, and any other is asked for. */
function When(props: WhenProps) {
  const { form, set, frozen } = props
  const [slots] = useState(() =>
    slotsFrom(new Date(), zone(), '').map(({ label, session }) => ({ label, ...slotOf(session) })),
  )
  const [chosen, setChosen] = useState<string | null>(slots[0]?.label ?? null)
  if (!grows()) return <WhenFields {...props} />
  const other = chosen === null
  // Once it is on the calendar the form goes on to what is after it, and none of them is that.
  const isIt = ({ label, date, time }: (typeof slots)[number]) =>
    chosen === label && date === form.date && time === form.time
  return (
    <>
      <div className="panel-times" role="group" aria-label="When">
        {slots.map((slot) => (
          <button
            key={slot.label}
            type="button"
            className="pill"
            aria-pressed={isIt(slot)}
            disabled={frozen}
            onClick={() => {
              setChosen(slot.label)
              set({ date: slot.date, time: slot.time })
            }}
          >
            {slot.label}
          </button>
        ))}
        <button type="button" className="pill" aria-pressed={other} disabled={frozen} onClick={() => setChosen(null)}>
          Another time
        </button>
      </div>
      {other && <WhenFields {...props} />}
      <Segmented
        role="group"
        label="Length"
        items={LENGTHS}
        value={String(form.minutes)}
        onChange={(minutes) => !frozen && set({ minutes: Number(minutes) })}
      />
    </>
  )
}

function WhenFields({ form, set, frozen, said }: WhenProps) {
  const describedBy = said ? WHEN_SAID : undefined
  return (
    <div className="calendar-when">
      <input
        aria-label="Date"
        aria-describedby={describedBy}
        type="date"
        required
        value={form.date}
        disabled={frozen}
        onChange={(e) => set({ date: e.target.value })}
      />
      <input
        aria-label="Start time"
        aria-describedby={describedBy}
        type="time"
        required
        value={form.time}
        disabled={frozen}
        onChange={(e) => set({ time: e.target.value })}
      />
      {!grows() && (
        <select
          aria-label="Length"
          value={form.minutes}
          disabled={frozen}
          onChange={(e) => set({ minutes: Number(e.target.value) })}
        >
          {DURATIONS.map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

interface NoteProps {
  state: AdmissionState<SessionCreate, RoomSession>
  clash: RoomSession | null
  onRetry: () => void
}

/**
 * The form's one line: a refusal or no answer (with its retry), or what was just put on the calendar and an overlap
 * before it happens, both when both are true (scheduleLines).
 */
function ScheduleNote({ state, clash, onRetry }: NoteProps) {
  const now = useNow()
  if (state.status === 'rejected' || state.status === 'unknown')
    return <AdmissionNote state={state} onRetry={onRetry} />
  return scheduleLines(state.status === 'done' ? state.result : null, clash, now).join(' ') || null
}

interface ListProps {
  sessions: readonly RoomSession[]
  token: string
  editable: boolean
  onChange: () => void
}

function SessionList({ sessions, token, editable, onChange }: ListProps) {
  const [failed, setFailed] = useState<string | null>(null)
  const now = useNow()
  if (sessions.length === 0) return <p className="sheet-status">Nothing on the calendar yet.</p>
  const cancel = (s: RoomSession) => {
    setFailed(null)
    cancelSession(token, s.id)
      .then(onChange)
      .catch(() => setFailed(`Couldn’t cancel “${s.title}”. Try again.`))
  }
  return (
    <>
      <ul className="session-list">
        {sessions.map((s) => (
          <li key={s.id}>
            <span className="session-title">{s.title}</span>
            <span className="session-when">
              {sessionLabel(s, now)} · {countdown(s, now)}
            </span>
            {editable && (
              <ConfirmButton
                label="Cancel"
                warning="It leaves the room’s calendar for everyone."
                confirm="Cancel session"
                onConfirm={() => cancel(s)}
              />
            )}
          </li>
        ))}
      </ul>
      {failed && (
        <p className="form-error" role="alert">
          {failed}
        </p>
      )}
    </>
  )
}
