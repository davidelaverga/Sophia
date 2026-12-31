// How someone begins with Sophia (begin.ts), in Home's first piece: one thing to do, and what comes of it is on the board. Each is
// asked for by the action the Studio already has (api/client.ts, api/access.ts), one key for each asking, so one with no reply is
// never done twice.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Invitation, InvitationCreate, ProjectCreated, RoomSession, SessionCreate } from '@sophia/contracts'
import { createInvitation, scheduleSession } from '../../api/access.ts'
import { createProject } from '../../api/client.ts'
import { useAdmission, type AdmissionState } from '../../api/useAdmission.ts'
import { addressProblem, plausibleEmail } from '../../app/mail-home.ts'
import { useNow } from '../../app/use-now.ts'
import { BEGIN, invited, isReady, slotsFrom, slotsWith, unsentTo, welcomes, type Begin, type Kept } from './begin.ts'

/** As long as a project's name can be (features/personal/name-limit.ts). */
const MOST = 180
const pointer = () => window.matchMedia('(pointer: fine)').matches

interface Props {
  token: string
  name: string
  begin: Begin
  onCreated: (project: { projectId: string; title: string }) => void
  /** To what comes after it; null, there is nothing more to begin with. */
  onStep: (step: Kept['step'] | null) => void
  /** A meeting was called: from then on it can be called off. */
  onMade: (session: RoomSession) => void
}

export const saidOf = (state: AdmissionState<unknown, unknown>, unsure: string): string =>
  state.status === 'unknown' ? unsure : state.status === 'rejected' ? state.error.message : ''

interface AsksProps {
  where: string
  title: string
  /** What there is to read before what is asked. */
  before?: ReactNode
  more: string
  children: ReactNode
}
const Asks = ({ where, title, before, more, children }: AsksProps) => (
  <div className="hb-begins">
    <p className="hb-where">{where}</p>
    <h2>{title}</h2>
    {before}
    <p className="hb-teach">{more}</p>
    {children}
  </div>
)

interface WritesProps {
  label: string
  placeholder: string
  type?: 'text' | 'email'
  most?: number
  state: AdmissionState<unknown, unknown>
  words: { go: string; going: string }
  /** What is said with no reply. */
  unsure: string
  /** Whether it is well written, and why it isn't. */
  problem: (value: string) => string | null
  onSend: (value: string) => Promise<boolean>
  /** With nothing written, this is what is left to press. */
  done?: { words: string; onPress: () => void } | null | undefined
  children?: ReactNode
}

interface PressProps extends Pick<WritesProps, 'words' | 'done'> {
  sending: boolean
  again: boolean
  ready: boolean
}
/** The one press there is: to send what is written, or with nothing written and something sent, to go on. */
export function Press({ sending, again, ready, words, done }: PressProps) {
  if (done)
    return (
      <button type="button" className="hb-act" data-primary onClick={done.onPress}>
        {done.words}
      </button>
    )
  return (
    <button type="submit" className="hb-act" data-primary={ready || undefined} aria-busy={sending || undefined}>
      {sending ? words.going : again ? BEGIN.again : words.go}
    </button>
  )
}

/** One field and its press; once it has gone the field is there for another. */
function Writes(props: WritesProps) {
  const { label, placeholder, type = 'text', most, state, words, unsure, problem, onSend, done, children } = props
  const [value, setValue] = useState('')
  const [wrong, setWrong] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (pointer()) field.current?.focus({ preventScroll: true })
  }, [])
  const { status } = state
  const [sending, again] = [status === 'sending', status === 'unknown']
  const send = async () => {
    const is = value.trim()
    const why = problem(is)
    setWrong(why)
    if (why !== null || sending) return
    if (await onSend(is)) setValue('')
  }
  return (
    <form
      className="hb-acts"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      <input
        ref={field}
        className="hb-field"
        type={type}
        aria-label={label}
        placeholder={placeholder}
        maxLength={most}
        value={value}
        readOnly={sending || again}
        aria-invalid={wrong !== null || undefined}
        onChange={(e) => {
          setValue(e.target.value)
          setWrong(null)
        }}
      />
      <Press {...{ sending, again, words }} ready={problem(value.trim()) === null} done={value === '' ? done : null} />
      <p className="hb-said-of" role="status">
        {wrong ?? saidOf(state, unsure)}
      </p>
      {children}
    </form>
  )
}

const Later = ({ words, onPress }: { words: string; onPress: () => void }) => (
  <button type="button" className="hb-later" onClick={onPress}>
    {words}
  </button>
)

function Project({ token, name, onCreated }: Pick<Props, 'token' | 'name' | 'onCreated'>) {
  const { state, send } = useAdmission<string, ProjectCreated>((key, title) => createProject(token, key, title))
  const { title, more, field, ...words } = BEGIN.project
  return (
    <Asks where={welcomes(name)} {...{ title, more }}>
      <Writes
        label={title}
        placeholder={field}
        most={MOST}
        {...{ state, words }}
        unsure={BEGIN.unsure.project}
        problem={(is) => (is === '' ? 'Write its name first.' : null)}
        onSend={async (is) => {
          const made = await send(is)
          if (made) onCreated({ projectId: made.projectId, title: is })
          return made !== undefined
        }}
      />
    </Asks>
  )
}

/** It was made, but no email took it there: the link does. */
function Unsent({ email, url }: { email: string; url: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <p className="hb-said-of">
      {unsentTo(email)}{' '}
      <button
        type="button"
        className="hb-later"
        onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}
      >
        {copied ? BEGIN.people.copied : BEGIN.people.copy}
      </button>
    </p>
  )
}

function People({ token, begin, onStep }: Pick<Props, 'token' | 'onStep'> & { begin: Kept }) {
  const { state, send } = useAdmission<InvitationCreate, Invitation>((key, body) =>
    createInvitation(token, begin.projectId, key, body),
  )
  const [sent, setSent] = useState<readonly Invitation[]>([])
  const { title, another, more, field, label, alone, all, ...words } = BEGIN.people
  const last = sent.at(-1)
  return (
    <Asks where={isReady(begin.title)} title={last ? another : title} more={more}>
      {sent.map(({ id, email }) => (
        <p key={id} className="hb-invited">
          {invited(email ?? '')}
        </p>
      ))}
      {last && last.emailStatus !== 'sent' && <Unsent key={last.id} email={last.email ?? ''} url={last.url} />}
      <Writes
        type="email"
        {...{ label, state, words }}
        unsure={BEGIN.unsure.people}
        placeholder={field}
        problem={(is) => (plausibleEmail(is) ? null : addressProblem(is))}
        onSend={async (email) => {
          const made = await send({ kind: 'member', role: 'editor', email })
          if (made) setSent((was) => [...was, { ...made, email }])
          return made !== undefined
        }}
        done={last ? { words: all, onPress: () => onStep('meets') } : null}
      >
        {!last && <Later words={alone} onPress={() => onStep('meets')} />}
      </Writes>
    </Asks>
  )
}

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

interface MeetsProps {
  token: string
  projectId: string
  where: string
  words: Readonly<Record<'title' | 'more' | 'session' | 'later', string>>
  onMade: (session: RoomSession) => void
  onLater: () => void
  /** What there is to read before that, and the press that opens it here. */
  read?: { words: string; is: ReactNode }
}
/**
 * When they meet: three times people meet at, a press each; it is on everyone's day at once. One that was asked for and nobody has
 * heard of is still open, and only that one can be pressed again: any other press would ask for it, and not for its own.
 */
export function Meets({ token, projectId, where, words, onMade, onLater, read }: MeetsProps) {
  const { state, send } = useAdmission<SessionCreate, RoomSession>((key, body) =>
    scheduleSession(token, projectId, key, body),
  )
  const now = new Date(useNow(60_000))
  const { title, more, session, later } = words
  const [reads, setReads] = useState(false)
  const out = state.status === 'sending'
  const open = out || state.status === 'unknown' ? state.args : null
  const slots = slotsWith(slotsFrom(now, zone(), session), open, now)
  return (
    <Asks {...{ where, title, more }} before={reads && read?.is}>
      <div className="hb-acts hb-slots" role="group" aria-label={title}>
        {slots.map(({ label, session: at }) => {
          const asked = open?.startsAt === at.startsAt
          const off = out || (open !== null && !asked)
          return (
            <button
              key={at.startsAt}
              type="button"
              className="hb-act"
              data-primary={asked || undefined}
              aria-disabled={off || undefined}
              onClick={() => {
                if (!off) void send(at).then((made) => made && onMade(made))
              }}
            >
              {out && asked ? BEGIN.meets.going : label}
            </button>
          )
        })}
        <p className="hb-said-of" role="status">
          {saidOf(state, BEGIN.unsure.meets)}
        </p>
        <p className="hb-laters">
          {read && !reads && <Later words={read.words} onPress={() => setReads(true)} />}
          <Later words={later} onPress={onLater} />
        </p>
      </div>
    </Asks>
  )
}

export function BeginStep(props: Props) {
  const { begin } = props
  if (begin.step === 'project') return <Project {...props} />
  return begin.step === 'people' ? (
    <People key={begin.projectId} {...props} begin={begin} />
  ) : (
    <Meets
      token={props.token}
      projectId={begin.projectId}
      where={isReady(begin.title)}
      words={BEGIN.meets}
      onMade={(session) => {
        props.onMade(session)
        props.onStep(null)
      }}
      onLater={() => props.onStep(null)}
    />
  )
}
