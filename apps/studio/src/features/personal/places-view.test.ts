import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PersonalExport, PersonalTurn, ProjectSummary } from '@sophia/contracts'
import type { Since } from '../../api/vision.ts'
import { unsaid } from '../updates/since-said.ts'
import { confirmsErasure, exportText, factsOf } from './data-view.ts'
import { NOTICE } from './notice-view.ts'
import {
  FIND_FROM,
  findNotes,
  findProjects,
  nextShown,
  orderProjects,
  codeButton,
  EDGE_TIP,
  LOCK_TIP,
  PRIVACY_RULES,
  firstName,
  greeting,
  lightOf,
  HOME_ACTION,
  homeLine,
  homeRows,
  offeredWays,
  otherWaysNote,
  otherWaysShown,
  leadsWithPasskey,
  rowNote,
  sophiaSays,
  homeNextAsk,
  placeAt,
  projectCard,
  readState,
  roomCaption,
  sessionWhen,
  UNLOCK,
  allProjects,
  showsAllProjects,
  youDoor,
} from './places-view.ts'

const NOW = new Date(2026, 8, 30, 21, 0)
/** Google's own button: the one way that checks on the page. */
const onPage = (p: string) => p === 'google'
const inMin = (m: number) => new Date(NOW.getTime() + m * 60_000).toISOString()

const project = (over: Partial<ProjectSummary> = {}): ProjectSummary => ({
  projectId: '00000000-0000-4000-8000-000000000001',
  title: 'Launch plan',
  role: 'editor',
  members: 3,
  room: { people: [], sophia: false },
  nextSession: null,
  releases: [],
  ...over,
})

const session = (startsInMin: number) => ({
  id: '00000000-0000-4000-8000-0000000000a1',
  title: 'Pitch run',
  startsAt: inMin(startsInMin),
  endsAt: inMin(startsInMin + 60),
  timeZone: 'Europe/Madrid',
})

const turn = (text: string, minutesAgo: number): PersonalTurn => ({
  id: 't',
  seq: 1,
  author: 'person',
  text,
  createdAt: inMin(-minutesAgo),
  replyTo: null,
  reply: 'answered',
  suggestion: null,
})

describe('home words', () => {
  it('greets by the time of day and by first name, never by email', () => {
    assert.equal(greeting(9, 'Ana', false), 'Good morning, Ana')
    assert.equal(greeting(20, null, false), 'Good evening')
    assert.equal(greeting(20, 'Ana', true), 'Welcome, Ana')
    assert.equal(firstName({ name: 'ana@x.test', displayName: 'Ana María López' }), 'Ana')
    assert.equal(firstName({ name: 'ana@x.test' }), null)
    assert.equal(firstName({ name: 'Luis' }), 'Luis')
  })

  it('says what the Personal door opens, naming the last day by what it was about', () => {
    const base = { locked: null, notes: 3, now: NOW }
    // Nothing said yet: no row to continue; the line to her is the way in.
    assert.equal(youDoor({ ...base, turns: [] }), null)
    const yesterday = [turn('I have a pitch on Friday', 60 * 24), turn('Writing things down, I think', 60 * 24 - 3)]
    assert.deepEqual(youDoor({ ...base, turns: yesterday }), {
      verb: 'Continue',
      meta: 'Yesterday · the pitch',
      notes: 3,
    })
    assert.equal(youDoor({ ...base, turns: [...yesterday, turn('Just talk', 2)] })?.meta, 'Just now · a chat')
    // A shared screen hides it while the share lasts: nothing to unlock.
    assert.deepEqual(youDoor({ ...base, locked: 'screen', turns: yesterday }), {
      verb: 'Open',
      meta: 'Hidden while you share your screen',
      notes: null,
    })
    assert.equal(youDoor({ ...base, locked: 'you', turns: undefined })?.meta, 'Locked on this device')
    assert.equal(youDoor({ ...base, locked: 'you', turns: [] })?.verb, 'Unlock')
  })

  it('only opens a space still loading: no first conversation offered over one that may exist', () => {
    assert.deepEqual(youDoor({ locked: null, notes: 0, now: NOW, turns: undefined }), {
      verb: 'Open',
      meta: '',
      notes: null,
    })
  })

  it('tells a read that failed from one that is loading or not asked', () => {
    assert.equal(readState({ data: undefined, isFetching: true, isError: false }), 'loading')
    assert.equal(readState({ data: undefined, isFetching: false, isError: true }), 'failed')
    // Try again answers at once: a failed read asked again is loading, not still failed.
    assert.equal(readState({ data: undefined, isFetching: true, isError: true }), 'loading')
    // A read that isn't asked (behind the padlock) is neither loading nor failed.
    assert.equal(readState({ data: undefined, isFetching: false, isError: false }), 'idle')
    // Data already shown stays shown while a later read fails.
    assert.equal(readState({ data: [], isFetching: false, isError: true }), 'ready')
  })

  it('words All projects whole, the notes carried from you on their own line; nothing while they load or under two', () => {
    assert.equal(allProjects(undefined), null)
    assert.equal(allProjects([]), null)
    assert.equal(allProjects([project()]), null)
    const two = [project(), project({ title: 'Pitch deck, Q4' })]
    assert.deepEqual(allProjects(two), { title: 'All 2 projects', meta: null })
    const note = (id: string) => ({ id, text: 'x', ownerName: 'a', mine: true, createdAt: NOW.toISOString() })
    assert.deepEqual(allProjects([project({ releases: [note('r')] }), project()]), {
      title: 'All 2 projects',
      meta: '1 note from you',
    })
    assert.deepEqual(allProjects([project({ releases: [note('r'), note('s')] }), project()])?.meta, '2 notes from you')
  })

  it('ends the index with All projects only when there are two or more: one project is its own row (#16)', () => {
    assert.equal(showsAllProjects([]), false)
    assert.equal(showsAllProjects([project()]), false)
    assert.equal(showsAllProjects([project(), project({ title: 'Pitch deck, Q4' })]), true)
  })

  it('names who is in a room, Sophia last', () => {
    const live = project({ room: { people: ['davide@sophia.test', 'luis@sophia.test'], sophia: true } })
    assert.equal(roomCaption(live), 'Davide, Luis and Sophia are in Launch plan')
    assert.equal(
      roomCaption(project({ room: { people: ['luis@sophia.test'], sophia: false } })),
      'Luis is in Launch plan',
    )
    assert.equal(roomCaption(project()), '')
  })

  it('marks a guest on Home as Work does: «Lucía and Lucía (guest)» (A73)', () => {
    const room = {
      people: ['Lucía', 'Lucía'],
      attendees: [
        { name: 'Lucía', guest: false },
        { name: 'Lucía', guest: true },
      ],
      sophia: false,
    }
    assert.equal(roomCaption(project({ room })), 'Lucía and Lucía (guest) are in Launch plan')
    const guest = { people: ['ana@sophia.test'], attendees: [{ name: 'ana@sophia.test', guest: true }], sophia: false }
    assert.equal(roomCaption(project({ room: guest })), 'Ana (guest) is in Launch plan')
  })
})

describe('project cards', () => {
  it('lead with the room when someone is in it, else with the people and the next session', () => {
    const live = project({ room: { people: ['davide@sophia.test'], sophia: true } })
    assert.deepEqual(projectCard(live, NOW, false), {
      presence: 'Davide and Sophia are in the room',
      meta: 'You and 2 others',
      action: 'join',
    })
    assert.deepEqual(projectCard(project({ members: 2, nextSession: session(12) }), NOW, false), {
      presence: null,
      meta: 'You and 1 other · session starts in 12 min',
      action: 'open',
    })
    assert.equal(projectCard(project({ nextSession: session(-5) }), NOW, false).action, 'join')
    assert.equal(projectCard(live, NOW, true).action, 'leave')
    assert.equal(sessionWhen(project({ nextSession: session(60 * 20) }), NOW), 'tomorrow at 17:00')
  })
})

const id = (n: number) => `00000000-0000-4000-8000-00000000000${String(n)}`
const plain = (said: ReturnType<typeof sophiaSays>) => said.map((s) => s.text).join('')

describe('home, as a place that knows where you’ll go', () => {
  const four = [
    project({ projectId: id(1), title: 'Launch plan' }),
    project({ projectId: id(2), title: 'Research notes' }),
    project({ projectId: id(3), title: 'Design review' }),
    project({ projectId: id(4), title: 'Weekly standup', nextSession: session(10) }),
  ]

  it('offers Work’s first three, in its order, each read as Work reads it', () => {
    const rows = homeRows(four, NOW, null)
    assert.deepEqual(
      rows.map((r) => r.project.title),
      ['Weekly standup', 'Launch plan', 'Research notes'],
    )
    assert.equal(rows[0]?.soon, true)
    assert.deepEqual(rows[0]?.card, projectCard(four[3] ?? project(), NOW, false))
    assert.equal(rows[1]?.soon, false)
    assert.deepEqual(homeRows([], NOW, null), [])
  })

  it('a row with people in its room joins it; the call you are in takes you back to it, never hangs up', () => {
    const live = project({ projectId: id(5), room: { people: ['davide@sophia.test'], sophia: true } })
    const [row] = homeRows([live], NOW, null)
    assert.equal(row?.live, true)
    assert.equal(row?.action, 'join')
    assert.equal(homeRows([live], NOW, id(5))[0]?.action, 'back')
    assert.equal(HOME_ACTION.back, 'Back to the room')
    assert.equal(homeRows([project()], NOW, null)[0]?.action, 'open')
  })

  it('her line suggests the next ask: a session about to start, else nothing; never a room to catch up on', () => {
    assert.equal(homeNextAsk(undefined, NOW), null)
    assert.equal(homeNextAsk([], NOW), null)
    assert.equal(homeNextAsk([project()], NOW), null)
    assert.deepEqual(homeNextAsk(four, NOW), {
      words: 'Help me get ready for Pitch run in Weekly standup',
      why: 'Because it starts in 10 min',
      // What Tab puts in the line, and so what she reads: the timing too, the tip being gone by then (Codex P2 on #268).
      full: 'Help me get ready for Pitch run in Weekly standup. It starts in 10 min.',
    })
    const live = project({
      projectId: id(5),
      title: 'Pitch deck',
      room: { people: ['davide@sophia.test'], sophia: true },
    })
    // A live room is not caught up on from Home: the companion never sees the project (Codex P1 on #268).
    assert.equal(homeNextAsk([project(), live], NOW), null)
    assert.equal(homeNextAsk([...four, live], NOW)?.words, 'Help me get ready for Pitch run in Weekly standup')
    // A session under way is not one to get ready for.
    const started = project({ projectId: id(7), title: 'Weekly standup', nextSession: session(-5) })
    assert.equal(homeNextAsk([started], NOW), null)
    assert.equal(homeNextAsk([started, live], NOW), null)
  })

  it('Sophia says the one thing that matters: your call, else a session soon, else a live room, else nothing', () => {
    assert.equal(plain(sophiaSays(undefined, NOW, null)), '')
    assert.equal(plain(sophiaSays([], NOW, null)), 'Start a project when you’re ready, or just talk to me.')
    // Where she can't answer, she doesn't offer to talk (prod-honesty's home-no-companion.md).
    assert.equal(plain(sophiaSays([], NOW, null, false)), 'Start a project when you’re ready.')
    // Home reads nothing of what changed while you were away, so she never says nothing did (home-no-false-claim.md).
    assert.deepEqual(sophiaSays([project()], NOW, null), [])
    assert.deepEqual(sophiaSays([project(), project({ projectId: id(6), nextSession: session(90) })], NOW, null), [])
    assert.equal(plain(sophiaSays(four, NOW, null)), 'Pitch run in Weekly standup starts in 10 min.')
    const live = project({
      projectId: id(5),
      title: 'Pitch deck',
      room: { people: ['davide@sophia.test'], sophia: true },
    })
    assert.equal(plain(sophiaSays([project(), live], NOW, null)), 'Davide and Sophia are in Pitch deck.')
    assert.equal(plain(sophiaSays(four, NOW, { title: 'Launch plan' })), 'You’re in the room for Launch plan.')
    // The project's name is the sentence's strong part.
    assert.deepEqual(
      sophiaSays([project(), live], NOW, null)
        .filter((s) => s.strong)
        .map((s) => s.text),
      ['Pitch deck'],
    )
  })

  it('each row says quietly what matters there: a session soon, people in the room, else its people', () => {
    const rows = homeRows(four, NOW, null)
    assert.deepEqual(rowNote(rows[0] ?? homeRows([project()], NOW, null)[0]!), {
      text: 'Pitch run starts in 10 min',
      tone: 'soon',
    })
    assert.deepEqual(rowNote(homeRows([project({ members: 2 })], NOW, null)[0]!), {
      text: 'You and 1 other',
      tone: 'quiet',
    })
    const live = project({ projectId: id(5), room: { people: ['davide@sophia.test'], sophia: true } })
    assert.deepEqual(rowNote(homeRows([live], NOW, null)[0]!), { text: 'Davide and Sophia are here', tone: 'live' })
    assert.deepEqual(rowNote(homeRows([live], NOW, id(5))[0]!), { text: 'You’re in the room', tone: 'live' })
  })
})

describe('your data', () => {
  it('counts days with Sophia by the days the person wrote, and copies everything as text', (t) => {
    const everything: PersonalExport = {
      // The export's own time, after every turn, not the device's (Codex P2 on #405).
      exportedAt: inMin(3),
      next: null,
      turns: [
        turn('I have a pitch', 60 * 24),
        { ...turn('Still here', 5), id: 't2', seq: 2 },
        {
          ...turn('Glad you are', 4),
          id: 't3',
          seq: 3,
          author: 'sophia',
          reply: null,
          suggestion: { id: 's', text: 'Pitch on Friday', state: 'open' },
        },
      ],
      notes: [{ id: 'n', text: 'Take a day off', keptBy: 'person', fromTurnId: null, createdAt: NOW.toISOString() }],
      releases: [
        {
          id: 'r',
          noteId: null,
          projectId: 'p',
          projectTitle: 'Launch plan',
          text: 'Ask Luis',
          createdAt: NOW.toISOString(),
        },
      ],
    }
    // Days are the server's count over the whole conversation (a long one lists only its newest turns).
    assert.deepEqual(factsOf({ ...everything, days: 31 }), { days: 31, notes: 1, carried: 1 })
    // The device's clock is years off: the copy never reads it.
    t.mock.timers.enable({ apis: ['Date'], now: new Date(2030, 0, 1) })
    const text = exportText(everything, 'Ana')
    t.mock.timers.reset()
    // A copy is read another day (export-dates.md): its days are dates, its messages say when, and it says when it was
    // made, by the export's own time.
    assert.match(
      text,
      /^Ana · personal space with Sophia\nAs of Wednesday, September 30, 2026, 21:03\n\nNotes:\n- Take/,
    )
    assert.match(text, /Carried to projects:\n- Ask Luis \(Launch plan\)/)
    assert.match(
      text,
      /\nTuesday, September 29, 2026\n21:00 You: I have a pitch\n\nWednesday, September 30, 2026\n20:55 You: Still here\n20:56 Sophia: Glad you are\n {2}Suggested note, not kept: Pitch on Friday$/,
    )
    assert.equal(confirmsErasure(' Delete '), true)
    assert.equal(confirmsErasure('del'), false)
  })
})

describe('unlocking', () => {
  it('leads with the passkey only once the account is known to have one, never on a guess (unlock-no-flicker.md)', () => {
    // While the ways load, nothing is offered first: the sheet used to say «Use passkey», then change to Google 0.4 s
    // later for an account without one.
    assert.equal(leadsWithPasskey({ ways: null, failed: false, offered: true }), false)
    assert.equal(leadsWithPasskey({ ways: { passkey: true }, failed: false, offered: true }), true)
    assert.equal(leadsWithPasskey({ ways: { passkey: false }, failed: false, offered: true }), false)
    // Ways that couldn't load leave the passkey to try, where this site offers one, as before.
    assert.equal(leadsWithPasskey({ ways: null, failed: true, offered: true }), true)
    assert.equal(leadsWithPasskey({ ways: null, failed: true, offered: false }), false)
    // Codex P2 on #593: ways known from before (no passkey) and a refresh that fails still leave the passkey to try,
    // since one may have been added since.
    assert.equal(leadsWithPasskey({ ways: { passkey: false }, failed: true, offered: true }), true)
    assert.equal(leadsWithPasskey({ ways: { passkey: true }, failed: true, offered: false }), true)
    assert.equal(leadsWithPasskey({ ways: { passkey: false }, failed: true, offered: false }), false)
  })

  it('says why the space is shut, above the way to confirm (lock-says-why.md)', () => {
    assert.equal(UNLOCK.why.you, 'You locked it.')
  })

  it('offers the other ways on request, says so while they load, and says at once when they couldn’t', () => {
    const withPasskey = { passkey: true }
    assert.equal(otherWaysShown({ ways: null, failed: false, asked: false }), 'ask')
    assert.equal(otherWaysShown({ ways: null, failed: false, asked: true }), 'loading')
    assert.equal(otherWaysShown({ ways: withPasskey, failed: false, asked: false }), 'ask')
    assert.equal(otherWaysShown({ ways: withPasskey, failed: false, asked: true }), 'ways')
    assert.equal(
      otherWaysShown({ ways: { passkey: false }, failed: false, asked: false }),
      'ways',
      'nothing to ask for',
    )
    assert.equal(otherWaysShown({ ways: null, failed: true, asked: false }), 'failed', 'before any press')
  })

  it('keeps one button for the code: asked for, waiting while it is sent, then a new one on request', () => {
    assert.deepEqual(codeButton({ codes: 0, sending: false, canResend: true }), {
      label: 'Email me a code',
      quiet: false,
    })
    assert.deepEqual(codeButton({ codes: 0, sending: true, canResend: true }), { label: 'Sending…', quiet: false })
    assert.deepEqual(codeButton({ codes: 1, sending: false, canResend: true }), {
      label: 'Send a new code',
      quiet: true,
    })
    assert.deepEqual(codeButton({ codes: 2, sending: true, canResend: true }), { label: 'Sending…', quiet: true })
    assert.equal(codeButton({ codes: 1, sending: false, canResend: false }), null, 'a dev identity has nothing to send')
  })

  it('offers in a call only a check that stays on the page, and leaves the rest for after it', () => {
    assert.deepEqual(offeredWays(['google', 'github'], true, onPage), { offered: ['google'], leftOut: ['github'] })
    assert.deepEqual(offeredWays(['google', 'github'], false, onPage), { offered: ['google', 'github'], leftOut: [] })
    assert.deepEqual(offeredWays(['github'], true, onPage), { offered: [], leftOut: ['github'] })
    assert.deepEqual(
      offeredWays(['google'], true, () => false),
      { offered: [], leftOut: ['google'] },
    )
  })

  it('names only the providers left for after the call, and says when there is no other way at all', () => {
    assert.equal(
      otherWaysNote({ offered: 1, leftOut: ['GitHub'], code: true }),
      'Leave the call, then continue with GitHub.',
    )
    assert.equal(
      otherWaysNote({ offered: 0, leftOut: ['Google', 'GitHub'], code: false }),
      'Leave the call, then continue with Google or GitHub.',
    )
    assert.equal(otherWaysNote({ offered: 1, leftOut: [], code: false }), null)
    assert.equal(otherWaysNote({ offered: 0, leftOut: [], code: true }), null)
    assert.equal(otherWaysNote({ offered: 0, leftOut: [], code: false }), UNLOCK.noOther)
  })
})

describe('the padlock’s words', () => {
  it('explains room entry, screen sharing and the padlock in privacy Help', () => {
    const rule = PRIVACY_RULES.find(({ lead }) => lead === 'The padlock locks your personal space.')
    assert.equal(
      rule?.rest,
      'It stays locked until you confirm it’s you. Joining a room leaves Personal available. Sharing your screen from Studio hides Personal until you stop sharing.',
    )
  })

  it('promise only that opening it asks who you are, never a passkey that may not be offered', () => {
    const words = [
      LOCK_TIP.you.label,
      EDGE_TIP.you,
      EDGE_TIP.screen,
      NOTICE.locked,
      ...PRIVACY_RULES.map((rule) => rule.rest),
    ]
    for (const said of words) assert.doesNotMatch(said, /passkey/i, said)
  })
})

/** Her light at an hour of a day. */
const lightAt = (h: number, m = 0) => lightOf(new Date(2026, 9, 4, h, m))

describe('her light by the hour (personal-moments.md §2)', () => {
  it('morning from 5, the day from 11, evening from 18, night from 22', () => {
    assert.deepEqual(
      [
        lightAt(4, 59),
        lightAt(5),
        lightAt(10, 59),
        lightAt(11),
        lightAt(17, 59),
        lightAt(18),
        lightAt(21, 59),
        lightAt(22),
        lightAt(0),
      ],
      ['night', 'morning', 'morning', 'day', 'day', 'evening', 'evening', 'night', 'night'],
    )
  })
})

describe('the place arrived at (Codex P2 on #268)', () => {
  it('is the last of the places on screen: the one moved to, from the first frame of the move', () => {
    assert.equal(placeAt(['home']), 'home')
    assert.equal(placeAt(['home', 'personal']), 'personal')
    // Back before the move settles: the reversed move goes straight to [personal, home].
    assert.equal(placeAt(['personal', 'home']), 'home')
  })
})

/** A project known by its title alone (find-projects.md). */
const titled = (projectId: string, title: string): ProjectSummary => ({
  projectId,
  title,
  role: 'admin',
  members: 1,
  room: null,
  nextSession: null,
  releases: [],
})

describe('finding a project in Work (find-projects.md)', () => {
  const list = [titled('1', 'Research notes'), titled('2', 'Ébano launch'), titled('3', 'atlas')]

  it('finds by any part of the title, whatever its case or accents', () => {
    assert.deepEqual(
      findProjects(list, 'LAUNCH').map((p) => p.projectId),
      ['2'],
    )
    assert.deepEqual(
      findProjects(list, 'ebano').map((p) => p.projectId),
      ['2'],
    )
    assert.deepEqual(
      findProjects(list, '  ').map((p) => p.projectId),
      ['1', '2', '3'],
    )
    assert.deepEqual(findProjects(list, 'zzz'), [])
  })

  it('orders A–Z by title as a person reads it, or as Work orders them (Next)', () => {
    const now = new Date('2026-10-15T12:00:00Z')
    assert.deepEqual(
      orderProjects(list, 'az', now).map((p) => p.title),
      ['atlas', 'Ébano launch', 'Research notes'],
    )
    assert.deepEqual(
      orderProjects(list, 'next', now).map((p) => p.projectId),
      ['1', '2', '3'],
    )
  })

  it('offers finding past five projects', () => {
    assert.equal(FIND_FROM, 6)
  })
})

const noteOf = (noteId: string, text: string) => ({
  id: noteId,
  text,
  keptBy: 'person' as const,
  fromTurnId: null,
  createdAt: '',
})

describe('finding a note (personal-notes-write-find.md)', () => {
  const note = noteOf
  const notes = [note('a', 'Revisar el número de marzo'), note('b', 'Call Ana'), note('c', 'NUMBERS for the deck')]

  it('narrows them by their words, whatever the case or accents, in their order', () => {
    assert.deepEqual(
      findNotes(notes, 'numero').map((n) => n.id),
      ['a'],
    )
    assert.deepEqual(
      findNotes(notes, ' num ').map((n) => n.id),
      ['a', 'c'],
    )
  })

  it('keeps them all for nothing typed', () => {
    assert.equal(findNotes(notes, '  ').length, 3)
  })

  it('folds case as Unicode does, and finds a standalone mark as written (Codex P2s on #406)', () => {
    const more = [note('d', 'ΟΔΟΣ'), note('e', 'Ship 2^8'), note('f', 'Ship 28')]
    assert.deepEqual(
      findNotes(more, 'οδος').map((n) => n.id),
      ['d'],
    )
    assert.deepEqual(
      findNotes(more, '^').map((n) => n.id),
      ['e'],
    )
  })
})

describe('Home’s line to Sophia (docs/plans/home-no-companion.md)', () => {
  it('is the line where she answers, says she can’t where she doesn’t, and holds its place until that is known', () => {
    assert.equal(homeLine(false, true), 'line')
    assert.equal(homeLine(false, false), 'cannot')
    assert.equal(homeLine(false, undefined), 'held')
  })
  it('is nothing while the space is locked: your row unlocks it', () => {
    assert.equal(homeLine(true, true), null)
    assert.equal(homeLine(true, false), null)
  })
})

describe('the note that takes the focus once one is forgotten (Codex P2 on #431)', () => {
  const ordered = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6']

  it('is the next one shown once it is gone, when Find went with it and every note is shown again', () => {
    // Find held only n3; then n1 to n6 but n3 are shown.
    assert.equal(nextShown(ordered, 'n3', ['n1', 'n2', 'n4', 'n5', 'n6']), 'n4')
    // Find held n1, n3, n4, n5 and n6; the next shown is n2, not the next match.
    assert.equal(nextShown(ordered, 'n1', ['n2', 'n3', 'n4', 'n5', 'n6']), 'n2')
  })

  it('skips the notes Find still leaves out', () => {
    assert.equal(nextShown(ordered, 'n2', ['n1', 'n5', 'n6']), 'n5')
  })

  it('is the nearest one before it when none after it is shown', () => {
    assert.equal(nextShown(ordered, 'n5', ['n1', 'n3']), 'n3')
  })

  it('is none when no note is shown', () => {
    assert.equal(nextShown(ordered, 'n1', []), null)
  })
})

const uuid = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`
/** A34's window after a seen mark, holding what `over` gives. */
const sinceWindow = (over: Partial<Since> = {}): Since => ({
  fromSequence: '3',
  toSequence: '9',
  more: false,
  decided: [],
  made: [],
  noted: [],
  open: [],
  work: [],
  names: {},
  ...over,
})

describe('what changed since you last looked, in Sophia’s sentence on Home (home-since-you-looked.md)', () => {
  const decided = (n: number) => ({
    decisionId: uuid(n),
    statement: `Decision ${String(n)}`,
    proposedBy: null,
    decidedBy: null,
    at: null,
    undoable: false,
  })
  const made = (n: number) => ({
    artifactId: uuid(n),
    artifactVersionId: uuid(n + 50),
    title: `Report ${String(n)}`,
    versionNumber: 1,
    askedBy: null,
  })
  const noted = (n: number) => ({
    entryId: uuid(n),
    kind: 'observation',
    text: `Note ${String(n)}`,
    authoredBy: 'member' as const,
    actorId: uuid(99),
    at: '2026-09-30T18:00:00.000Z',
  })
  const quiet = [
    project({ projectId: id(1), title: 'Launch plan' }),
    project({ projectId: id(2), title: 'Research notes' }),
    project({ projectId: id(3), title: 'Design review' }),
  ]
  const news = (...windows: [number, Since][]) => new Map(windows.map(([n, w]) => [id(n), w]))
  const twoAndOne = sinceWindow({ decided: [decided(1), decided(2)], made: [made(3)] })

  it('a window of two decided and one made says so: the project strong, Open Updates going to its Updates', () => {
    const said = sophiaSays(quiet, NOW, null, true, news([1, twoAndOne]))
    assert.equal(plain(said), 'Since you last looked: 2 decisions and a new report in Launch plan. Open Updates')
    assert.deepEqual(
      said.filter((s) => s.strong).map((s) => s.text),
      ['Launch plan'],
    )
    assert.deepEqual(
      said.filter((s) => s.updates !== undefined).map((s) => [s.text, s.updates]),
      [['Open Updates', id(1)]],
    )
  })

  it('an empty window says nothing; nor one never marked seen, which is everything so far, nor proposals and work', () => {
    assert.deepEqual(sophiaSays(quiet, NOW, null, true, news([1, sinceWindow()])), [])
    assert.deepEqual(sophiaSays(quiet, NOW, null, true, news([1, { ...twoAndOne, fromSequence: null }])), [])
    const leftToUpdates = sinceWindow({
      open: [{ proposalId: uuid(7), statement: 'Move the review to Monday?' }],
      work: [{ taskId: uuid(8), kind: 'research', state: 'running' }],
    })
    assert.deepEqual(sophiaSays(quiet, NOW, null, true, news([1, leftToUpdates])), [])
    // A window for a project Home doesn't hold has nobody to name.
    assert.deepEqual(sophiaSays(quiet, NOW, null, true, news([9, twoAndOne])), [])
  })

  it('a window whose only lines are the reader’s says nothing: what they did is no news to them (review round 1)', () => {
    // `noted` keeps its notes in uuid(99)'s name: they are the reader here, and decided and asked for the rest.
    const reader = uuid(99)
    const theirOwn = sinceWindow({
      decided: [{ ...decided(1), proposedBy: uuid(98), decidedBy: reader }],
      made: [{ ...made(2), askedBy: reader }],
      noted: [noted(3)],
    })
    assert.deepEqual(sophiaSays(quiet, NOW, null, true, unsaid(news([1, theirOwn]), {}, reader)), [])
  })

  it('the call, a session about to start and a live room come first: it never speaks over them', () => {
    const windows = news([1, twoAndOne])
    assert.equal(
      plain(sophiaSays(quiet, NOW, { title: 'Launch plan' }, true, windows)),
      'You’re in the room for Launch plan.',
    )
    const soon = [...quiet, project({ projectId: id(4), title: 'Weekly standup', nextSession: session(10) })]
    assert.equal(plain(sophiaSays(soon, NOW, null, true, windows)), 'Pitch run in Weekly standup starts in 10 min.')
    const live = [
      ...quiet,
      project({ projectId: id(5), title: 'Pitch deck', room: { people: ['Davide'], sophia: true } }),
    ]
    assert.equal(plain(sophiaSays(live, NOW, null, true, windows)), 'Davide and Sophia are in Pitch deck.')
    // Nothing while the projects load.
    assert.deepEqual(sophiaSays(undefined, NOW, null, true, windows), [])
  })

  it('across projects: the counts are all of theirs, the one with the most is named, then how many more', () => {
    const oneNote = sinceWindow({ noted: [noted(4)] })
    assert.equal(
      plain(sophiaSays(quiet, NOW, null, true, news([2, oneNote], [3, twoAndOne]))),
      'Since you last looked: 2 decisions, a new report and a note kept in Design review and 1 more project. Open Updates',
    )
    assert.equal(
      plain(sophiaSays(quiet, NOW, null, true, news([1, oneNote], [2, oneNote], [3, oneNote]))),
      'Since you last looked: 3 notes kept in Launch plan and 2 more projects. Open Updates',
    )
    // A tie goes to Work's order: the first row.
    assert.equal(
      sophiaSays(quiet, NOW, null, true, news([3, oneNote], [2, oneNote])).find((s) => s.updates)?.updates,
      id(2),
    )
  })

  it('says one of each in words, and that more lies after a window that holds only its first part', () => {
    const one = sinceWindow({ decided: [decided(1)], made: [made(2)], noted: [noted(3)] })
    assert.equal(
      plain(sophiaSays(quiet, NOW, null, true, news([1, one]))),
      'Since you last looked: a decision, a new report and a note kept in Launch plan. Open Updates',
    )
    assert.equal(
      plain(sophiaSays(quiet, NOW, null, true, news([1, { ...twoAndOne, more: true }]))),
      'Since you last looked: 2 decisions, a new report and more in Launch plan. Open Updates',
    )
  })
})
