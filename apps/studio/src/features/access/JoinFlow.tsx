// /join#<token>: someone opened an invitation link. The page says where it leads (a public preview), then
// either lets a guest ask to come in (their name, the lobby, the call) or signs an invited member in and adds
// them to the project. The token stays in the fragment and reaches the API only in request bodies.
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Button, Field } from '@sophia/ui'
import type { InvitationPreview, LobbyEntry } from '@sophia/contracts'
import { acceptInvitation, getLobbyEntry, knockRoom, previewInvitation } from '../../api/access.ts'
import { ApiError } from '../../api/client.ts'
import { authMode, currentToken, guestAccessToken, sendInvitedSignIn, type AuthState } from '../../app/auth.ts'
import { EMAIL_NOT_CONFIRMED, FIRST_EMAIL_NOT_CONFIRMED } from '../../app/auth-words.ts'
import { SIGN_OUT_FAILED } from '../../app/sign-out.ts'
import { useDocumentTitle } from '../../app/document-title.ts'
import { devIdentities, type Identity } from '../../app/dev-identity.ts'
import { sendInTime } from '../../app/send-again.ts'
import { Centered, CodeForm, HomeLink, LegalLine, SlowNote } from '../../app/SignIn.tsx'
import type { ScreenLight } from '../../app/way.ts'
import {
  acceptFailure,
  askAgainIn,
  clock,
  DOOR_CLOSED,
  freshJoinToken,
  openingHold,
  readJoinToken,
  sessionNote,
  waitWords,
  withoutToken,
} from './access-view.ts'
import { GuestRoom, VisitEnd } from './GuestRoom.tsx'
import { useNow } from '../../app/use-now.ts'
import { rememberWelcome } from './welcome.ts'

interface Props {
  auth: AuthState
  onChooseDev: (identity: Identity) => void
  /** Resolves false when the sign-out failed and this device is still signed in (App's `leaving`). */
  onSignOut: () => Promise<boolean>
  onOpenProject: (projectId: string) => void
}

const CLOSED: Record<Exclude<InvitationPreview['state'], 'open'>, string> = {
  expired: 'This invitation has expired. Ask for a new link.',
  revoked: 'This link was closed by the room. Ask for a new one.',
  used_up: 'This link has been used as many times as it allows. Ask for a new one.',
}

/**
 * The link's token, kept on this device for an hour: the sign-in email's own link opens a new tab, which comes
 * back to /join without the fragment and must still find it. Once the invitation did its job, it is dropped.
 */
const PENDING = 'sophia.join'

function joinToken(): string | null {
  const fromLink = readJoinToken(window.location.hash)
  try {
    if (fromLink) localStorage.setItem(PENDING, JSON.stringify({ token: fromLink, at: Date.now() }))
    return fromLink ?? freshJoinToken(localStorage.getItem(PENDING), Date.now())
  } catch {
    return fromLink // storage unavailable: the link itself still works
  }
}

function forgetJoinToken(): void {
  try {
    localStorage.removeItem(PENDING)
  } catch {
    // storage unavailable: nothing was kept
  }
}

/** Only the API's own refusal means the link is bad; a network failure or an outage says nothing about it. */
const linkRefused = (err: Error) => err instanceof ApiError && err.status < 500

/**
 * A guest's knock signs them in, and what the page reads is then asked for again as theirs (App.tsx): the visit that has
 * begun goes on, whatever the link says by now, which may be that it was used.
 */
function useVisit(preview: InvitationPreview | undefined): InvitationPreview | null {
  const visit = useRef<InvitationPreview | null>(null)
  if (preview?.kind === 'guest' && preview.state === 'open') visit.current ??= preview
  return visit.current
}

export function JoinFlow({ auth, onChooseDev, onSignOut, onOpenProject }: Props) {
  const [token] = useState(joinToken)
  const preview = useQuery({
    queryKey: ['join-preview', token],
    queryFn: () => previewInvitation(token ?? ''),
    enabled: !!token,
    retry: false,
  })
  const visit = useVisit(preview.data)
  if (!token) return <MissingToken auth={auth} />
  const identity = auth.status === 'signed_in' ? auth.identity : null
  if (visit) return <GuestJoin preview={visit} token={token} identity={identity} />
  if (preview.isPending) {
    return (
      <Centered title="Opening the room…" busy>
        <SlowNote />
      </Centered>
    )
  }
  if (preview.isError && !linkRefused(preview.error)) return <Unreachable onRetry={() => void preview.refetch()} />
  if (preview.isError) return <Closed text="This link does not open a room. Ask for a new one." />
  if (preview.data.state !== 'open') return <Closed text={CLOSED[preview.data.state]} />
  return (
    <MemberJoin
      preview={preview.data}
      token={token}
      // A leftover guest session is no account: a member invitation still asks them to sign in.
      identity={identity?.role === 'guest' ? null : identity}
      onChooseDev={onChooseDev}
      onSignOut={onSignOut}
      onOpenProject={onOpenProject}
    />
  )
}

function Closed({ text }: { text: string }) {
  return (
    <Centered title={DOOR_CLOSED}>
      <p>{text}</p>
      <HomeLink />
    </Centered>
  )
}

/** No token on this device: what that most likely means, by who is in, and the way on (`withoutToken`). */
function MissingToken({ auth }: { auth: AuthState }) {
  const { title, text } = withoutToken(auth)
  return (
    <Centered title={title}>
      <p>{text}</p>
      <HomeLink />
    </Centered>
  )
}

function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <Centered title="Can’t reach Sophia">
      <p>Your link is probably fine. Check your connection and try again.</p>
      <button type="button" className="pill" onClick={onRetry}>
        Try again
      </button>
    </Centered>
  )
}

function SessionNote({ preview }: { preview: InvitationPreview }) {
  const now = useNow(30_000)
  if (!preview.session) return null
  const { what, when } = sessionNote(preview.session, now)
  return (
    <p className="join-session">
      {what} · <span className="join-session-when">{when}</span>
    </p>
  )
}

type GuestStep =
  | { step: 'name'; error: string | null }
  | { step: 'knocking' }
  | { step: 'waiting'; entry: LobbyEntry; accessToken: string }
  | { step: 'in'; entry: LobbyEntry; accessToken: string }
  /** The guest stopped waiting: the page lets go of the lobby. */
  | { step: 'gone' }

/** Knocking: a guest session (or the signed-in person's), then the lobby entry; the link has done its job. */
function useKnock(token: string, identity: Identity | null) {
  const [state, setState] = useState<GuestStep>({ step: 'name', error: null })
  const knock = async (name: string) => {
    setState({ step: 'knocking' })
    try {
      const accessToken = await guestAccessToken(identity)
      const entry = await knockRoom(accessToken, token, name)
      forgetJoinToken()
      // Let in at once or later, the wait's screen opens the door: her light forms the mark, then the room.
      setState({ step: 'waiting', entry, accessToken })
    } catch (err: unknown) {
      setState({ step: 'name', error: err instanceof Error ? err.message : 'Could not knock.' })
    }
  }
  return { state, setState, knock }
}

function GuestJoin({
  preview,
  token,
  identity,
}: {
  preview: InvitationPreview
  token: string
  identity: Identity | null
}) {
  const { state, setState, knock } = useKnock(token, identity)
  const [name, setName] = useState('')
  // Without an account, the visit is an anonymous session that must not outlive it on a shared device. After a
  // reload that session is signed in, but it is still a guest's.
  const anonymous = !identity || identity.role === 'guest'
  if (state.step === 'in') {
    return (
      <GuestRoom
        accessToken={state.accessToken}
        entry={state.entry}
        projectTitle={preview.projectTitle}
        anonymous={anonymous}
      />
    )
  }
  if (state.step === 'gone') return <LeftLobby anonymous={anonymous} />
  if (state.step === 'waiting') {
    return (
      <Waiting
        preview={preview}
        token={token}
        entry={state.entry}
        accessToken={state.accessToken}
        anonymous={anonymous}
        onIn={(entry) => setState({ ...state, step: 'in', entry })}
        onLeave={() => setState({ step: 'gone' })}
      />
    )
  }
  return (
    <Centered title={`${inviter(preview)} invited you to the room`}>
      <p>
        “{preview.projectTitle}” is a room where people and Sophia think together. Say your name, and someone inside
        lets you in.
      </p>
      <SessionNote preview={preview} />
      <KnockForm
        name={name}
        onName={setName}
        busy={state.step === 'knocking'}
        error={state.step === 'name' ? state.error : null}
        onKnock={(e) => {
          e.preventDefault()
          void knock(name.trim())
        }}
      />
    </Centered>
  )
}

/** The guest stopped waiting. There is no way to take a knock back yet, so the page says what stays behind. */
function LeftLobby({ anonymous }: { anonymous: boolean }) {
  return (
    <VisitEnd
      title="You left the lobby"
      body="You’re no longer waiting. Your name may stay in the room’s lobby until someone answers it."
      anonymous={anonymous}
      again="Ask again"
    />
  )
}

interface KnockProps {
  name: string
  onName: (name: string) => void
  busy: boolean
  error: string | null
  onKnock: (e: React.FormEvent) => void
}

function KnockForm({ name, onName, busy, error, onKnock }: KnockProps) {
  return (
    <>
      <Field as="form" size="lg" onSubmit={onKnock}>
        <label htmlFor="guest-name" className="sr-only">
          Your name
        </label>
        <input
          id="guest-name"
          required
          maxLength={60}
          autoComplete="name"
          placeholder="Your name"
          value={name}
          onChange={(e) => onName(e.target.value)}
        />
        <button type="submit" className="pill primary" disabled={busy || !name.trim()}>
          {busy ? 'Knocking…' : 'Ask to come in'}
        </button>
      </Field>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

const inviter = (p: InvitationPreview) => {
  const local = p.inviterName?.split('@')[0] ?? 'Someone'
  const word = local.split(/[.\-_+\s]/)[0] || local
  return word.charAt(0).toUpperCase() + word.slice(1)
}

/**
 * How often the guest's page asks where it stands: briskly while waiting, and still (slower) once declined,
 * so a "Let in instead" from inside reaches them. Blocked and admitted end the polling.
 */
const POLL_MS: Partial<Record<LobbyEntry['status'], number>> = { waiting: 2500, denied: 5000 }
/** Missed polls in a row before the guest is told Sophia is out of reach (a single miss is retried quietly). */
const MISSES_TO_SAY = 3
const TITLE: Partial<Record<LobbyEntry['status'], string>> = {
  waiting: 'Waiting to be let in · Sophia',
  denied: 'Not let in yet · Sophia',
  admitted: 'You’re let in · Sophia',
}

/** While the guest waits, her light at rest breathes deeper and slower (guest-light-opens.md). */
const WAITING_LIGHT: ScreenLight = { mode: 'rest', attention: null, waiting: true }
/** Let in, the same light condenses into the mark, as a sign-in once through does, before the room. */
const OPENING_LIGHT: ScreenLight = { mode: 'rest', attention: null, formed: { from: null } }

/** Let in: the mark forms on the wait's own screen, then the room comes (none of it with less motion asked for). */
function useOpening(opening: LobbyEntry | null, onIn: (e: LobbyEntry) => void) {
  const latest = useRef(onIn)
  useEffect(() => {
    latest.current = onIn
  })
  useEffect(() => {
    if (!opening) return undefined
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t = setTimeout(() => latest.current(opening), openingHold(reduced))
    return () => clearTimeout(t)
  }, [opening])
}

/** The guest's own entry, polled with the session's current token, so a wait longer than a token's life still ends. */
function useOwnEntry(entry: LobbyEntry, accessToken: string, onIn: (e: LobbyEntry) => void) {
  const [current, setCurrent] = useState(entry)
  const [misses, setMisses] = useState(0)
  useEffect(() => {
    const every = POLL_MS[current.status]
    if (!every) return undefined
    const t = setInterval(() => {
      void currentToken(accessToken)
        .then((fresh) => getLobbyEntry(fresh, current.id))
        .then((next) => {
          setMisses(0)
          return next.status === 'admitted' ? onIn(next) : setCurrent(next)
        })
        .catch(() => setMisses((n) => n + 1)) // retried by the next poll
    }, every)
    return () => clearInterval(t)
  }, [accessToken, current, onIn])
  return { current, setCurrent, misses }
}

interface WaitingProps {
  preview: InvitationPreview
  /** The invitation, to ask again after a decline. */
  token: string
  entry: LobbyEntry
  accessToken: string
  anonymous: boolean
  onIn: (e: LobbyEntry) => void
  /** The guest gives up the wait. */
  onLeave: () => void
}

/**
 * The lobby from the outside: a quiet wait that ends as soon as someone inside decides, or when the guest stops
 * waiting. No wait is a screen without a way out.
 */
function Waiting({ preview, token, entry, accessToken, anonymous, onIn, onLeave }: WaitingProps) {
  const [opening, setOpening] = useState<LobbyEntry | null>(entry.status === 'admitted' ? entry : null)
  const { current, setCurrent, misses } = useOwnEntry(entry, accessToken, setOpening)
  useOpening(opening, onIn)
  const { waited, noAnswer } = waitWords(current.requestedAt, useNow(30_000))
  useDocumentTitle(TITLE[opening ? 'admitted' : current.status] ?? null)
  // The same screen, so the light carries on from breathing to forming the mark instead of starting again.
  if (opening) return <Centered title="You’ve been let in" light={OPENING_LIGHT} />
  if (current.status === 'blocked') return <Blocked preview={preview} anonymous={anonymous} />
  if (current.status === 'denied') {
    const askAgain = async () => {
      const next = await knockRoom(await currentToken(accessToken), token, current.displayName)
      if (next.status === 'admitted') onIn(next)
      else setCurrent(next)
    }
    return <Declined preview={preview} entry={current} onAskAgain={askAgain} onLeave={onLeave} />
  }
  return (
    <Centered
      title={`Waiting to be let in, ${current.displayName}`}
      above={waited && <WaitedFor words={waited} />}
      light={WAITING_LIGHT}
      busy
    >
      <p>
        You’re in the lobby of <strong className="join-place">{preview.projectTitle}</strong>. Keep this tab open: it
        changes the moment someone lets you in.
      </p>
      {noAnswer && <p>{noAnswer}</p>}
      {misses >= MISSES_TO_SAY && <p className="form-error">Can’t reach Sophia right now. Still trying…</p>}
      <SessionNote preview={preview} />
      <Button kind="pill" onClick={onLeave}>
        Stop waiting
      </Button>
    </Centered>
  )
}

/** How long the guest has waited, over the title: it moves each minute, unannounced (not a live region). */
function WaitedFor({ words }: { words: string }) {
  return <p className="join-waited">{words}</p>
}

/** Seconds left before asking again, ticking each second while there are any. */
function useAskAgainIn(decidedAt: string | null): number {
  const [now, setNow] = useState(() => Date.now())
  const left = askAgainIn(decidedAt, now)
  const counting = left > 0
  useEffect(() => {
    if (!counting) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [counting])
  return left
}

/** Declined is for now: the guest may ask again after a minute, and the page stays in touch meanwhile. */
function Declined({
  preview,
  entry,
  onAskAgain,
  onLeave,
}: {
  preview: InvitationPreview
  entry: LobbyEntry
  onAskAgain: () => Promise<void>
  onLeave: () => void
}) {
  const left = useAskAgainIn(entry.decidedAt)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ask = async () => {
    setAsking(true)
    setError(null)
    try {
      await onAskAgain()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Couldn’t ask again. Try in a moment.')
    } finally {
      setAsking(false)
    }
  }
  return (
    <Centered title="Not this time">
      <p>
        Someone in “{preview.projectTitle}” didn’t let you in yet.{' '}
        {left > 0 ? `You can ask again in ${clock(left)}.` : 'You can ask again now.'}
      </p>
      <button type="button" className="pill primary" disabled={left > 0 || asking} onClick={() => void ask()}>
        {asking ? 'Asking…' : 'Ask again'}
      </button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="text-button" onClick={onLeave}>
        Leave
      </button>
    </Centered>
  )
}

/** Blocked is for good, until someone inside unblocks them: the visit ends here. */
function Blocked({ preview, anonymous }: { preview: InvitationPreview; anonymous: boolean }) {
  return (
    <VisitEnd
      title="You can’t join this room"
      body={`Someone in “${preview.projectTitle}” blocked this device from asking to join. If that seems wrong, ask ${inviter(preview)}.`}
      anonymous={anonymous}
    />
  )
}

interface MemberProps {
  preview: InvitationPreview
  token: string
  identity: Identity | null
  onChooseDev: (identity: Identity) => void
  onSignOut: () => Promise<boolean>
  onOpenProject: (projectId: string) => void
}

/** Signed in with another email than the invitation's: only that address can accept it (Supabase names by email). */
const otherAccount = (identity: Identity, email: string | null) =>
  authMode === 'supabase' && !!email && identity.name.toLowerCase() !== email.toLowerCase()

function MemberJoin({ preview, token, identity, onChooseDev, onSignOut, onOpenProject }: MemberProps) {
  const role = preview.role === 'viewer' ? 'a viewer' : 'an editor'
  const title = `${inviter(preview)} invited you to “${preview.projectTitle}”`
  if (!identity) {
    return (
      <Centered title={title}>
        <p>
          You’ll join as {role}. Sign in with {preview.email}; the invitation is only for that address.
        </p>
        {authMode === 'dev' ? <DevPicker onChoose={onChooseDev} /> : <InvitedSignIn email={preview.email ?? ''} />}
      </Centered>
    )
  }
  if (otherAccount(identity, preview.email)) {
    return (
      <Centered title={title}>
        <p>
          This invitation is for {preview.email}; you’re signed in as {identity.name}.
        </p>
        <SignOutAs email={preview.email ?? ''} onSignOut={onSignOut} />
      </Centered>
    )
  }
  return (
    <Centered title={title}>
      <p>
        You’ll join as {role}, signed in as {identity.name}.
      </p>
      <SessionNote preview={preview} />
      <Accept token={token} identity={identity} preview={preview} onSignOut={onSignOut} onOpenProject={onOpenProject} />
    </Centered>
  )
}

/**
 * Signs out to continue as the invitation's address. One that fails leaves the person in, on this page: it says so
 * with the account menu's words, and Try again runs it once more (invite-sign-out-failure.md, #410).
 */
function SignOutAs({
  email,
  onSignOut,
  focus = false,
}: {
  email: string
  onSignOut: () => Promise<boolean>
  focus?: boolean
}) {
  const [failed, setFailed] = useState(false)
  const press = useRef<HTMLButtonElement>(null)
  // Where it comes in place of a press that had the focus, it takes it, so the focus never falls to the page.
  useEffect(() => {
    if (focus) press.current?.focus()
  }, [focus])
  const [busy, setBusy] = useState(false)
  const signOut = async () => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    const out = await onSignOut()
    // Signed out, App moves the page on; still in, it says so here.
    setFailed(!out)
    setBusy(false)
  }
  return (
    <>
      {/* While it goes it can't be pressed, and keeps the focus (aria-disabled). */}
      <button
        ref={press}
        type="button"
        className="pill primary"
        aria-disabled={busy || undefined}
        onClick={() => void signOut()}
      >
        {failed ? 'Try again' : `Sign out and continue as ${email}`}
      </button>
      {failed && (
        <p className="form-error" role="alert">
          {SIGN_OUT_FAILED}
        </p>
      )}
    </>
  )
}

interface AcceptProps {
  token: string
  identity: Identity
  preview: InvitationPreview
  onSignOut: () => Promise<boolean>
  onOpenProject: (projectId: string) => void
}

/**
 * Accept, and a way on when it fails (demo-findings-1.md #10): the way home beside the error, and for an invitation bound
 * to another address, the sign-out the Supabase branch offers before Accept, in its place (Accept would only fail again).
 */
function Accept({ token, identity, preview, onSignOut, onOpenProject }: AcceptProps) {
  const [error, setError] = useState<{ words: string; otherAddress: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const accept = async () => {
    setBusy(true)
    try {
      const { projectId } = await acceptInvitation(identity.token, token)
      forgetJoinToken()
      // The project says who brought them and as what, once (newcomer-welcome.md).
      const role = preview.role === 'viewer' ? 'viewer' : 'editor'
      rememberWelcome({ projectId, inviter: preview.inviterName ? inviter(preview) : null, role, at: Date.now() })
      onOpenProject(projectId)
    } catch (err: unknown) {
      setError(acceptFailure(err, preview.email, identity.name))
      setBusy(false)
    }
  }
  return (
    <>
      {error?.otherAddress ? (
        // In Accept's place, it takes the focus Accept had (review P3-5).
        <SignOutAs email={preview.email ?? ''} onSignOut={onSignOut} focus />
      ) : (
        <button type="button" className="pill primary" disabled={busy} onClick={() => void accept()}>
          {busy ? 'Joining…' : 'Accept and open the project'}
        </button>
      )}
      {error && (
        <>
          <p className="form-error" role="alert">
            {error.words}
          </p>
          <HomeLink />
        </>
      )}
    </>
  )
}

/**
 * The invited person's sign-in code, sent on request. Each press answers: the button waits while the email goes (a long
 * wait says so; past a write's 90 s it is not confirmed), a new code says it replaced the last one, and a refusal (asked
 * again too soon) is said where it was asked.
 */
function InvitedSignIn({ email }: { email: string }) {
  const [sent, setSent] = useState(0)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = async () => {
    if (sending) return
    setSending(true)
    setError(null)
    try {
      await sendInTime(sendInvitedSignIn(email), sent === 0 ? FIRST_EMAIL_NOT_CONFIRMED : EMAIL_NOT_CONFIRMED)
      setSent((n) => n + 1)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send the code.')
    } finally {
      setSending(false)
    }
  }
  const refused = error && (
    <p className="form-error" role="alert">
      {error}
    </p>
  )
  if (sent === 0) {
    return (
      <>
        {/* While it goes it can't be pressed, and keeps the focus (aria-disabled), as long as the wait lasts. */}
        <button type="button" className="pill primary" aria-disabled={sending || undefined} onClick={() => void send()}>
          {sending ? 'Sending…' : 'Email me a sign-in code'}
        </button>
        {sending && <SlowNote />}
        {refused}
        <LegalLine />
      </>
    )
  }
  return (
    <>
      <p className="muted" role="status">
        {sent > 1 ? `We sent a new code to ${email}. Only the newest one works.` : `We sent a code to ${email}.`}{' '}
        <button type="button" className="text-button" aria-disabled={sending || undefined} onClick={() => void send()}>
          {sending ? 'Sending…' : 'Send it again'}
        </button>
      </p>
      {sending && <SlowNote />}
      {refused}
      <CodeForm email={email} />
    </>
  )
}

/** Local stack: pick the synthetic person the invitation was sent to. */
function DevPicker({ onChoose }: { onChoose: (identity: Identity) => void }) {
  return (
    <div className="identity-grid">
      {devIdentities
        .filter((i) => i.role !== 'guest')
        .map((i) => (
          <button key={i.name} type="button" onClick={() => onChoose(i)}>
            <strong>{i.name}</strong>
            <span className="muted">{i.role === 'none' ? 'not a member' : i.role}</span>
          </button>
        ))}
    </div>
  )
}
