import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LINK_FAILED, OTHER_BROWSER_NOTICE } from '../../app/auth-callback.ts'
import { ago } from '../../app/time-words.ts'
import {
  acceptFailure,
  audienceMoved,
  admissionLabel,
  askAgainIn,
  clashWith,
  clock,
  countdown,
  NO_ANSWER_AFTER,
  OPENING_MS,
  openingHold,
  sessionNote,
  waitWords,
  doorNote,
  firstInviteTab,
  formSlot,
  ROLE_NOTE,
  freshJoinToken,
  invitationState,
  knockNote,
  removalNote,
  linkLimits,
  nextSession,
  PENDING_JOIN_MS,
  plannedSession,
  qrPath,
  readJoinToken,
  scheduleLines,
  sentNoteShown,
  sessionFromForm,
  sessionLabel,
  withoutToken,
  wrongAddress,
} from './access-view.ts'

const at = (iso: string) => Date.parse(iso)
const session = (id: string, startsAt: string, endsAt: string) => ({ id, title: id, startsAt, endsAt, timeZone: 'UTC' })

describe('room access, as the Studio shows it', () => {
  it('reads the link token from the fragment and nothing that is not one', () => {
    const token = 'a'.repeat(43)
    assert.equal(readJoinToken(`#${token}`), token)
    assert.equal(readJoinToken(token), token)
    assert.equal(readJoinToken('#short'), null)
    assert.equal(readJoinToken(`#${token}<script>`), null)
  })

  it('says what a room link still allows', () => {
    assert.equal(
      linkLimits({ expiresAt: '2026-10-02T12:00:00Z', uses: 3, maxUses: 50 }, Date.parse('2026-09-30T12:00:00Z')),
      'Works until Oct 2 · 3 of 50 uses',
    )
    assert.equal(
      linkLimits({ expiresAt: '2026-10-02T12:00:00Z', uses: 0, maxUses: 1 }, Date.parse('2026-09-30T12:00:00Z')),
      'Works until Oct 2 · 0 of 1 use',
    )
  })

  it('names an invitation’s state: what ended it first, then who it is for and the email', () => {
    const now = at('2026-10-01T12:00:00Z')
    const open = { role: 'editor' as const, uses: 0, revokedAt: null, expiresAt: '2026-10-08T12:00:00Z' }
    assert.equal(invitationState({ ...open, emailStatus: 'sent' }, now), 'editor · email sent')
    assert.equal(invitationState({ ...open, role: null, emailStatus: 'not_configured' }, now), 'not emailed')
    assert.equal(invitationState({ ...open, uses: 1, emailStatus: 'sent' }, now), 'joined')
    assert.equal(invitationState({ ...open, revokedAt: '2026-10-01T10:00:00Z', emailStatus: 'sent' }, now), 'cancelled')
    assert.equal(invitationState({ ...open, expiresAt: '2026-09-30T12:00:00Z', emailStatus: 'failed' }, now), 'expired')
  })

  it('says «Sent.» under the form only while the invitation it sent is not cancelled (demo-findings-1 #11)', () => {
    const sent = { id: 'a', revokedAt: null }
    // The list not refreshed yet: what the send said stands.
    assert.equal(sentNoteShown(sent, []), true)
    assert.equal(sentNoteShown(sent, [{ id: 'a', revokedAt: null }]), true)
    // Cancelled since: «Sent.» would contradict «1 closed».
    assert.equal(sentNoteShown(sent, [{ id: 'a', revokedAt: '2026-10-01T10:00:00Z' }]), false)
    // Another invitation cancelled says nothing about this one.
    assert.equal(sentNoteShown(sent, [{ id: 'b', revokedAt: '2026-10-01T10:00:00Z' }]), true)
  })

  it('tells the address refusal on Accept from any other failure (demo-findings-1 #10)', () => {
    // The API's words for it (0010, kept by persistence's errors.ts).
    assert.equal(wrongAddress({ status: 403, message: 'This invitation is for another email address' }), true)
    assert.equal(wrongAddress({ status: 403, message: 'Not permitted' }), false)
    assert.equal(wrongAddress({ status: 503, message: 'This invitation is for another email address' }), false)
    assert.equal(wrongAddress(new Error('Failed to fetch')), false)
  })

  it('says a refused Accept plainly: another address in the words the sign-in check uses (review P3-5)', () => {
    const other = { status: 403, message: 'This invitation is for another email address' }
    assert.deepEqual(acceptFailure(other, 'ana@sophia.test', 'outsider@sophia.test'), {
      words: 'This invitation is for ana@sophia.test; you’re signed in as outsider@sophia.test.',
      otherAddress: true,
    })
    assert.deepEqual(acceptFailure({ status: 503, message: 'Sophia is unavailable' }, 'ana@sophia.test', 'x'), {
      words: 'Sophia is unavailable',
      otherAddress: false,
    })
    assert.deepEqual(acceptFailure('boom', 'ana@sophia.test', 'x'), {
      words: 'Could not accept the invitation.',
      otherAddress: false,
    })
  })

  it('counts down the minute before a declined guest may ask again', () => {
    const decided = '2026-10-01T12:00:00Z'
    assert.equal(askAgainIn(decided, at('2026-10-01T12:00:18Z')), 42)
    assert.equal(askAgainIn(decided, at('2026-10-01T12:01:00Z')), 0)
    assert.equal(askAgainIn(null, 0), 0)
    assert.equal(clock(42), '0:42')
    assert.equal(clock(60), '1:00')
  })

  it('tells a first knock from someone who keeps asking', () => {
    assert.deepEqual([knockNote(1), knockNote(2), knockNote(4)], ['', 'asked again', 'asked 4 times'])
  })

  it('says whether a declined guest is out of the call, and never before the server confirmed it (A07)', () => {
    assert.equal(removalNote(null), '')
    assert.equal(removalNote(undefined), '')
    assert.equal(removalNote({ state: 'pending', attempts: 0, lastError: null }), 'taking them out of the call…')
    assert.equal(
      removalNote({ state: 'pending', attempts: 3, lastError: 'connect ECONNREFUSED' }),
      'not out of the call yet · tried 3 times',
    )
    assert.equal(removalNote({ state: 'removed', attempts: 1, lastError: null }), 'out of the call')
    assert.equal(removalNote({ state: 'absent', attempts: 0, lastError: null }), '', 'they were not in it')
  })

  it('says how long ago in short words, and a clock running ahead is just now', () => {
    const now = at('2026-09-30T12:00:00Z')
    const times = ['11:59:30', '11:48:00', '09:00:00'].map((t) => `2026-09-30T${t}Z`)
    assert.deepEqual(
      [...times, '2026-09-29T11:00:00Z', '2026-09-27T12:00:00Z', '2026-09-30T12:00:05Z'].map((t) => ago(t, now)),
      ['just now', '12 min ago', '3 h ago', '1 day ago', '3 days ago', 'just now'],
    )
  })

  it('notes a guest at the door by what still matters, then when it was decided, never a bare "guest"', () => {
    const now = at('2026-09-30T12:00:00Z')
    const decidedAt = '2026-09-30T11:48:00Z'
    const removed = { state: 'removed', attempts: 1, lastError: null } as const
    assert.equal(doorNote({ removal: null, knocks: 1, decidedAt }, now), '12 min ago')
    assert.equal(doorNote({ removal: null, knocks: 2, decidedAt }, now), 'asked again · 12 min ago')
    assert.equal(doorNote({ removal: removed, knocks: 3, decidedAt }, now), 'out of the call · 12 min ago')
    assert.equal(doorNote({ removal: null, knocks: 1, decidedAt: null }, now), '')
  })

  it('keeps an opened link for the sign-in round trip, then lets it go', () => {
    const token = 'b'.repeat(43)
    const saved = JSON.stringify({ token, at: 1_000 })
    assert.equal(freshJoinToken(saved, 1_000 + PENDING_JOIN_MS - 1), token)
    assert.equal(freshJoinToken(saved, 1_000 + PENDING_JOIN_MS + 1), null)
    assert.equal(freshJoinToken(JSON.stringify({ token: 'short', at: 1_000 }), 1_000), null)
    assert.equal(freshJoinToken('not json', 0), null)
    assert.equal(freshJoinToken(null, 0), null)
  })

  it('finds the next session that has not ended', () => {
    const now = at('2026-10-01T12:00:00Z')
    const past = session('past', '2026-10-01T09:00:00Z', '2026-10-01T10:00:00Z')
    const live = session('live', '2026-10-01T11:30:00Z', '2026-10-01T12:30:00Z')
    const later = session('later', '2026-10-02T09:00:00Z', '2026-10-02T10:00:00Z')
    assert.equal(nextSession([later, past, live], now)?.id, 'live')
    assert.equal(nextSession([past], now), null)
  })

  it('counts down in plain words', () => {
    const s = session('s', '2026-10-01T12:00:00Z', '2026-10-01T13:00:00Z')
    assert.equal(countdown(s, at('2026-10-01T11:48:00Z')), 'starts in 12 min')
    assert.equal(countdown(s, at('2026-10-01T09:00:00Z')), 'starts in 3 h')
    assert.equal(countdown(s, at('2026-09-29T12:00:00Z')), 'starts in 2 days')
    assert.equal(countdown(s, at('2026-10-01T11:59:40Z')), 'starts in a moment')
    assert.equal(countdown(s, at('2026-10-01T12:10:00Z')), 'under way')
    assert.equal(countdown(s, at('2026-10-01T13:00:00Z')), 'ended')
  })

  it('names the day relative to today, in the given zone', () => {
    const now = at('2026-10-01T12:00:00Z')
    assert.equal(
      sessionLabel(session('a', '2026-10-01T15:00:00Z', '2026-10-01T16:00:00Z'), now, 'UTC'),
      'Today · 15:00\u00a0–\u2060\u00a016:00',
    )
    assert.equal(
      sessionLabel(session('b', '2026-10-02T09:30:00Z', '2026-10-02T10:30:00Z'), now, 'UTC'),
      'Tomorrow · 09:30\u00a0–\u2060\u00a010:30',
    )
    assert.equal(
      sessionLabel(session('c', '2026-10-05T09:00:00Z', '2026-10-05T10:00:00Z'), now, 'UTC'),
      'Mon, Oct 5 · 09:00\u00a0–\u2060\u00a010:00',
    )
  })

  it('says a session on the door without «Today», and when it starts apart', () => {
    const now = at('2026-10-01T12:00:00Z')
    const today = { ...session('a', '2026-10-01T15:00:00Z', '2026-10-01T16:00:00Z'), title: 'Pilot review' }
    assert.deepEqual(sessionNote(today, now, 'UTC'), {
      what: 'Pilot review · 15:00\u00a0–\u2060\u00a016:00',
      when: 'starts in 3 h',
    })
    const later = { ...session('b', '2026-10-02T09:30:00Z', '2026-10-02T10:30:00Z'), title: 'Kickoff' }
    assert.equal(sessionNote(later, now, 'UTC').what, 'Kickoff · Tomorrow · 09:30\u00a0–\u2060\u00a010:30')
  })

  it('holds its range together: no line breaks inside «15:00 – 16:00»', () => {
    const label = sessionLabel(
      session('a', '2026-10-01T15:00:00Z', '2026-10-01T16:00:00Z'),
      at('2026-10-01T12:00:00Z'),
      'UTC',
    )
    const range = label.slice(label.indexOf('15:00'))
    assert.equal(range, '15:00\u00a0–\u2060\u00a016:00')
    assert.doesNotMatch(range, / /)
  })

  it('turns the form into a session that lasts the chosen minutes', () => {
    const s = sessionFromForm({ title: '  Weekly  ', date: '2026-10-01', time: '10:00', minutes: 45 }, 'America/Bogota')
    assert.equal(s.title, 'Weekly')
    assert.equal(Date.parse(s.endsAt) - Date.parse(s.startsAt), 45 * 60_000)
    assert.equal(s.timeZone, 'America/Bogota')
  })

  it('plans nothing while the date or time is incomplete', () => {
    const form = { title: 'Weekly', date: '2026-10-01', time: '10:00', minutes: 30 }
    assert.equal(plannedSession({ ...form, date: '' }, 'UTC'), null)
    assert.equal(plannedSession({ ...form, time: '' }, 'UTC'), null)
    assert.deepEqual(plannedSession(form, 'UTC'), sessionFromForm(form, 'UTC'))
  })

  it('finds the session a planned one would overlap, and lets sessions that only touch pass', () => {
    const booked = [session('a', '2026-10-01T10:00:00Z', '2026-10-01T11:00:00Z')]
    const plan = (startsAt: string, endsAt: string) => clashWith(booked, { startsAt, endsAt })
    assert.equal(plan('2026-10-01T10:30:00Z', '2026-10-01T11:30:00Z')?.id, 'a', 'overlaps the end')
    assert.equal(plan('2026-10-01T09:00:00Z', '2026-10-01T12:00:00Z')?.id, 'a', 'contains it')
    assert.equal(plan('2026-10-01T10:00:00Z', '2026-10-01T11:00:00Z')?.id, 'a', 'the same slot twice')
    assert.equal(plan('2026-10-01T11:00:00Z', '2026-10-01T12:00:00Z'), null, 'starts as it ends')
    assert.equal(plan('2026-10-01T09:00:00Z', '2026-10-01T10:00:00Z'), null, 'ends as it starts')
  })

  it('says what was scheduled, and an overlap of the next slot beside it, never instead of it', () => {
    const now = at('2026-10-01T08:00:00Z')
    const made = session('made', '2026-10-01T09:00:00Z', '2026-10-01T10:00:00Z')
    const weekly = session('Weekly', '2026-10-01T09:30:00Z', '2026-10-01T10:30:00Z')
    assert.deepEqual(scheduleLines(made, weekly, now, 'UTC'), [
      'Scheduled: Today · 09:00\u00a0–\u2060\u00a010:00.',
      'Next: overlaps “Weekly” · Today · 09:30\u00a0–\u2060\u00a010:30.',
    ])
    assert.deepEqual(scheduleLines(null, weekly, now, 'UTC'), [
      'Overlaps “Weekly” · Today · 09:30\u00a0–\u2060\u00a010:30.',
    ])
    assert.deepEqual(scheduleLines(made, null, now, 'UTC'), ['Scheduled: Today · 09:00\u00a0–\u2060\u00a010:00.'])
    assert.deepEqual(scheduleLines(null, null, now, 'UTC'), [])
  })

  it('writes a moment as the form’s own date and time fields, in the browser’s zone', () => {
    assert.deepEqual(formSlot(new Date(2026, 8, 30, 4, 0)), { date: '2026-09-30', time: '04:00' })
    assert.deepEqual(formSlot(new Date(2026, 0, 5, 9, 7)), { date: '2026-01-05', time: '09:07' })
  })

  it('draws one square per dark module, inside the quiet border', () => {
    assert.equal(
      qrPath(
        [
          [true, false],
          [false, true],
        ],
        4,
      ),
      'M4 4h1v1h-1zM5 5h1v1h-1z',
    )
  })

  it("names a form's button by what it does, and Try again once no reply came", () => {
    assert.equal(admissionLabel('idle', 'Send invitation', 'Sending…'), 'Send invitation')
    assert.equal(admissionLabel('sending', 'Send invitation', 'Sending…'), 'Sending…')
    assert.equal(admissionLabel('unknown', 'Send invitation', 'Sending…'), 'Try again')
    assert.equal(admissionLabel('rejected', 'Send invitation', 'Sending…'), 'Send invitation')
  })
})

describe('where Invite opens, and what each role may do (docs/plans/invite-members.md)', () => {
  it('opens on Members for an admin out of a call; on Guests in a call, or for anyone else', () => {
    assert.equal(firstInviteTab('admin', false), 'members')
    assert.equal(firstInviteTab('admin', true), 'guests')
    assert.equal(firstInviteTab('editor', false), 'guests')
    assert.equal(firstInviteTab(undefined, false), 'guests')
  })

  it('says each role in one line', () => {
    assert.equal(ROLE_NOTE.editor, 'Editors work on the goals and tasks, and invite and let in guests.')
    assert.equal(ROLE_NOTE.viewer, 'Viewers read the project and change nothing.')
  })
})

describe('the join page with no invitation token on this device (docs/plans/join-other-browser.md)', () => {
  const closed = {
    title: 'This door is closed',
    text: 'This link is incomplete. Ask for the whole link, or a new one.',
  }

  it('back from a sign-in link this browser never asked for, says where to finish, not that the link is incomplete', () => {
    const page = withoutToken({ status: 'signed_out', notice: OTHER_BROWSER_NOTICE })
    assert.deepEqual(page, {
      title: 'You started in another browser',
      text: 'This sign-in link opened in a different browser from the one you started in. Type the email’s code there, or open your invitation link again here.',
    })
    assert.doesNotMatch(page.text, /incomplete/)
  })

  it('keeps the closed door, word for word, for every other visit', () => {
    assert.deepEqual(withoutToken({ status: 'signed_out' }), closed)
    assert.deepEqual(withoutToken({ status: 'signed_out', notice: LINK_FAILED }), closed)
    // Still finding out who is in: as main, until Auth answers (the plan's limits).
    assert.deepEqual(withoutToken({ status: 'loading' }), closed)
  })

  it('signed in, most likely back from the sign-in email in another tab: as before', () => {
    assert.deepEqual(withoutToken({ status: 'signed_in' }), {
      title: 'You’re signed in',
      text: 'To accept the invitation, open the invitation email again and use its link.',
    })
  })
})

describe('audienceMoved (role-follows-audience.md)', () => {
  it('takes the first reading as the baseline', () => {
    assert.equal(audienceMoved(null, 3), false)
  })
  it('moves when the revision rises, and only then', () => {
    assert.equal(audienceMoved(3, 4), true)
    assert.equal(audienceMoved(4, 4), false)
    // An older snapshot answered late never reads as a change.
    assert.equal(audienceMoved(4, 3), false)
  })
})

describe('the guest’s wait', () => {
  const asked = '2026-10-01T12:00:00Z'
  const after = (ms: number) => Date.parse(asked) + ms

  it('says how long only from a minute on', () => {
    assert.equal(waitWords(asked, after(59_000)).waited, null)
    assert.equal(waitWords(asked, after(60_000)).waited, 'Waiting · 1 min')
    assert.equal(waitWords(asked, after(12 * 60_000 + 5_000)).waited, 'Waiting · 12 min')
  })

  it('says who sees the knock only after two minutes without an answer', () => {
    assert.equal(waitWords(asked, after(NO_ANSWER_AFTER - 1)).noAnswer, null)
    assert.equal(
      waitWords(asked, after(NO_ANSWER_AFTER)).noAnswer,
      'No answer yet. Members see your knock when they open the project.',
    )
  })

  it('says nothing of a time it can’t read', () => {
    assert.deepEqual(waitWords('not a time', after(10 * 60_000)), { waited: null, noAnswer: null })
  })
})

describe('the let-in', () => {
  it('holds while the mark forms, and not at all with less motion asked for', () => {
    assert.equal(openingHold(false), OPENING_MS)
    assert.ok(OPENING_MS >= 1150, 'the mark’s gesture (Threshold.tsx) ends inside it')
    assert.equal(openingHold(true), 0)
  })
})
