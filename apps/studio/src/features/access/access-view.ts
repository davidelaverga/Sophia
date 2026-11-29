// Room access in the Studio, as plain rules: invitation links, the room calendar and the QR code's shape.
// Pure, so they are unit-tested; the components only render them.
import type { Invitation, LobbyEntry, Membership, RoomSession, SessionCreate } from '@sophia/contracts'
import type { AdmissionState } from '../../api/useAdmission.ts'
import type { AuthState } from '../../app/auth.ts'
import { OTHER_BROWSER_NOTICE } from '../../app/auth-callback.ts'
import { ago, dayOf, inTime, lasted } from '../../app/time-words.ts'

/**
 * Where the Invite sheet opens (docs/plans/invite-members.md): an admin out of a call adds a teammate; in a call the
 * guests are the call's, and anyone but an admin may invite guests only.
 */
/** Invite's tabs, as the address names them (`?invite=`, focus-kept.md). */
export const INVITE_TABS = ['guests', 'members', 'calendar'] as const
export type InviteTab = (typeof INVITE_TABS)[number]

export const firstInviteTab = (role: Membership['role'] | undefined, inCall: boolean): 'members' | 'guests' =>
  role === 'admin' && !inCall ? 'members' : 'guests'

/** What each role a member is invited as may do, in one line under the choice. */
export const ROLE_NOTE: Readonly<Record<'editor' | 'viewer', string>> = {
  editor: 'Editors work on the goals and tasks, and invite and let in guests.',
  viewer: 'Viewers read the project and change nothing.',
}

/** Invitation links are `/join#<token>`: the token rides in the fragment and never reaches a server log. */
const TOKEN = /^[A-Za-z0-9_-]{20,100}$/

export function readJoinToken(hash: string): string | null {
  const token = hash.startsWith('#') ? hash.slice(1) : hash
  return TOKEN.test(token) ? token : null
}

/**
 * A form's button for an admission: what it does, what it says while it works, and Try again once the outcome is
 * unknown (pressing it then sends the same request again: useAdmission's send).
 */
export function admissionLabel(status: AdmissionState<unknown, unknown>['status'], idle: string, busy: string): string {
  if (status === 'sending') return busy
  return status === 'unknown' ? 'Try again' : idle
}

/** How long a declined guest waits before asking again; migration 0011 holds the same minute. */
export const ASK_AGAIN_MS = 60_000

/** Seconds until a declined guest may ask again, 0 once they may. */
export function askAgainIn(decidedAt: string | null, now: number): number {
  if (!decidedAt) return 0
  return Math.max(0, Math.ceil((Date.parse(decidedAt) + ASK_AGAIN_MS - now) / 1000))
}

/** "0:42": a short wait, as a clock. */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** How often a guest has asked, when it is more than once: the room sees who keeps asking. */
export function knockNote(knocks: number): string {
  if (knocks < 2) return ''
  return knocks === 2 ? 'asked again' : `asked ${knocks} times`
}

/**
 * A guest's removal from the call, in words (amendment A07): pending until the room server confirms it, with how
 * often it was tried; empty when there is nothing to say (none, or they were never in the call).
 */
export function removalNote(removal: LobbyEntry['removal']): string {
  if (!removal || removal.state === 'absent') return ''
  if (removal.state === 'removed') return 'out of the call'
  if (removal.attempts === 0) return 'taking them out of the call…'
  return `not out of the call yet · tried ${removal.attempts} ${removal.attempts === 1 ? 'time' : 'times'}`
}

/** How long an opened invitation link waits on this device for its sign-in round trip. */
export const PENDING_JOIN_MS = 60 * 60_000

/** A token saved as `{ token, at }` when its link was opened, while it is still fresh. */
export function freshJoinToken(raw: string | null, now: number): string | null {
  if (!raw) return null
  try {
    const saved: unknown = JSON.parse(raw)
    if (typeof saved !== 'object' || saved === null || !('token' in saved) || !('at' in saved)) return null
    const { token, at } = saved
    if (typeof token !== 'string' || typeof at !== 'number' || now - at > PENDING_JOIN_MS) return null
    return readJoinToken(token)
  } catch {
    return null
  }
}

/** The join page's heading where a link opens no room. */
export const DOOR_CLOSED = 'This door is closed'

/**
 * What the join page says where this device holds no invitation token (docs/plans/join-other-browser.md). Signed in,
 * the person most likely came back from the sign-in email in another tab. Back from a sign-in link this browser never
 * asked for (auth.ts says so), the token stayed in the browser that asked: the page says where to finish, instead of
 * calling a whole link incomplete. Otherwise the link lost its token on the way.
 */
export function withoutToken(auth: { status: AuthState['status']; notice?: string }): { title: string; text: string } {
  if (auth.status === 'signed_in') {
    return {
      title: 'You’re signed in',
      text: 'To accept the invitation, open the invitation email again and use its link.',
    }
  }
  if (auth.notice === OTHER_BROWSER_NOTICE) {
    return {
      title: 'You started in another browser',
      text: 'This sign-in link opened in a different browser from the one you started in. Type the email’s code there, or open your invitation link again here.',
    }
  }
  return { title: DOOR_CLOSED, text: 'This link is incomplete. Ask for the whole link, or a new one.' }
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** What a link still allows: "Works until Oct 2 · 3 of 50 uses". */
export function linkLimits(i: Pick<Invitation, 'expiresAt' | 'uses' | 'maxUses'>, now: number): string {
  const until = dayOf(i.expiresAt, now)
  return `Works until ${until} · ${i.uses} of ${i.maxUses} ${i.maxUses === 1 ? 'use' : 'uses'}`
}

const EMAIL_WORD: Record<Invitation['emailStatus'], string> = {
  none: 'not emailed',
  sent: 'email sent',
  failed: 'email failed',
  not_configured: 'not emailed',
}

/** An invitation's state in a word or two, first what ended it, then who it is for and whether the email went. */
export function invitationState(
  i: Pick<Invitation, 'role' | 'uses' | 'revokedAt' | 'expiresAt' | 'emailStatus'>,
  now: number,
): string {
  if (i.uses > 0) return 'joined'
  if (i.revokedAt) return 'cancelled'
  if (Date.parse(i.expiresAt) <= now) return 'expired'
  return i.role ? `${i.role} · ${EMAIL_WORD[i.emailStatus]}` : EMAIL_WORD[i.emailStatus]
}

/**
 * Whether the note under a send form («Sent.», or the link to copy by hand) still holds: not once the list's copy of the
 * invitation it sent is cancelled, where it would sit beside «1 closed». Not in the list yet (a refresh on its way): as
 * the send said (demo-findings-1.md #11).
 */
export const sentNoteShown = (
  sent: Pick<Invitation, 'id'>,
  list: readonly Pick<Invitation, 'id' | 'revokedAt'>[],
): boolean => !list.find((i) => i.id === sent.id)?.revokedAt

/**
 * Whether Accept failed because the invitation is bound to another address than the one signed in: the API's refusal
 * (0010's words, kept by persistence's errors.ts as a 403). Signing out is the way on then, not Accept again
 * (demo-findings-1.md #10).
 */
export function wrongAddress(err: { message: string; status?: number | undefined }): boolean {
  return err.status === 403 && err.message.startsWith('This invitation is for')
}

/**
 * What a failed Accept says, and whether it was the address: then in the words the sign-in check already uses before
 * Accept (JoinFlow's `otherAccount`), not the API's own (review P3-5); else the API's words, or a plain line.
 */
export function acceptFailure(
  err: unknown,
  email: string | null,
  signedInAs: string,
): { words: string; otherAddress: boolean } {
  if (!(typeof err === 'object' && err !== null && 'message' in err && typeof err.message === 'string')) {
    return { words: 'Could not accept the invitation.', otherAddress: false }
  }
  const refusal = {
    message: err.message,
    status: 'status' in err && typeof err.status === 'number' ? err.status : undefined,
  }
  if (!wrongAddress(refusal)) return { words: err.message, otherAddress: false }
  return {
    words: `This invitation is for ${email ?? 'another address'}; you’re signed in as ${signedInAs}.`,
    otherAddress: true,
  }
}

/**
 * A guest in the Invite sheet's door record (let in, declined or blocked): what still matters about them (a removal
 * under way, asking again), then when it was decided. The list's title already says what was decided.
 */
export function doorNote(e: Pick<LobbyEntry, 'removal' | 'knocks' | 'decidedAt'>, now: number): string {
  const when = e.decidedAt ? ago(e.decidedAt, now) : ''
  return [removalNote(e.removal) || knockNote(e.knocks), when].filter(Boolean).join(' · ')
}

/** The first session that has not ended yet. */
export function nextSession(sessions: readonly RoomSession[], now: number): RoomSession | null {
  return (
    sessions
      .filter((s) => Date.parse(s.endsAt) > now)
      .toSorted((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0] ?? null
  )
}

/** "starts in 12 min", "starts in 3 h", "under way", in the viewer's own words of time. */
export function countdown(session: Pick<RoomSession, 'startsAt' | 'endsAt'>, now: number): string {
  const start = Date.parse(session.startsAt)
  if (now >= Date.parse(session.endsAt)) return 'ended'
  if (now >= start) return 'under way'
  return `starts ${inTime(session.startsAt, now)}`
}

/**
 * Between a session's start and end: the dash between no-break spaces, a word joiner after it (a dash may break after
 * itself even before a no-break space), so the range never breaks across lines, on a phone's narrow line either
 * (docs/plans/touch-fields.md). Nothing of it is read aloud.
 */
export const RANGE_DASH = '\u00a0–\u2060\u00a0'

/**
 * "Today · 10:00 – 11:00", "Tomorrow · 09:30 – 10:30" or "Thu, Oct 1 · 10:00 – 11:00", in the viewer's zone; the range
 * held together (`RANGE_DASH`).
 */
export function sessionLabel(
  session: Pick<RoomSession, 'startsAt' | 'endsAt'>,
  now: number,
  timeZone?: string,
): string {
  const zone = timeZone ? { timeZone } : {}
  const time = new Intl.DateTimeFormat('en-US', { ...zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const dayKey = new Intl.DateTimeFormat('en-CA', { ...zone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const start = new Date(session.startsAt)
  const day = dayKey.format(start)
  const today = dayKey.format(new Date(now))
  const tomorrow = dayKey.format(new Date(now + 24 * HOUR))
  const name =
    day === today
      ? 'Today'
      : day === tomorrow
        ? 'Tomorrow'
        : new Intl.DateTimeFormat('en-US', { ...zone, weekday: 'short', month: 'short', day: 'numeric' }).format(start)
  return `${name} · ${time.format(start)}${RANGE_DASH}${time.format(new Date(session.endsAt))}`
}

/**
 * The session's line on the door's screens (guest-wait-says-more.md): its title and hours, the day only when it isn't
 * today, then when it starts, which the screen sets in the text's ink.
 */
export function sessionNote(
  session: Pick<RoomSession, 'title' | 'startsAt' | 'endsAt'>,
  now: number,
  timeZone?: string,
): { what: string; when: string } {
  const label = sessionLabel(session, now, timeZone)
  const hours = label.startsWith(TODAY) ? label.slice(TODAY.length) : label
  return { what: `${session.title} · ${hours}`, when: countdown(session, now) }
}

const TODAY = 'Today · '

/**
 * How long the let-in holds while her light forms the mark, before the room (guest-light-opens.md): the mark's own
 * gesture (Threshold.tsx, 1.15 s) and a beat to see it. With less motion asked for the mark is simply there, and
 * the room comes at once.
 */
export const OPENING_MS = 1600

export const openingHold = (reduced: boolean): number => (reduced ? 0 : OPENING_MS)

/** From when the guest's wait says the no-answer line. */
export const NO_ANSWER_AFTER = 2 * MINUTE

/**
 * What the guest's wait says of itself (guest-wait-says-more.md; Luis's words, 2026-11-28): how long, from a minute on,
 * and, from two without an answer, who sees the knock. The page can't know who is inside (the guest reads only its own
 * entry), so it says only what is always true: the project's members see the knock when they open it.
 */
export function waitWords(requestedAt: string, now: number): { waited: string | null; noAnswer: string | null } {
  const ms = now - Date.parse(requestedAt)
  return {
    waited: ms >= MINUTE ? `Waiting · ${lasted(ms)}` : null,
    noAnswer: ms >= NO_ANSWER_AFTER ? 'No answer yet. Members see your knock when they open the project.' : null,
  }
}

/** A session from the form's local date and time (the browser's zone), lasting `minutes`. */
export function sessionFromForm(
  form: { title: string; date: string; time: string; minutes: number },
  timeZone: string,
): SessionCreate {
  const start = new Date(`${form.date}T${form.time}`)
  return {
    title: form.title.trim(),
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + form.minutes * MINUTE).toISOString(),
    timeZone,
  }
}

/** The session the form describes, or null while its date or time is incomplete (the form is being edited). */
export function plannedSession(
  form: { title: string; date: string; time: string; minutes: number },
  timeZone: string,
): SessionCreate | null {
  if (!form.date || !form.time || Number.isNaN(Date.parse(`${form.date}T${form.time}`))) return null
  return sessionFromForm(form, timeZone)
}

/** The first session a planned one would overlap (sessions that only touch don't), so the form can say so first. */
export function clashWith(
  sessions: readonly RoomSession[],
  planned: Pick<RoomSession, 'startsAt' | 'endsAt'>,
): RoomSession | null {
  const start = Date.parse(planned.startsAt)
  const end = Date.parse(planned.endsAt)
  return sessions.find((s) => Date.parse(s.startsAt) < end && Date.parse(s.endsAt) > start) ?? null
}

/**
 * What the calendar form says under its button, short of a refusal: what was just scheduled, and an overlap of the time
 * now in the form. After scheduling, the form moves on to the next slot, which can overlap another session: both are
 * said, so the overlap never hides that the press worked (and nobody schedules it twice).
 */
export function scheduleLines(
  done: Pick<RoomSession, 'startsAt' | 'endsAt'> | null,
  clash: RoomSession | null,
  now: number,
  timeZone?: string,
): string[] {
  const lines: string[] = []
  if (done) lines.push(`Scheduled: ${sessionLabel(done, now, timeZone)}.`)
  if (clash) {
    lines.push(`${done ? 'Next: overlaps' : 'Overlaps'} “${clash.title}” · ${sessionLabel(clash, now, timeZone)}.`)
  }
  return lines
}

const pad = (n: number) => String(n).padStart(2, '0')

/** The form's date and time fields for a moment, in the browser's zone: "2026-09-30" and "04:00". */
export function formSlot(at: Date): { date: string; time: string } {
  return {
    date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
    time: `${pad(at.getHours())}:${pad(at.getMinutes())}`,
  }
}

/** One SVG path for the dark modules of a QR matrix: a square per module, on a grid with a quiet border. */
export function qrPath(cells: readonly (readonly boolean[])[], border: number): string {
  const parts: string[] = []
  cells.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) parts.push(`M${x + border} ${y + border}h1v1h-1z`)
    }),
  )
  return parts.join('')
}

/**
 * Whether the project's audience moved since it was last seen (role-follows-audience.md): a role changed, a member
 * joined, left or was removed, all of which raise the snapshot's `audienceRevision`. The first reading is the baseline.
 */
export const audienceMoved = (seen: number | null, now: number): boolean => seen !== null && now > seen
