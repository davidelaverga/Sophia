import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import type { MissionDecision, ProjectionCoverage } from '@sophia/contracts'
import type { ConversationMessage, ConversationReply, ConversationSummary } from '../../api/conversations.ts'
import {
  NAMED_AT_MOST,
  acceptedOf,
  askUnansweredWords,
  continuesRun,
  coverageWords,
  firstsIn,
  initialOf,
  withMessage,
  firstWords,
  gistOf,
  withLastMessage,
  rowsKnown,
  lastSaid,
  pendingOf,
  byActivity,
  contributorsLine,
  matching,
  messageBy,
  narrowed,
  newestWords,
  openWords,
  unjudged,
  unjudgedWords,
  replyEndWords,
  replyOf,
  replyOpen,
  listWithdrawn,
  remainsAfter,
  withWithdrawn,
  type ReadPages,
  type Remains,
  type Unnamed,
} from './conversation-list.ts'

const ME = 'me'

/** Only conversation a's thread held, as read here. */
const heldForA = (held: ReturnType<typeof page>) => (id: string) => (id === 'a' ? held : undefined)

/** What a row's coverage says, where there is a row. */
const words = (c: ProjectionCoverage | undefined) => (c ? coverageWords(c) : 'no row')

/** What a withdrawal leaves, as remainsAfter says it: by default nobody's writer, Sophia staying, place 3. */
const remainsOf = (over: Partial<Remains>): Remains => ({
  writer: null,
  writerStays: false,
  writerName: null,
  writerIsReader: false,
  writerPlaces: [],
  firsts: new Map<string, number>(),
  sophiaStays: true,
  seq: 3,
  newestShown: null,
  ...over,
})

/** 01:0m on 7 October: Codex's minutes. */
const minute = (m: number) => `2026-10-07T01:0${String(m)}:00.000Z`

const notAssessed = {
  state: 'not_assessed',
  complete: false,
  fromSeq: null,
  throughSeq: null,
  newer: 0,
  generatedAt: null,
  replyId: null,
  eligibilityRevision: null,
  ledgerRevision: null,
} as const

const conversation = (over: Partial<ConversationSummary> = {}): ConversationSummary => ({
  id: 'c1',
  title: 'What makes a report worth reading?',
  revision: 1,
  summary: null,
  summaryCoverage: notAssessed,
  lastAt: '2026-10-06T09:40:00.000Z',
  contributors: [],
  sophia: false,
  openQuestions: 0,
  questionsCoverage: notAssessed,
  output: null,
  lastMessage: null,
  ...over,
})

describe('contributorsLine', () => {
  it('says there may be others once it names as many as A33 lets it (PR #199 review)', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ actorId: `a${String(i)}`, name: `N${String(i)}` }))
    assert.match(contributorsLine(conversation({ contributors: many }), 'a199'), /N198, You and others$/)
    assert.doesNotMatch(contributorsLine(conversation({ contributors: many.slice(0, 199) }), ME), /others/)
  })

  it('names who wrote there, mine as You, and Sophia only where she answered', () => {
    const c = conversation({
      contributors: [
        { actorId: 'l', name: 'Lucía' },
        { actorId: ME, name: 'Fixture viewer' },
      ],
      sophia: true,
    })
    assert.equal(contributorsLine(c, ME), 'Lucía, You · Sophia')
    assert.equal(contributorsLine({ ...c, sophia: false }, ME), 'Lucía, You')
  })

  it('with nobody but Sophia, says Sophia; with nobody, says nobody yet', () => {
    assert.equal(contributorsLine(conversation({ sophia: true }), ME), 'Sophia')
    assert.equal(contributorsLine(conversation(), ME), 'Nobody has written yet')
  })

  it('a row by its title only says who wrote there isn’t known, never nobody (Codex at bfc2635c)', () => {
    assert.equal(contributorsLine({ ...conversation(), partial: true }, ME), 'Who wrote here isn’t known yet')
    assert.equal(
      contributorsLine({ ...conversation({ sophia: true }), partial: true }, ME),
      'Who wrote here isn’t known yet',
    )
  })
})

describe('newestWords: a list of the newest only says what it holds (Codex CX-0067)', () => {
  it('as read, nothing besides: older ones can’t be opened from it (control, as before)', () => {
    assert.equal(
      newestWords(200, 0),
      'Only the newest 200 conversations are listed here: older ones can’t be opened from this list yet.',
    )
  })

  it('with starts made here shown besides: they are said, and only the others are said not to open', () => {
    assert.equal(
      newestWords(200, 1),
      'Only the newest 200 conversations are listed here, and the one you started here: other older ones can’t be ' +
        'opened from this list yet.',
    )
    assert.match(
      newestWords(3, 2),
      /^Only the newest 3 conversations are listed here, and the 2 you started here: other/,
    )
  })
})

describe('openWords', () => {
  it('counts the open questions in words', () => {
    assert.equal(openWords(0), 'No open questions')
    assert.equal(openWords(1), '1 open question')
    assert.equal(openWords(2), '2 open questions')
  })
})

describe('byActivity', () => {
  it('puts the newest activity first, whatever order they came in', () => {
    const older = conversation({ id: 'a', lastAt: '2026-10-04T11:00:00.000Z' })
    const newer = conversation({ id: 'b', lastAt: '2026-10-06T09:40:00.000Z' })
    assert.deepEqual(
      byActivity([older, newer]).map((c) => c.id),
      ['b', 'a'],
    )
  })
})

describe('matching', () => {
  it('keeps the titles that have the words, in any case and with or without accents', () => {
    const all = [
      conversation({ id: 'a', title: 'Short or long briefs?' }),
      conversation({ id: 'b', title: 'Lucía’s data' }),
    ]
    assert.deepEqual(
      matching(all, '  BRIEF ').map((c) => c.id),
      ['a'],
    )
    assert.deepEqual(
      matching(all, 'lucia').map((c) => c.id),
      ['b'],
    )
    assert.equal(matching(all, '').length, 2)
    // Every word, in any order.
    assert.deepEqual(
      matching(all, 'briefs short').map((c) => c.id),
      ['a'],
    )
    assert.equal(matching(all, 'short data').length, 0)
  })
})

describe('gistOf', () => {
  const lucia = { actorId: 'lucia', name: 'Lucía' }
  const at = '2026-10-06T09:40:00.000Z'
  it('says the last message, who said it first; else the summary', () => {
    const withSummary = conversation({ summary: 'Short or long.', contributors: [lucia] })
    assert.equal(gistOf(withSummary, ME), 'Short or long.')
    assert.equal(gistOf({ ...withSummary, lastMessage: null }, ME), 'Short or long.')
    const said = (author: 'member' | 'sophia', actorId: string | null, name: string | null = null) =>
      gistOf({ ...withSummary, lastMessage: { author, actorId, name, text: 'One page.', at } }, ME)
    assert.equal(said('member', ME), 'You: One page.')
    assert.equal(said('sophia', null), 'Sophia: One page.')
    assert.equal(said('member', 'lucia'), 'Lucía: One page.')
    assert.equal(said('member', 'gone'), 'Someone: One page.')
    // Not listed, but the message names them.
    assert.equal(said('member', 'marco', 'Marco'), 'Marco: One page.')
  })
})

describe('withLastMessage', () => {
  it('puts a confirmed message as its conversation’s last, its opening cut at 140', () => {
    const at = '2026-10-07T10:00:00.000Z'
    const said = { author: 'member' as const, actorId: ME, name: 'You', text: 'Two pages.', at }
    const list = [
      conversation({ id: 'a', lastMessage: null }),
      conversation({ id: 'b', lastMessage: { ...said, text: 'Old.' } }),
    ]
    const next = withLastMessage(list, 'a', said)
    assert.equal(next[0]?.lastMessage?.text, 'Two pages.')
    assert.equal(next[1]?.lastMessage?.text, 'Old.')
    assert.equal(withLastMessage(list, 'a', { ...said, text: 'x'.repeat(200) })[0]?.lastMessage?.text.length, 140)
    // A withdrawn message (no words) is never anyone's last line.
    assert.equal(withLastMessage(list, 'a', { ...said, text: null })[0]?.lastMessage, null)
  })
})

describe('a confirmed message moves its row’s last activity up, never back (PR #199 r4238826987)', () => {
  const said = (at: string, seq?: number) => ({
    author: 'member' as const,
    actorId: ME,
    name: 'You',
    text: 'Sent.',
    at,
    ...(seq === undefined ? {} : { seq }),
  })

  it('later than the row: its time is the row’s now, so it sorts first and says it; the list read’s is kept', () => {
    const list: (ConversationSummary & Unnamed)[] = [
      conversation({ id: 'b', lastAt: '2026-10-07T10:00:00.000Z' }),
      conversation({ id: 'a', lastAt: '2026-10-07T09:00:00.000Z' }),
    ]
    const next = withLastMessage(list, 'a', said('2026-10-07T10:05:00.000Z'))
    const a = next.find((c) => c.id === 'a')
    assert.equal(a?.lastAt, '2026-10-07T10:05:00.000Z')
    assert.equal(a?.listAt, '2026-10-07T09:00:00.000Z')
    assert.deepEqual(
      byActivity(next).map((c) => c.id),
      ['a', 'b'],
    )
  })

  it('an older receipt never moves it back; one taken by its place but stamped earlier keeps the later time', () => {
    const row: ConversationSummary & Unnamed = conversation({
      id: 'a',
      lastAt: '2026-10-07T09:00:00.000Z',
      messageSeq: 1,
    })
    const once = withLastMessage([row], 'a', said('2026-10-07T10:05:00.000Z', 3))
    assert.equal(withLastMessage(once, 'a', said('2026-10-07T10:01:00.000Z', 2))[0]?.lastAt, '2026-10-07T10:05:00.000Z')
    const skewed = withLastMessage(once, 'a', said('2026-10-07T10:04:00.000Z', 4))[0]
    assert.equal(skewed?.lastMessage?.seq, 4)
    assert.equal(skewed?.lastAt, '2026-10-07T10:05:00.000Z')
    const again = withLastMessage(once, 'a', said('2026-10-07T10:09:00.000Z', 5))[0]
    assert.deepEqual([again?.lastAt, again?.listAt], ['2026-10-07T10:09:00.000Z', '2026-10-07T09:00:00.000Z'])
  })
})

describe('a receipt against the list’s row: only a row read before the message takes it (Codex, CX-0027)', () => {
  const sentAt = '2026-10-07T10:00:00.000Z'
  const receipt = { author: 'member' as const, actorId: ME, name: 'You', text: 'Seq 2, withdrawn since.', at: sentAt }
  const row = (lastAt: string, text: string, at = lastAt) => [
    conversation({ id: 'a', lastAt, lastMessage: { author: 'member', actorId: ME, name: 'You', text, at } }),
  ]
  const after = (list: ReturnType<typeof row>) => withLastMessage(list, 'a', receipt)[0]?.lastMessage?.text

  it('a row read before the message was written (its last activity earlier) takes it', () => {
    assert.equal(after(row('2026-10-07T09:55:00.000Z', 'Seq 1.')), 'Seq 2, withdrawn since.')
  })

  it('a row read since (its last activity the message’s own time: withdrawn since, seq 1 shown) keeps what it says', () => {
    // The list read after the withdrawal shows seq 1 again; the conversation's last activity is still seq 2's time.
    assert.equal(after(row(sentAt, 'Seq 1.', '2026-10-07T09:55:00.000Z')), 'Seq 1.')
  })

  it('a row read after a later message keeps it; equal times keep the row (it may lag, never go back)', () => {
    assert.equal(after(row('2026-10-07T10:05:00.000Z', 'Said since.')), 'Said since.')
    assert.equal(after(row(sentAt, 'Seq 1, the same millisecond.')), 'Seq 1, the same millisecond.')
  })
})

describe('a receipt against a row that says its order: messageSeq decides (CC-0023, Codex’s five invariants)', () => {
  const at = '2026-10-07T10:00:00.000Z'
  const said = (seq: number, text = `Seq ${String(seq)}.`) => ({
    author: 'member' as const,
    actorId: ME,
    name: 'You',
    text,
    at,
    seq,
  })
  const row = (messageSeq: number | undefined, lastMessage: ReturnType<typeof said> | null) =>
    conversation({ id: 'a', lastAt: at, revision: 6, ...(messageSeq === undefined ? {} : { messageSeq }), lastMessage })
  const take = (r: ReturnType<typeof row>, m: { at: string; seq?: number; text: string | null }) =>
    withLastMessage([r], 'a', { author: 'member', actorId: ME, name: 'You', ...m })[0]

  it('CX-0027: the row read after seq 2 (watermark 2, seq 1 shown since its withdrawal) keeps seq 1', () => {
    assert.equal(take(row(2, said(1)), said(2, 'Withdrawn since.'))?.lastMessage?.text, 'Seq 1.')
  })

  it('two messages in one millisecond: a row read before the second (watermark 1) takes it; its watermark moves', () => {
    const after = take(row(1, said(1)), said(2))
    assert.equal(after?.lastMessage?.text, 'Seq 2.')
    assert.equal(after?.lastMessage?.seq, 2)
    assert.equal(after?.messageSeq, 2)
    // Nothing else is made up: its revision and last activity as the list read said them.
    assert.equal(after?.revision, 6)
    assert.equal(after?.lastAt, at)
  })

  it('a cleared preview is no permission, nor an equal place; a lower watermark is, preview or not', () => {
    assert.equal(take(row(2, null), said(2))?.lastMessage, null)
    assert.equal(take(row(1, null), said(2))?.lastMessage?.text, 'Seq 2.')
  })

  it('receipts 3 then 2: the 3 moves the watermark, and the 2 that comes after never passes it', () => {
    const after3 = take(row(1, said(1)), said(3))
    assert.equal(after3?.messageSeq, 3)
    const after2 = after3 && take(after3, said(2))
    assert.equal(after2?.lastMessage?.text, 'Seq 3.')
    assert.equal(after2?.messageSeq, 3)
  })

  it('only one side ordered (a row without messageSeq, or a receipt without seq): by lastAt, ties keep the row', () => {
    assert.equal(take(row(undefined, said(1)), said(2))?.lastMessage?.text, 'Seq 1.')
    assert.equal(take(row(1, said(1)), { at, text: 'Unplaced.' })?.lastMessage?.text, 'Seq 1.')
    const later = { at: '2026-10-07T10:05:00.000Z', text: 'Unplaced, later.' }
    assert.equal(take(row(undefined, said(1)), later)?.lastMessage?.text, 'Unplaced, later.')
  })

  it('a row without messageSeq, receipts 3 then 2: the opening put there bounds it; lastAt moves up, never back (Codex)', () => {
    // Codex's L0 at 7969d40: {lastAt 01:00, no opening}; seq 3 at 01:03, then seq 2 at 01:02 took the row back to 2.
    const bare: ConversationSummary & Unnamed = conversation({
      id: 'a',
      lastAt: minute(0),
      revision: 6,
      lastMessage: null,
    })
    const step = (r: typeof bare, seq: number | undefined, m: number) =>
      withLastMessage([r], 'a', {
        author: 'member',
        actorId: ME,
        name: 'You',
        text: `Seq ${String(seq ?? m)}.`,
        at: minute(m),
        ...(seq === undefined ? {} : { seq }),
      })[0] ?? r
    const after3 = step(bare, 3, 3)
    assert.equal(after3.lastMessage?.text, 'Seq 3.')
    // Its last activity is the receipt's time now, the list read's kept (PR #199 r4238826987).
    assert.deepEqual([after3.lastAt, after3.listAt], [minute(3), minute(0)])
    assert.equal(after3.revision, 6)
    assert.equal(after3.messageSeq, undefined)
    assert.equal(step(after3, 2, 2).lastMessage?.text, 'Seq 3.')
    // Unplaced receipts too; and one at the opening's own time keeps the row (it may lag, never go back).
    assert.equal(step(step(bare, undefined, 3), undefined, 2).lastMessage?.text, 'Seq 3.')
    assert.equal(step(after3, 4, 3).lastMessage?.text, 'Seq 3.')
    // The ordered control: messageSeq 1 moves to 3 and keeps 3.
    const ordered = step(step({ ...bare, messageSeq: 1 }, 3, 3), 2, 2)
    assert.equal(ordered.lastMessage?.text, 'Seq 3.')
    assert.equal(ordered.messageSeq, 3)
  })
})

describe('rowsKnown by place, within its conversation (CC-0023)', () => {
  const at = '2026-10-07T10:00:00.000Z'
  const says = (seq: number, text: string) => ({ author: 'member' as const, actorId: ME, name: 'You', text, at, seq })
  const rows = (lastMessage: ReturnType<typeof says>) => [
    conversation({ id: 'a', lastMessage }),
    conversation({ id: 'b', lastMessage }),
  ]
  const thread = () =>
    page([
      message('m2', { seq: 2, at, actorId: ME, author: 'member', text: null, withdrawn: { at } }),
      message('m3', { seq: 3, at, actorId: ME, author: 'member', text: 'Seq 3, still said.' }),
    ])
  /** Only conversation a's thread is held. */
  const heldOf = (id: string) => (id === 'a' ? thread() : undefined)

  it('the row says place 2, held withdrawn: it says none; another conversation’s row, saying its own 2, is untouched', () => {
    const after = rowsKnown(rows(says(2, 'Seq 2.')), heldOf)
    assert.equal(after[0]?.lastMessage, null)
    assert.equal(after[1]?.lastMessage?.seq, 2)
  })

  it('the row says place 3 (same writer and millisecond as the withdrawn 2): the same rows', () => {
    const list = rows(says(3, 'Seq 3, still said.'))
    assert.equal(rowsKnown(list, heldOf), list)
  })

  it('a list answer from before the withdrawal, shown after the thread’s read: none still (Codex at 7969d40)', () => {
    // The thread's read came first and the row was cleared; then a list read that set out before the withdrawal
    // answered with its words. Whatever answer is shown, the thread held says what is so.
    const cleared = rowsKnown(rows(says(2, 'Seq 2.')), heldOf)
    assert.equal(cleared[0]?.lastMessage, null)
    const stale = rows(says(2, 'SYNTHETIC LATE LIST GET WITHDRAWN'))
    assert.equal(rowsKnown(stale, heldOf)[0]?.lastMessage, null)
    // No thread held for it: the list as it says it (a current list read never says a withdrawn place).
    assert.equal(
      rowsKnown(stale, () => undefined),
      stale,
    )
  })
})

describe('rowsKnown: who wrote there and Sophia’s part, for a withdrawal its list read may not have known (r4236040713)', () => {
  const at = '2026-10-07T10:00:00.000Z'
  const later = { at: '2026-10-07T10:01:00.000Z' }
  const rowA = (lastMessage: ConversationSummary['lastMessage'], over: Partial<ConversationSummary> = {}) =>
    conversation({
      id: 'a',
      lastAt: at,
      contributors: [
        { actorId: ME, name: 'You' },
        { actorId: 'bo', name: 'Bo' },
      ],
      sophia: true,
      lastMessage,
      ...over,
    })
  // Bo's only message (place 4) and Sophia's answer to it (place 5), both withdrawn; your place 3 said.
  const held = () =>
    page([
      message('m3', { seq: 3, at, actorId: ME, author: 'member', text: 'Seq 3.' }),
      message('m4', { seq: 4, at, actorId: 'bo', author: 'member', text: null, withdrawn: later }),
      message('m5', { seq: 5, at, actorId: null, author: 'sophia', text: null, withdrawn: later }),
    ])
  const sophiaSays = { author: 'sophia' as const, actorId: null, name: 'Sophia', text: 'Five.', at, seq: 5 }

  it('seen after the list read set out: Bo and Sophia’s part go with the opening; you stay', () => {
    const [a] = rowsKnown([rowA(sophiaSays)], heldForA(held()), () => true)
    assert.deepEqual(
      a?.contributors.map((p) => p.actorId),
      [ME],
    )
    assert.equal(a?.sophia, false)
    assert.equal(a?.lastMessage, null)
  })

  it('seen before it set out, or older than a message the row knows of: the rows as the list read says them', () => {
    const says3 = { author: 'member' as const, actorId: ME, name: 'You', text: 'Seq 3.', at, seq: 3 }
    const current = [rowA(says3)]
    assert.equal(
      rowsKnown(current, heldForA(held()), () => false),
      current,
    )
    const knew = [rowA(says3, { lastAt: '2026-10-07T10:02:00.000Z' })]
    assert.equal(
      rowsKnown(knew, heldForA(held()), () => true),
      knew,
    )
  })

  it('its last activity moved on since by a confirmed message: judged by what the list read said (r4238826987)', () => {
    const says3 = { author: 'member' as const, actorId: ME, name: 'You', text: 'Seq 3.', at, seq: 3 }
    const moved = [{ ...rowA(says3, { lastAt: '2026-10-07T10:02:00.000Z' }), listAt: at }]
    const [a] = rowsKnown(moved, heldForA(held()), () => true)
    assert.deepEqual(
      a?.contributors.map((p) => p.actorId),
      [ME],
    )
    assert.equal(a?.sophia, false)
  })
})

describe('rowsKnown, a row without its place: matched by writer, actor and time (Codex, CX-0027)', () => {
  const at = '2026-10-07T10:00:00.000Z'
  const says = { author: 'member' as const, actorId: ME, name: 'You', text: 'Seq 2, withdrawn since.', at }
  const rows = (lastMessage: typeof says | null) => [
    conversation({ id: 'a', lastMessage }),
    conversation({ id: 'b', lastMessage: says }),
  ]
  const thread = (withdrawn: boolean) =>
    page([
      message('m1', { seq: 1 }),
      message('m2', {
        seq: 2,
        at,
        actorId: ME,
        author: 'member',
        text: withdrawn ? null : says.text,
        withdrawn: withdrawn ? { at: '2026-10-07T10:01:00.000Z' } : null,
      }),
    ])

  it('the row’s words are the withdrawn message’s (its writer, actor and time): they go, that row only', () => {
    const after = rowsKnown(rows(says), heldForA(thread(true)))
    assert.equal(after[0]?.lastMessage, null)
    assert.equal(after[1]?.lastMessage?.text, says.text)
  })

  it('m2 withdrawn and m3 said in the same millisecond by the same writer, the row m3’s: it stays (Codex’s control)', () => {
    const list = rows({ ...says, text: 'Seq 3, still said.' })
    const both = page([
      message('m2', { seq: 2, at, actorId: ME, author: 'member', text: null, withdrawn: { at } }),
      message('m3', { seq: 3, at, actorId: ME, author: 'member', text: 'Seq 3, still said.' }),
    ])
    assert.equal(rowsKnown(list, heldForA(both)), list)
  })

  it('nothing withdrawn here, another message’s words, or no rows: as they were', () => {
    const list = rows(says)
    assert.equal(rowsKnown(list, heldForA(thread(false))), list)
    const other = rows({ ...says, at: '2026-10-07T09:55:00.000Z', text: 'Seq 1.' })
    assert.equal(rowsKnown(other, heldForA(thread(true))), other)
    assert.deepEqual(rowsKnown([], heldForA(thread(true))), [])
  })
})

describe('a receipt after its message was withdrawn, or a later one said (Codex, CX-0022)', () => {
  it('leaves the pages holding it withdrawn; the thread’s last words are another’s: none from the receipt', () => {
    const gone = message('m9', { seq: 9, text: null, name: null, withdrawn: { at: '2026-10-07T10:01:00.000Z' } })
    const read = page([message('m1', { seq: 1 }), gone])
    const after = withMessage(read, message('m9', { seq: 9, text: 'SYNTHETIC-WITHDRAWN-LATE-SEND' }))
    assert.equal(after, read)
    assert.equal(lastSaid(after)?.id, 'm1')
    assert.equal(lastSaid(undefined), undefined)
  })

  it('a later message said since, its time tied with the receipt’s, is the thread’s last: the receipt says nothing', () => {
    const at = '2026-10-07T10:00:00.000Z'
    const read = page([message('m9', { seq: 9, at }), message('m10', { seq: 10, at })])
    assert.equal(lastSaid(withMessage(read, message('m9', { seq: 9, at })))?.id, 'm10')
  })
})

describe('narrowed', () => {
  const lucia = { actorId: 'lucia', name: 'Lucía' }
  const me = { actorId: ME, name: 'You' }
  const all = [
    conversation({ id: 'open-mine', title: 'Briefs', openQuestions: 2, contributors: [me, lucia] }),
    conversation({ id: 'open-theirs', title: 'Data', openQuestions: 1, contributors: [lucia] }),
    conversation({ id: 'closed-mine', title: 'Briefs again', contributors: [me] }),
    conversation({ id: 'closed-theirs', title: 'Setup', contributors: [lucia] }),
  ]
  const ids = (typed: string, open: boolean, mine: boolean) => narrowed(all, { typed, open, mine }, ME).map((c) => c.id)
  it('Open keeps those with an open question; Mine those I wrote in; both, those that are both', () => {
    assert.deepEqual(ids('', false, false), ['open-mine', 'open-theirs', 'closed-mine', 'closed-theirs'])
    assert.deepEqual(ids('', true, false), ['open-mine', 'open-theirs'])
    assert.deepEqual(ids('', false, true), ['open-mine', 'closed-mine'])
    assert.deepEqual(ids('', true, true), ['open-mine'])
  })
  it('the title words narrow with them', () => {
    assert.deepEqual(ids('briefs', false, true), ['open-mine', 'closed-mine'])
    assert.deepEqual(ids('briefs', true, false), ['open-mine'])
    assert.deepEqual(ids('setup', true, false), [])
  })
  it('a row by its title only passes neither Open nor Mine, and is counted as unjudged (PR #199 r4238709220)', () => {
    // Whatever its row held when it was started: none of it is judged.
    const partial = {
      ...conversation({ id: 'partial', title: 'Briefs, started', openQuestions: 3 }),
      partial: true as const,
    }
    const withIt = [...all, { ...partial, contributors: [me] }]
    const of = (open: boolean, mine: boolean, typed = '') =>
      narrowed(withIt, { typed, open, mine }, ME).map((c) => c.id)
    assert.deepEqual(of(false, false), ['open-mine', 'open-theirs', 'closed-mine', 'closed-theirs', 'partial'])
    assert.deepEqual(of(true, false), ['open-mine', 'open-theirs'])
    assert.deepEqual(of(false, true), ['open-mine', 'closed-mine'])
    assert.equal(unjudged(withIt, { typed: '', open: true, mine: false }), 1)
    assert.equal(unjudged(withIt, { typed: 'briefs', open: false, mine: true }), 1)
    // Not narrowed by Open or Mine, or its title not typed: none is left out unjudged.
    assert.equal(unjudged(withIt, { typed: 'briefs', open: false, mine: false }), 0)
    assert.equal(unjudged(withIt, { typed: 'setup', open: true, mine: false }), 0)
    assert.equal(unjudgedWords(1), 'One more may match: it’s known here by its title only.')
    assert.equal(unjudgedWords(2), '2 more may match: they’re known here by their titles only.')
  })
})

const decision = (id: string, decidedAt: string | null, state: MissionDecision['state'] = 'accepted') =>
  ({ id, statement: id, state, decidedAt, createdAt: '2026-10-01T00:00:00.000Z' }) as unknown as MissionDecision

describe('acceptedOf', () => {
  it('shows the three newest accepted decisions and counts the rest', () => {
    const all = ['1', '2', '3', '4', '5'].map((n) => decision(n, `2026-10-0${n}T09:00:00.000Z`))
    const { shown, more } = acceptedOf(all)
    assert.deepEqual(
      shown.map((d) => d.id),
      ['5', '4', '3'],
    )
    assert.equal(more, 2)
  })

  it('all of them, newest first, when all are asked for (C9)', () => {
    const all = ['1', '2', '3', '4', '5'].map((n) => decision(n, `2026-10-0${n}T09:00:00.000Z`))
    const { shown, more } = acceptedOf(all, true)
    assert.deepEqual(
      shown.map((d) => d.id),
      ['5', '4', '3', '2', '1'],
    )
    assert.equal(more, 0)
  })

  it('never shows what wasn’t accepted', () => {
    const { shown, more } = acceptedOf([decision('a', null, 'proposed'), decision('b', '2026-10-02T00:00:00.000Z')])
    assert.deepEqual(
      shown.map((d) => d.id),
      ['b'],
    )
    assert.equal(more, 0)
  })
})

describe('messageBy', () => {
  it('names Sophia, mine as You, and a member by name', () => {
    assert.equal(messageBy({ author: 'sophia', actorId: null, name: null }, ME), 'Sophia')
    assert.equal(messageBy({ author: 'member', actorId: ME, name: 'Fixture viewer' }, ME), 'You')
    assert.equal(messageBy({ author: 'member', actorId: 'l', name: 'Lucía' }, ME), 'Lucía')
    assert.equal(messageBy({ author: 'member', actorId: 'x', name: null }, ME), 'A member')
  })
})

describe('pendingOf', () => {
  it('shows the three newest proposals and counts the rest', () => {
    const all = ['1', '2', '3', '4'].map((n) => decision(n, `2026-10-0${n}T09:00:00.000Z`, 'proposed'))
    const { shown, more } = pendingOf(all)
    assert.deepEqual(
      shown.map((d) => d.id),
      ['4', '3', '2'],
    )
    assert.equal(more, 1)
  })
})

const reply = (over: Partial<ConversationReply> = {}): ConversationReply => ({
  id: 'r1',
  messageId: 'm1',
  state: 'pending',
  reason: null,
  answerId: null,
  askedAt: '2026-10-06T10:05:00.000Z',
  settledAt: null,
  ...over,
})
const message = (id: string, over: Partial<ConversationMessage> = {}): ConversationMessage => ({
  id,
  seq: 1,
  author: 'member',
  actorId: ME,
  name: 'You',
  text: 'Hello',
  at: '2026-10-06T10:05:00.000Z',
  withdrawn: null,
  ask: null,
  replyTo: null,
  ...over,
})

describe('the request a message asked, never the clock (CON01-A09)', () => {
  it('is open while pending or running only; an uncertain one (outcome_unknown) has ended, as 0064 binds it', () => {
    for (const state of ['pending', 'running'] as const) assert.equal(replyOpen({ state }), true)
    for (const state of ['answered', 'failed', 'cancelled', 'blocked', 'outcome_unknown'] as const)
      assert.equal(replyOpen({ state }), false)
  })

  it("reads the request off the asking message only: a later message of Sophia's to another request settles nothing", () => {
    const messages = [
      message('m1', { ask: reply() }),
      message('m2', {
        author: 'sophia',
        actorId: null,
        name: 'Sophia',
        at: '2026-10-06T10:09:00.000Z',
        replyTo: { messageId: 'm0', replyId: 'r0' },
      }),
    ]
    assert.equal(replyOf(messages, 'm1')?.state, 'pending')
    assert.equal(replyOf(messages, 'absent'), undefined)
  })

  it('says why a request ended without an answer, and nothing for one answered or open', () => {
    assert.match(replyEndWords(reply({ state: 'blocked', reason: 'replies_not_enabled' })) ?? '', /doesn’t answer/)
    assert.match(replyEndWords(reply({ state: 'blocked', reason: 'no_grant' })) ?? '', /aren’t on/)
    assert.equal(
      replyEndWords(reply({ state: 'blocked', reason: 'insufficient_evidence' })),
      'The selected passage doesn’t contain enough evidence to answer.',
    )
    assert.match(replyEndWords(reply({ state: 'failed' })) ?? '', /couldn’t answer/)
    assert.match(replyEndWords(reply({ state: 'cancelled', reason: 'source_withdrawn' })) ?? '', /withdrawn/)
    assert.equal(replyEndWords(reply({ state: 'answered', answerId: 'a1' })), null)
    assert.equal(replyEndWords(reply()), null)
  })

  it('describes current source availability whether the request answered before or was blocked on first send', () => {
    const sourceUnavailable = reply({ state: 'blocked', reason: 'source_unavailable', answerId: null })
    assert.equal(replyEndWords(sourceUnavailable), 'A source for this reply isn’t available in Work.')
  })

  it('an Ask whose outcome isn’t known: the wait is over, what it ran and used isn’t settled, and still counts', () => {
    const ended = replyEndWords(reply({ state: 'outcome_unknown' })) ?? ''
    assert.match(ended, /No answer came, and none will\./)
    assert.match(ended, /isn’t known yet/)
    assert.match(ended, /still counts/)
    assert.match(ended, /Asking again asks anew\./)
    // Not the Send's own unconfirmed receipt (client.ts), nor a promise that anything goes again by itself.
    assert.doesNotMatch(ended, /No reply from Sophia|confirm|again by itself|tries once more/)
  })
})

// Every reason the API can put in `capability.askReason`: A33 types it as a code (a pattern, no enum), and
// The project capability's SQL reasons still have their historical copy contract. The two Finch API scope markers
// are consumed before they reach that copy and have their own presentation tests.
const MIGRATIONS = new URL('../../../../../db/migrations/', import.meta.url)

/** A migration that (re)defines the function, and the body it gives it, between any `$tag$` pair. */
const DEFINES = /CREATE (?:OR REPLACE )?FUNCTION sophia\.conversation_ask_capability\(/
const DEFINITION =
  /CREATE (?:OR REPLACE )?FUNCTION sophia\.conversation_ask_capability\([\s\S]*?\$(\w*)\$([\s\S]*?)\$\1\$/

/** The body each migration that defines the function gives it, in order; one whose body can't be read is an error. */
function definedBodies(migrations: readonly string[]): string[] {
  return migrations
    .filter((sql) => DEFINES.test(sql))
    .map((sql) => {
      const body = DEFINITION.exec(sql)?.[2]
      // A definition read as none would hide its reasons: nothing passes on it.
      if (body === undefined) throw new Error('a migration defines sophia.conversation_ask_capability unread here')
      return body
    })
}

function askReasonsInDatabase(): string[] {
  const migrations = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .toSorted()
    .map((f) => readFileSync(new URL(f, MIGRATIONS), 'utf8'))
  return askReasonsFrom(migrations)
}

function askReasonsFrom(migrations: readonly string[]): string[] {
  const bodies = definedBodies(migrations)
  const latest = bodies.at(-1)
  assert.ok(latest !== undefined, 'no migration defines sophia.conversation_ask_capability')
  const sources = [latest]
  if (/^\s*SELECT sophia\.conversation_reply_capability_for\(p_project,NULL,false\)\s*$/u.test(latest)) {
    // 0209's wrapper delegates to a byte-checked predecessor, with an additional Finch-specific refusal.
    const migration = migrations.findLast((sql) => DEFINES.test(sql))
    const inherited = bodies.at(-2)
    const rewrite =
      /DECLARE d text:=pg_get_functiondef\('sophia\.conversation_ask_capability\(uuid\)'::regprocedure\);[\s\S]*?END \$\$;/u.exec(
        migration ?? '',
      )?.[0]
    assert.ok(inherited && rewrite, 'read the inherited capability body and its Work scope rewrite')
    sources.push(inherited, rewrite.replaceAll("''", "'"))
  }
  return [
    ...new Set([...sources.join(' ').matchAll(/RETURN '([a-z_]+)'/g)].map(([, reason]) => reason ?? '')),
  ].toSorted()
}

const YET = 'Sophia doesn’t answer here yet'
const AWAY = 'Sophia can’t be reached right now'
const OFF = 'Sophia’s answers are off for this project now'

/** Each reason's words (docs/plans/conversation-ask-reason.md, Luis 2026-11-08). */
const WORDS_OF: Readonly<Record<string, string>> = {
  // Passing: the runtime is away, or busy ending replies.
  runtime_unavailable: AWAY,
  cleanup_capacity: AWAY,
  // An owner's or the allowance's decision: «yet» would be false.
  replies_disabled: OFF,
  grant_disabled: OFF,
  grant_expired: OFF,
  calls_exhausted: OFF,
  // Not set up for this reader (0089's privacy answer), or the deployment's binding: today's words.
  replies_not_enabled: YET,
  context_assembler_unbound: YET,
}

describe('askUnansweredWords', () => {
  it('reads the function’s body between any dollar-quote tag, and refuses a definition it can’t read', () => {
    const body = "BEGIN RETURN 'calls_exhausted'; END"
    const head = 'CREATE OR REPLACE FUNCTION sophia.conversation_ask_capability(p uuid) RETURNS text AS '
    const grant = 'GRANT EXECUTE ON FUNCTION sophia.conversation_ask_capability(uuid) TO sophia_api;'
    assert.deepEqual(definedBodies([`${head}$$${body}$$;`, grant, `${head}$fn$${body}$fn$;`]), [body, body])
    assert.throws(() => definedBodies([`${head}'${body}';`]), /unread here/)
  })

  it('places every reason the database can give, and no other', () => {
    const reasons = askReasonsInDatabase()
    assert.ok(reasons.length >= 8, `read the reasons from the migration (${reasons.join(', ')})`)
    assert.deepEqual(reasons, Object.keys(WORDS_OF).toSorted())
  })

  for (const [reason, said] of Object.entries(WORDS_OF)) {
    it(`${reason}: «${said}»`, () => assert.equal(askUnansweredWords(reason), said))
  }

  it('no reason, or one not known, says today’s words', () => {
    assert.equal(askUnansweredWords(null), YET)
    assert.equal(askUnansweredWords('some_new_reason'), YET)
  })

  it('names no amount, cap, count or date', () => {
    for (const reason of [...Object.keys(WORDS_OF), null]) assert.doesNotMatch(askUnansweredWords(reason), /\d/)
  })
})

describe('firstWords', () => {
  it('keeps a short message whole and cuts a long one with an ellipsis', () => {
    assert.equal(firstWords('Did this one land?'), 'Did this one land?')
    assert.equal(firstWords('x'.repeat(60)).length, 48)
    assert.ok(firstWords('x'.repeat(60)).endsWith('…'))
  })
})

const pageOf = (ids: string[], before: string | null) => ({ messages: ids.map((id) => ({ id })), before })

describe('withMessage', () => {
  it('puts the accepted message at the end of the newest page, once', () => {
    const read = { pages: [pageOf(['c', 'd'], '2'), pageOf(['a', 'b'], null)], pageParams: [null, '2'] }
    const once = withMessage(read, { id: 'e' })
    assert.deepEqual(
      once?.pages.map((p) => p.messages.map((msg) => msg.id)),
      [
        ['c', 'd', 'e'],
        ['a', 'b'],
      ],
    )
    assert.equal(withMessage(once, { id: 'e' }), once)
  })

  it('leaves a conversation not read yet as it is', () => {
    assert.equal(withMessage(undefined, { id: 'e' }), undefined)
  })
})

/** A message as a run sees it. */
const said = (author: 'member' | 'sophia', actorId: string | null, at: string) => ({ author, actorId, at })

describe('continuesRun: a message that goes on from the one before it', () => {
  it('never runs through a withdrawn message: its byline names nobody, and the next one names its writer', () => {
    const gone = {
      ...said('member', 'luis', '2026-10-06T09:00:00.000Z'),
      withdrawn: { at: '2026-10-06T10:00:00.000Z' },
    }
    const next = said('member', 'luis', '2026-10-06T09:01:00.000Z')
    assert.equal(continuesRun(gone, next), false)
    assert.equal(continuesRun(next, { ...gone, at: '2026-10-06T09:02:00.000Z' }), false)
    assert.equal(continuesRun(said('member', 'luis', '2026-10-06T08:59:00.000Z'), next), true)
  })

  it('goes on: the same person within five minutes', () => {
    assert.equal(
      continuesRun(said('member', 'a', '2026-10-06T09:00:00Z'), said('member', 'a', '2026-10-06T09:04:59Z')),
      true,
    )
  })
  it('starts a run: five minutes or more, another person, or Sophia after a person', () => {
    assert.equal(
      continuesRun(said('member', 'a', '2026-10-06T09:00:00Z'), said('member', 'a', '2026-10-06T09:05:00Z')),
      false,
    )
    assert.equal(
      continuesRun(said('member', 'a', '2026-10-06T09:00:00Z'), said('member', 'b', '2026-10-06T09:01:00Z')),
      false,
    )
    assert.equal(
      continuesRun(said('member', null, '2026-10-06T09:00:00Z'), said('sophia', null, '2026-10-06T09:01:00Z')),
      false,
    )
  })
  it('goes on for Sophia after Sophia, and never from nothing', () => {
    assert.equal(
      continuesRun(said('sophia', null, '2026-10-06T09:00:00Z'), said('sophia', null, '2026-10-06T09:02:00Z')),
      true,
    )
    assert.equal(continuesRun(undefined, said('member', 'a', '2026-10-06T09:00:00Z')), false)
  })
  it('never joins two members known by no id: they may be two people', () => {
    assert.equal(
      continuesRun(said('member', null, '2026-10-06T09:00:00Z'), said('member', null, '2026-10-06T09:01:00Z')),
      false,
    )
  })
})

describe('initialOf: a face’s letter', () => {
  it('is the name’s first letter, upper case; «A member» without a name', () => {
    assert.equal(initialOf('lucía'), 'L')
    assert.equal(initialOf(' Ángel'), 'Á')
    assert.equal(initialOf(null), 'A')
    assert.equal(initialOf(''), 'A')
    assert.equal(initialOf('🙂 Ana'), '🙂')
  })
})

/** A message as the API serves it, by its order; Sophia's answers name the message that asked. */
const msg = (seq: number, over: Partial<ConversationMessage> = {}): ConversationMessage => ({
  id: `m${String(seq)}`,
  seq,
  author: 'member',
  actorId: ME,
  name: 'Me',
  text: `words ${String(seq)}`,
  at: '2026-10-06T09:00:00.000Z',
  withdrawn: null,
  ask: null,
  replyTo: null,
  ...over,
})
const answer = (seq: number, asked: number) =>
  msg(seq, {
    author: 'sophia',
    actorId: null,
    name: null,
    replyTo: { messageId: `m${String(asked)}`, replyId: `r${String(asked)}` },
  })
const ask = (state: ConversationReply['state']): ConversationReply => ({
  id: 'r',
  messageId: 'm',
  state,
  reason: null,
  answerId: null,
  askedAt: '2026-10-06T09:00:00.000Z',
  settledAt: null,
})
const shown = (read: ReturnType<typeof withWithdrawn>) =>
  read?.pages.flatMap((p) => p.messages.map((m) => `${m.id}:${m.text ?? (m.withdrawn ? 'withdrawn' : 'none')}`))

describe('withWithdrawn: what a withdrawal takes off the screen at once (PR #199 review)', () => {
  const gone = msg(3, { text: null, name: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } })

  it('withdraws the message, and Sophia’s answers that read it, before anything is read again', () => {
    const read = {
      pages: [
        { messages: [answer(4, 3), msg(5), answer(6, 5)], before: '3' },
        { messages: [msg(2), answer(2.5, 1), msg(3)], before: null },
      ],
      pageParams: [null, '3'],
    }
    assert.deepEqual(shown(withWithdrawn(read, gone)), [
      'm4:withdrawn',
      'm5:words 5',
      'm6:withdrawn',
      'm2:words 2',
      'm2.5:words 2.5',
      'm3:withdrawn',
    ])
  })

  it('withdraws an answer whose asking message isn’t read here when it came after the message', () => {
    const read = { pages: [{ messages: [answer(7, 6), answer(1.5, 1)], before: null }], pageParams: [null] }
    assert.deepEqual(shown(withWithdrawn(read, gone)), ['m7:withdrawn', 'm1.5:words 1.5'])
  })

  it('cancels a request still open from there, and leaves one asked before it', () => {
    const read = {
      pages: [{ messages: [msg(2, { ask: ask('pending') }), msg(4, { ask: ask('running') })], before: null }],
      pageParams: [null],
    }
    const after = withWithdrawn(read, gone)?.pages[0]?.messages
    assert.equal(after?.[0]?.ask?.state, 'pending')
    assert.equal(after?.[1]?.ask?.state, 'cancelled')
    assert.equal(after?.[1]?.ask?.reason, 'source_withdrawn')
  })

  it('leaves a request already ended uncertain where it ended, and still withdraws the answers that read the message', () => {
    const uncertain = { ...ask('outcome_unknown'), reason: 'runtime_failed', settledAt: '2026-10-06T09:59:00.000Z' }
    const read = { pages: [{ messages: [msg(4, { ask: uncertain }), answer(5, 3)], before: null }], pageParams: [null] }
    const after = withWithdrawn(read, gone)?.pages[0]?.messages
    assert.deepEqual(after?.[0]?.ask, uncertain)
    assert.deepEqual(shown(withWithdrawn(read, gone)), ['m4:words 4', 'm5:withdrawn'])
  })

  it('leaves a conversation not read yet as it is', () => {
    assert.equal(withWithdrawn(undefined, gone), undefined)
  })
})

describe('a confirmed message, as the API would say its row after it (r4237298623, r4237298622)', () => {
  const at = '2026-10-07T10:00:00.000Z'
  const later = '2026-10-07T10:05:00.000Z'
  const range = (state: 'current' | 'stale', newer: number, over: Partial<ProjectionCoverage> = {}) =>
    ({
      state,
      complete: true,
      fromSeq: 1,
      throughSeq: 2,
      newer,
      generatedAt: at,
      replyId: null,
      eligibilityRevision: 1,
      ledgerRevision: 1,
      ...over,
    }) as const
  const row = (over: Partial<ConversationSummary & Unnamed> = {}): ConversationSummary & Unnamed =>
    conversation({
      id: 'a',
      lastAt: at,
      messageSeq: 2,
      contributors: [{ actorId: 'lucia', name: 'Lucía' }],
      lastMessage: { author: 'member', actorId: 'lucia', name: 'Lucía', text: 'Two.', at, seq: 2 },
      ...over,
    })
  const mine = { author: 'member' as const, actorId: ME, name: 'You', text: 'Three.', at: later, seq: 3 }
  /** A row read at place 1. */
  const readAt1 = {
    messageSeq: 1,
    lastMessage: { author: 'member', actorId: 'lucia', name: 'Lucía', text: 'One.', at, seq: 1 },
  } as const

  it('your first message here: you are among those who wrote there, so «Mine» and the notice know it', () => {
    const [a] = withLastMessage([row()], 'a', mine)
    assert.deepEqual(
      a?.contributors.map((p) => p.actorId),
      ['lucia', ME],
    )
    assert.equal(a?.othersUnnamed, undefined)
    // Already among them: as they were.
    const [b] = withLastMessage([row({ contributors: [{ actorId: ME, name: 'You' }] })], 'a', mine)
    assert.deepEqual(
      b?.contributors.map((p) => p.actorId),
      [ME],
    )
  })

  it('a row naming as many as it may: you take the last place kept, and the rest are unnamed', () => {
    const full = Array.from({ length: NAMED_AT_MOST }, (_, i) => ({ actorId: `p${String(i)}`, name: `P${String(i)}` }))
    const [a] = withLastMessage([row({ contributors: full })], 'a', mine)
    assert.equal(a?.contributors.length, NAMED_AT_MOST)
    assert.equal(a?.contributors.at(-1)?.actorId, ME)
    assert.equal(a?.othersUnnamed, true)
  })

  it('a projection with a range is one message behind: current becomes stale, newer one more; none assessed stays so', () => {
    const [a] = withLastMessage(
      [row({ summaryCoverage: range('current', 0), questionsCoverage: range('stale', 1) })],
      'a',
      mine,
    )
    assert.equal(a?.summaryCoverage.state, 'stale')
    assert.equal(a?.summaryCoverage.newer, 1)
    assert.equal(a?.questionsCoverage.state, 'stale')
    assert.equal(a?.questionsCoverage.newer, 2)
    const [b] = withLastMessage([row()], 'a', mine)
    assert.equal(b?.summaryCoverage.state, 'not_assessed')
    assert.equal(b?.questionsCoverage.newer, 0)
  })

  it('a row the receipt may not take (read since): writers and projections as the list said them', () => {
    const since = row({ messageSeq: 3, summaryCoverage: range('current', 0) })
    assert.equal(withLastMessage([since], 'a', mine)[0], since)
  })

  it('places adjacent: nothing can lie between, so one more newer is a count, and said as one', () => {
    const [a] = withLastMessage([row({ summaryCoverage: range('current', 0) })], 'a', mine)
    assert.equal(words(a?.summaryCoverage), 'Covers messages 1–2; 1 newer since.')
  })

  it('a gap in the places (r4237385090): how many are newer isn’t known here, and no count is said', () => {
    // Codex's: read at place 1, both projections through it; another wrote place 2 (eligible, or withdrawn since: the
    // same row either way); yours is place 3, then 4.
    const through1 = { fromSeq: 1, throughSeq: 1 }
    const read = row({
      ...readAt1,
      summaryCoverage: range('current', 0, through1),
      questionsCoverage: range('current', 0, { ...through1, complete: false }),
    })
    const [a] = withLastMessage([read], 'a', mine)
    const uncounted = [
      'Covers messages 1–1; newer messages since.',
      'Covers messages 1–1, the newest then; newer messages since.',
    ]
    const bothSay = (c: (ConversationSummary & Unnamed) | undefined) => [
      words(c?.summaryCoverage),
      words(c?.questionsCoverage),
    ]
    assert.equal(a?.summaryCoverage.state, 'stale')
    assert.equal(a?.questionsCoverage.state, 'stale')
    assert.deepEqual(bothSay(a), uncounted)
    // An adjacent receipt after it restores no count; the same receipt again, or an older one, leaves it as it is.
    const [b] = withLastMessage(a ? [a] : [], 'a', { ...mine, seq: 4 })
    assert.deepEqual(bothSay(b), uncounted)
    for (const again of [4, 3, 2]) {
      const [c] = withLastMessage(b ? [b] : [], 'a', { ...mine, seq: again })
      assert.equal(c, b)
    }
    // None assessed stays so.
    assert.equal(withLastMessage([row(readAt1)], 'a', mine)[0]?.summaryCoverage.state, 'not_assessed')
  })

  it('uncounted, then a withdrawal its range reached: back to not assessed, uncounted no longer', () => {
    const read = row({ ...readAt1, summaryCoverage: range('current', 0, { throughSeq: 1 }) })
    const [a] = withLastMessage([read], 'a', mine)
    const list = { conversations: a ? [a] : [] } as unknown as Parameters<typeof listWithdrawn>[0]
    const gone = listWithdrawn(list, 'a', remainsOf({ writer: ME, sophiaStays: false, seq: 1 }))?.conversations[0]
    assert.deepEqual(gone?.summaryCoverage, notAssessed)
    assert.equal(words(gone?.summaryCoverage), null)
  })

  it('no places to tell (an API from before them): no count either', () => {
    const unplaced = conversation({
      id: 'a',
      lastAt: at,
      summaryCoverage: range('current', 0),
      lastMessage: { author: 'member', actorId: 'lucia', name: 'Lucía', text: 'Two.', at },
    })
    const [a] = withLastMessage([unplaced], 'a', {
      author: 'member',
      actorId: ME,
      name: 'You',
      text: 'Three.',
      at: later,
    })
    assert.equal(words(a?.summaryCoverage), 'Covers messages 1–2; newer messages since.')
  })

  it('a writer already there (r4237385093): their name as the receipt says it now, in the same place', () => {
    const before = [
      { actorId: 'lucia', name: 'Lucía' },
      { actorId: ME, name: 'Synthetic Former Name' },
      { actorId: 'tomas', name: 'Tomás' },
    ]
    const other = conversation({ id: 'b', contributors: [{ actorId: ME, name: 'Synthetic Former Name' }] })
    const renamed = { ...mine, name: 'Synthetic Current Name' }
    const [a, b] = withLastMessage([row({ contributors: before }), other], 'a', renamed)
    assert.deepEqual(a?.contributors, [
      { actorId: 'lucia', name: 'Lucía' },
      { actorId: ME, name: 'Synthetic Current Name' },
      { actorId: 'tomas', name: 'Tomás' },
    ])
    assert.equal(a?.lastMessage?.name, 'Synthetic Current Name')
    // Another conversation's row, as it was.
    assert.equal(b, other)
    // Matched by who they are, never by a name: another writer named as the receipt's once was keeps that name.
    const [c] = withLastMessage(
      [row({ contributors: [{ actorId: 'lucia', name: 'Synthetic Former Name' }] })],
      'a',
      renamed,
    )
    assert.deepEqual(namesOf(c?.contributors), [
      { actorId: 'lucia', name: 'Synthetic Former Name' },
      { actorId: ME, name: 'Synthetic Current Name' },
    ])
  })

  it('a writer already there whose receipt carries no name: «A member», as the API names them, never the former name', () => {
    const before = [
      { actorId: 'lucia', name: 'Lucía' },
      { actorId: ME, name: 'Synthetic Former Name' },
    ]
    const [a] = withLastMessage([row({ contributors: before })], 'a', { ...mine, name: null })
    assert.deepEqual(a?.contributors, [
      { actorId: 'lucia', name: 'Lucía' },
      { actorId: ME, name: 'A member' },
    ])
    assert.equal(a?.lastMessage?.name, null)
    // A writer new here, the same.
    const [b] = withLastMessage([row()], 'a', { ...mine, name: null })
    assert.deepEqual(namesOf(b?.contributors)?.at(-1), { actorId: ME, name: 'A member' })
  })

  it('renamed in a row naming as many as it may: the same place, the same count, the rest still unnamed', () => {
    const full = Array.from({ length: NAMED_AT_MOST }, (_, i) =>
      i === 57 ? { actorId: ME, name: 'Synthetic Former Name' } : { actorId: `p${String(i)}`, name: `P${String(i)}` },
    )
    const [a] = withLastMessage([row({ contributors: full, othersUnnamed: true })], 'a', {
      ...mine,
      name: 'Synthetic Current Name',
    })
    assert.equal(a?.contributors.length, NAMED_AT_MOST)
    assert.deepEqual(a?.contributors[57], { actorId: ME, name: 'Synthetic Current Name' })
    assert.deepEqual(
      a?.contributors.filter((_, i) => i !== 57),
      full.filter((_, i) => i !== 57),
    )
    assert.equal(a?.othersUnnamed, true)
  })

  it('an older receipt the row may not take: the name the row has, as it was', () => {
    const since = row({ messageSeq: 3, contributors: [{ actorId: ME, name: 'Synthetic Current Name' }] })
    const older = { ...mine, seq: 2, name: 'Synthetic Former Name' }
    assert.equal(withLastMessage([since], 'a', older)[0], since)
  })
})

describe('a withdrawal leaves no question projection standing (PR #199 r4237222580)', () => {
  const at = '2026-10-07T10:00:00.000Z'
  const assessed = {
    state: 'current',
    complete: true,
    fromSeq: 1,
    throughSeq: 2,
    newer: 0,
    generatedAt: at,
    replyId: null,
    eligibilityRevision: 1,
    ledgerRevision: 1,
  } as const
  const asked = () =>
    conversation({
      id: 'a',
      lastAt: at,
      contributors: [{ actorId: ME, name: 'You' }],
      openQuestions: 2,
      questionsCoverage: assessed,
      lastMessage: { author: 'member', actorId: ME, name: 'You', text: 'Seq 2.', at, seq: 2 },
    })
  const remains = remainsOf({ writer: ME, writerStays: true, writerName: 'You', sophiaStays: false, seq: 2 })

  it('withdrawn here: its questions are not assessed any more, and none is counted open', () => {
    const list = { conversations: [asked()] } as unknown as Parameters<typeof listWithdrawn>[0]
    const a = listWithdrawn(list, 'a', remains)?.conversations[0]
    assert.equal(a?.openQuestions, 0)
    assert.equal(a?.questionsCoverage.state, 'not_assessed')
  })

  it('withdrawn elsewhere, the list read not knowing it: the same', () => {
    const thread = page([
      message('m1', { seq: 1, at, actorId: ME, author: 'member', text: 'Seq 1.' }),
      message('m2', { seq: 2, at, actorId: ME, author: 'member', text: null, withdrawn: { at } }),
    ])
    const [a] = rowsKnown([asked()], heldForA(thread), () => true)
    assert.equal(a?.openQuestions, 0)
    assert.equal(a?.questionsCoverage.state, 'not_assessed')
  })
})

describe('listWithdrawn: the list says nothing the withdrawal took (PR #199 review)', () => {
  const last = { author: 'member' as const, actorId: ME, name: 'Me', text: 'words 3', at: '2026-10-06T09:00:00.000Z' }
  const people = [
    { actorId: ME, name: 'Me' },
    { actorId: 'lucia', name: 'Lucía' },
  ]
  const listOf = (over: Partial<ConversationSummary> = {}) => ({
    projectId: 'p',
    conversations: [
      conversation({ lastMessage: last, summary: 'Said: words 3', contributors: people, sophia: true, ...over }),
      conversation({ id: 'c2', lastMessage: last, contributors: people }),
    ],
    more: false,
    policy: null,
    capability: { state: 'enabled' as const, write: true, moderate: false, ask: 'available' as const, askReason: null },
  })
  const nothingElse = remainsOf({})

  it('drops that conversation’s last message and summary, and leaves the others', () => {
    const list = listOf()
    const after = listWithdrawn(list, 'c1', nothingElse)
    assert.equal(after?.conversations[0]?.lastMessage, null)
    assert.equal(after?.conversations[0]?.summary, null)
    assert.equal(after?.conversations[0]?.summaryCoverage.state, 'not_assessed')
    assert.deepEqual(after?.conversations[1], list.conversations[1])
  })

  it('drops its writer among those who wrote there, unless words of theirs are still read there', () => {
    const gone = listWithdrawn(listOf(), 'c1', remainsOf({ writer: ME }))
    assert.deepEqual(
      gone?.conversations[0]?.contributors.map((p) => p.actorId),
      ['lucia'],
    )
    const stays = listWithdrawn(listOf(), 'c1', remainsOf({ writer: ME, writerStays: true, writerName: 'Me' }))
    assert.equal(stays?.conversations[0]?.contributors.length, 2)
  })

  it('a list that named as many as A33 lets it still says there are others once a named writer is taken out', () => {
    // 201 wrote there; the list names 200, you among them. Your only message withdrawn, the reads after it failing:
    const named = Array.from({ length: 199 }, (_, i) => ({ actorId: `w${String(i)}`, name: `W${String(i)}` }))
    const capped = listOf({ contributors: [...named, { actorId: ME, name: 'Me' }] })
    const after = listWithdrawn(capped, 'c1', remainsOf({ writer: ME }))
    const row = after?.conversations[0]
    assert.equal(row?.contributors.length, 199)
    assert.ok(row)
    assert.match(contributorsLine(row, ME), /W198 and others/)
    // Taken out again, it still says so; a list that never reached the cap stays exact.
    const again = listWithdrawn(after, 'c1', remainsOf({ writer: 'w0' }))?.conversations[0]
    assert.ok(again)
    assert.match(contributorsLine(again, ME), /and others/)
    const small = listWithdrawn(listOf(), 'c1', remainsOf({ writer: ME }))?.conversations[0]
    assert.ok(small)
    assert.doesNotMatch(contributorsLine(small, ME), /others/)
  })

  it('keeps Sophia only where an answer of hers is still to be seen', () => {
    assert.equal(listWithdrawn(listOf(), 'c1', { ...nothingElse, sophiaStays: false })?.conversations[0]?.sophia, false)
    assert.equal(listWithdrawn(listOf(), 'c1', nothingElse)?.conversations[0]?.sophia, true)
  })
})

/** One page of messages, as read. */
const page = (messages: ConversationMessage[]) => ({ pages: [{ messages, before: null }], pageParams: [null] })

describe('remainsAfter: who still has words there, as read (PR #199 review)', () => {
  const gone = msg(3, { text: null, name: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } })
  const after = (read: ReadPages<ConversationMessage>) => remainsAfter(withWithdrawn(read, gone), gone)

  it('says the writer is gone when no other words of theirs are read, and stays when some are', () => {
    assert.deepEqual(after(page([msg(2, { actorId: 'lucia', name: 'Lucía' }), msg(3)])), {
      writer: ME,
      writerStays: false,
      writerName: null,
      writerIsReader: false,
      writerPlaces: [],
      firsts: new Map<string, number>(),
      sophiaStays: false,
      seq: 3,
      newestShown: 2,
    })
    assert.equal(after(page([msg(1), msg(3)])).writerStays, true)
  })

  it('keeps Sophia only where an answer of hers that did not read it is still to be seen', () => {
    assert.equal(after(page([msg(3), answer(4, 3)])).sophiaStays, false)
    assert.equal(after(page([msg(1), answer(2, 1), msg(3), answer(4, 3)])).sophiaStays, true)
  })

  it('never keeps Sophia on what isn’t read: an answer that read it may lie outside the pages (read again, a gap)', () => {
    // The newest page read again, the older one with the message kept from before: what came between is not read.
    const gap = {
      pages: [
        { messages: [msg(9), msg(10)], before: '9' },
        { messages: [msg(2), msg(3)], before: null },
      ],
      pageParams: [null, '4'],
    }
    assert.equal(after(gap).sophiaStays, false)
    assert.equal(remainsAfter(undefined, gone).sophiaStays, false)
  })
})

/** Who a row names, by who and by name only (a writer added here also carries where they first wrote). */
const namesOf = (all: readonly { actorId: string; name: string }[] | undefined) =>
  all?.map(({ actorId, name }) => ({ actorId, name }))

/** CX-0043's conversation of 105 places: C everywhere but A's 2 and 54 and B's 3 and 105; 54 and 105 withdrawn. */
const writerAt105 = (seq: number) => (seq === 2 || seq === 54 ? 'ana' : seq === 3 || seq === 105 ? 'bea' : 'carla')
const withdrawnAt105 = (seq: number) => seq === 54 || seq === 105
const at105 = (seq: number) =>
  msg(seq, {
    actorId: writerAt105(seq),
    name: withdrawnAt105(seq) ? null : writerAt105(seq),
    text: withdrawnAt105(seq) ? null : `words ${String(seq)}`,
    withdrawn: withdrawnAt105(seq) ? { at: '2026-10-06T10:00:00.000Z' } : null,
  })
const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at105(from + i))

/** A list holding only that row. */
const oneRow = (row: ConversationSummary) =>
  ({ conversations: [row] }) as unknown as Parameters<typeof listWithdrawn>[0]

describe('a withdrawal, a row’s projections and its writer’s name (PR #199 r4237439149, r4237439145)', () => {
  const at = '2026-10-06T09:00:00.000Z'
  const gone = msg(6, { text: null, name: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } })
  const through = (last: number, state: 'current' | 'stale', newer: number) =>
    ({
      state,
      complete: true,
      fromSeq: 1,
      throughSeq: last,
      newer,
      generatedAt: at,
      replyId: null,
      eligibilityRevision: 1,
      ledgerRevision: 1,
    }) as const
  const assessed = (over: Partial<ConversationSummary> = {}): ConversationSummary & Unnamed =>
    conversation({
      id: 'a',
      messageSeq: 6,
      summary: 'Said so far.',
      summaryCoverage: through(5, 'current', 0),
      openQuestions: 2,
      questionsCoverage: through(5, 'current', 0),
      contributors: [{ actorId: ME, name: 'Me' }],
      ...over,
    })
  const withdrawnIn = (row: ConversationSummary, messages: ConversationMessage[]) =>
    listWithdrawn(oneRow(row), 'a', remainsAfter(page([...messages, gone]), gone))?.conversations[0]
  const before = [msg(1), msg(2), msg(3), msg(4), msg(5)]

  it('projections whose range ends before the message never read it: they stay, words and all', () => {
    const row = assessed()
    const a = withdrawnIn(row, before)
    assert.equal(a?.summary, 'Said so far.')
    assert.deepEqual(a?.summaryCoverage, row.summaryCoverage)
    assert.equal(a?.openQuestions, 2)
    assert.deepEqual(a?.questionsCoverage, row.questionsCoverage)
    // The same for a withdrawal the list read may not have known (rowsKnown), its thread held here.
    const [b] = rowsKnown([row], heldForA(page([...before, gone])), () => true)
    assert.equal(b?.summary, 'Said so far.')
    assert.equal(b?.openQuestions, 2)
  })

  it('each projection by its own range: one that reached the message goes, the other stays', () => {
    const a = withdrawnIn(assessed({ questionsCoverage: through(6, 'current', 0) }), before)
    assert.equal(a?.summary, 'Said so far.')
    assert.equal(a?.questionsCoverage.state, 'not_assessed')
    assert.equal(a?.openQuestions, 0)
  })

  it('a count that may have held the message isn’t a count any more: newer still shown, said uncounted', () => {
    const counted = assessed({ messageSeq: 7, summaryCoverage: through(5, 'stale', 2) })
    const a = withdrawnIn(counted, [...before, msg(7)])
    assert.equal(a?.summary, 'Said so far.')
    assert.equal(words(a?.summaryCoverage), 'Covers messages 1–5; newer messages since.')
  })

  it('and with nothing newer still shown: kept, words and questions, said only that it may be out of date (CX-0036)', () => {
    // Codex's common case: through 5, one newer counted, only 6 withdrawn; whether the decisions moved isn't known here.
    const row = assessed({ summaryCoverage: through(5, 'stale', 1), questionsCoverage: through(5, 'stale', 1) })
    for (const shownBefore of [before, [msg(1)]]) {
      const a = withdrawnIn(row, shownBefore)
      assert.equal(a?.summary, 'Said so far.')
      assert.equal(a?.openQuestions, 2)
      assert.equal(a?.summaryCoverage.state, 'stale')
      assert.equal(words(a?.summaryCoverage), 'Covers messages 1–5; it may be out of date.')
      assert.equal(words(a?.questionsCoverage), 'Covers messages 1–5; it may be out of date.')
    }
    // A partial one keeps its label.
    const partial = assessed({ summaryCoverage: { ...through(5, 'stale', 1), complete: false } })
    assert.equal(
      words(withdrawnIn(partial, before)?.summaryCoverage),
      'Covers messages 1–5, the newest then; it may be out of date.',
    )
  })

  it('out of date, then a newer message confirmed: newer messages, never a count; withdrawn again with none: out of date', () => {
    const row = assessed({ messageSeq: 6, summaryCoverage: through(5, 'stale', 1) })
    const a = withdrawnIn(row, before)
    const mineAt7 = { author: 'member' as const, actorId: ME, name: 'Me', text: 'Seven.', at, seq: 7 }
    const [b] = withLastMessage(a ? [a] : [], 'a', mineAt7)
    assert.equal(words(b?.summaryCoverage), 'Covers messages 1–5; newer messages since.')
    // That one withdrawn too, nothing newer shown: back to out of date, the words still kept.
    const seven = msg(7, { text: null, name: null, withdrawn: { at: '2026-10-06T10:05:00.000Z' } })
    const list = oneRow(b ?? row)
    const c = listWithdrawn(list, 'a', remainsAfter(page([...before, gone, seven]), seven))?.conversations[0]
    assert.equal(c?.summary, 'Said so far.')
    assert.equal(words(c?.summaryCoverage), 'Covers messages 1–5; it may be out of date.')
  })

  it('stale for the project’s decisions only (none newer counted): as it was', () => {
    const row = assessed({ summaryCoverage: through(5, 'stale', 0) })
    assert.deepEqual(withdrawnIn(row, before)?.summaryCoverage, row.summaryCoverage)
  })

  it('a writer who stays but the row, read before they first wrote, doesn’t name: named now, and in «Mine» (r4237494296)', () => {
    // The list read set out before lucía's first message and answered after her later one was withdrawn.
    const stale = assessed({ contributors: [{ actorId: ME, name: 'Me' }] })
    const theirs = [msg(1), msg(2, { actorId: 'lucia', name: 'Lucía' })]
    const gone6 = { ...gone, actorId: 'lucia' }
    const thread = page([...theirs, gone6])
    const [a] = rowsKnown([stale], heldForA(thread), () => true)
    assert.deepEqual(namesOf(a?.contributors), [
      { actorId: ME, name: 'Me' },
      { actorId: 'lucia', name: 'Lucía' },
    ])
    assert.equal(narrowed(a ? [a] : [], { typed: '', open: false, mine: true }, 'lucia').length, 1)
    // The same where the withdrawal is made here.
    const b = listWithdrawn(oneRow(stale), 'a', remainsAfter(thread, gone6))?.conversations[0]
    assert.deepEqual(namesOf(b?.contributors)?.at(-1), { actorId: 'lucia', name: 'Lucía' })
    // A row that leaves others unnamed takes them too, and still says so.
    const [c] = rowsKnown([{ ...stale, othersUnnamed: true as const }], heldForA(thread), () => true)
    assert.equal(c?.contributors.length, 2)
    assert.equal(c?.othersUnnamed, true)
  })

  it('writers named since the list read, in the order of their first message still shown, as the API orders them (r4237533992)', () => {
    // The row predates lucía's and tomás's first messages (2 and 3); tomás's later 5 is withdrawn before lucía's later 6.
    const stale = assessed({ messageSeq: 1, contributors: [{ actorId: ME, name: 'Me' }] })
    const written = [msg(1), msg(2, { actorId: 'lucia', name: 'Lucía' }), msg(3, { actorId: 'tomas', name: 'Tomás' })]
    const five = msg(5, { actorId: 'tomas', name: null, text: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } })
    const six = msg(6, { actorId: 'lucia', name: null, text: null, withdrawn: { at: '2026-10-06T10:01:00.000Z' } })
    const order = [ME, 'lucia', 'tomas']
    const [a] = rowsKnown([stale], heldForA(page([...written, five, six])), () => true)
    assert.deepEqual(
      a?.contributors.map((p) => p.actorId),
      order,
    )
    // The tombstones held in the other order (Codex's reproducer): the same.
    const [reversed] = rowsKnown([stale], heldForA(page([six, five, ...written])), () => true)
    assert.deepEqual(
      reversed?.contributors.map((p) => p.actorId),
      order,
    )
    // Withdrawn here, one after the other, in that order: the same.
    const afterFive = listWithdrawn(oneRow(stale), 'a', remainsAfter(page([...written, five]), five))
    const afterSix = listWithdrawn(afterFive, 'a', remainsAfter(page([...written, five, six]), six))
    assert.deepEqual(
      afterSix?.conversations[0]?.contributors.map((p) => p.actorId),
      order,
    )
    // A message confirmed here after them: last, as a receipt always goes (its sender's first place isn't read here).
    const late = { author: 'member' as const, actorId: 'ana', name: 'Ana', text: 'Late.', at, seq: 7 }
    const [b] = withLastMessage(a ? [a] : [], 'a', late)
    assert.deepEqual(
      b?.contributors.map((p) => p.actorId),
      [ME, 'lucia', 'tomas', 'ana'],
    )
  })

  it('a writer added here whose first message is withdrawn later goes where their first still shown now is (CX-0040)', () => {
    // C1 (me), A2 lucía, B3 tomás; B4 and A5 withdrawn: the row says C, A, B. Then A2 withdrawn too, A6 still shown:
    // lucía's first is 6 now, after tomás's 3, so C, B, A, as the API orders them.
    const stale = assessed({ messageSeq: 1, contributors: [{ actorId: ME, name: 'Me' }] })
    const two = msg(2, { actorId: 'lucia', name: 'Lucía' })
    const four = msg(4, { actorId: 'tomas', name: null, text: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } })
    const five = msg(5, { actorId: 'lucia', name: null, text: null, withdrawn: { at: '2026-10-06T10:01:00.000Z' } })
    const six = msg(6, { actorId: 'lucia', name: 'Lucía' })
    const twoGone = { ...two, name: null, text: null, withdrawn: { at: '2026-10-06T10:02:00.000Z' } }
    const earlier = [msg(1), two, msg(3, { actorId: 'tomas', name: 'Tomás' }), four, five, six]
    const afterTwo = [msg(1), twoGone, msg(3, { actorId: 'tomas', name: 'Tomás' }), four, five, six]
    const [first] = rowsKnown([stale], heldForA(page(earlier)), () => true)
    assert.deepEqual(
      first?.contributors.map((p) => p.actorId),
      [ME, 'lucia', 'tomas'],
    )
    const [then] = rowsKnown(first ? [first] : [], heldForA(page(afterTwo)), () => true)
    assert.deepEqual(
      then?.contributors.map((p) => p.actorId),
      [ME, 'tomas', 'lucia'],
    )
    // Withdrawn here, one at a time: the same.
    const four1 = listWithdrawn(oneRow(stale), 'a', remainsAfter(page(earlier.slice(0, 4)), four))
    const five1 = listWithdrawn(four1, 'a', remainsAfter(page(earlier), five))
    const two1 = listWithdrawn(five1, 'a', remainsAfter(page(afterTwo), twoGone))
    assert.deepEqual(
      five1?.conversations[0]?.contributors.map((p) => p.actorId),
      [ME, 'lucia', 'tomas'],
    )
    assert.deepEqual(
      two1?.conversations[0]?.contributors.map((p) => p.actorId),
      [ME, 'tomas', 'lucia'],
    )
  })

  it('a receipt’s sender and a writer restored later go in the order of their first messages (r4237576952)', () => {
    // A row read at C1. A (lucía) writes 2 elsewhere; B (me) is confirmed at 3; A's 4 is withdrawn, her 2 still shown.
    const stale = assessed({
      messageSeq: 1,
      contributors: [{ actorId: 'carla', name: 'Carla' }],
      lastMessage: { author: 'member', actorId: 'carla', name: 'Carla', text: 'One.', at, seq: 1 },
    })
    const one = msg(1, { actorId: 'carla', name: 'Carla' })
    const two = msg(2, { actorId: 'lucia', name: 'Lucía' })
    const three = msg(3, { name: 'Me', text: 'Three.' })
    const four = msg(4, { actorId: 'lucia', name: null, text: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } })
    const mine = { author: 'member' as const, actorId: ME, name: 'Me', text: 'Three.', at, seq: 3 }
    const [sent] = withLastMessage([stale], 'a', mine, page([one, two, three]))
    assert.deepEqual(
      sent?.contributors.map((p) => p.actorId),
      ['carla', ME],
    )
    const [a] = rowsKnown(sent ? [sent] : [], heldForA(page([one, two, three, four])), () => true)
    assert.deepEqual(
      a?.contributors.map((p) => p.actorId),
      ['carla', 'lucia', ME],
    )
    // The same receipt with no pages to read: then by the withdrawal's pages.
    const [bare] = withLastMessage([stale], 'a', mine)
    const b = listWithdrawn(oneRow(bare ?? stale), 'a', remainsAfter(page([one, two, three, four]), four))
    assert.deepEqual(
      b?.conversations[0]?.contributors.map((p) => p.actorId),
      ['carla', 'lucia', ME],
    )
  })

  it('a receipt’s place is never taken for its sender’s first: with place 1 not read, no order is invented', () => {
    // As above, but the pages read start at 2: earlier messages of the sender's may lie before them.
    const stale = assessed({ messageSeq: 1, contributors: [{ actorId: 'carla', name: 'Carla' }] })
    const two = msg(2, { actorId: 'lucia', name: 'Lucía' })
    const three = msg(3, { name: 'Me', text: 'Three.' })
    const four = msg(4, { actorId: 'lucia', name: null, text: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } })
    const mine = { author: 'member' as const, actorId: ME, name: 'Me', text: 'Three.', at, seq: 3 }
    const [sent] = withLastMessage([stale], 'a', mine, page([two, three]))
    const [a] = rowsKnown(sent ? [sent] : [], heldForA(page([two, three, four])), () => true)
    // Neither first is proven: they stay as they came, each once.
    assert.deepEqual(
      a?.contributors.map((p) => p.actorId),
      ['carla', ME, 'lucia'],
    )
  })

  it('a writer from the list read whose first is withdrawn goes after one whose first now comes earlier (r4237627174)', () => {
    // The list read names lucía (1). I am confirmed at 2. Lucía writes 3, then withdraws 1: my 2 now comes first.
    const stale = assessed({
      messageSeq: 1,
      contributors: [{ actorId: 'lucia', name: 'Lucía' }],
      lastMessage: { author: 'member', actorId: 'lucia', name: 'Lucía', text: 'One.', at, seq: 1 },
    })
    const one = msg(1, { actorId: 'lucia', name: 'Lucía' })
    const two = msg(2, { name: 'Me', text: 'Two.' })
    const three = msg(3, { actorId: 'lucia', name: 'Lucía' })
    const oneGone = { ...one, name: null, text: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } }
    const mine = { author: 'member' as const, actorId: ME, name: 'Me', text: 'Two.', at, seq: 2 }
    const [sent] = withLastMessage([stale], 'a', mine, page([one, two]))
    assert.deepEqual(
      sent?.contributors.map((p) => p.actorId),
      ['lucia', ME],
    )
    const [a] = rowsKnown(sent ? [sent] : [], heldForA(page([oneGone, two, three])), () => true)
    assert.deepEqual(
      a?.contributors.map((p) => p.actorId),
      [ME, 'lucia'],
    )
    const b = listWithdrawn(oneRow(sent ?? stale), 'a', remainsAfter(page([oneGone, two, three]), oneGone))
    assert.deepEqual(
      b?.conversations[0]?.contributors.map((p) => p.actorId),
      [ME, 'lucia'],
    )
    // Pages that don't run from 1 prove nothing: the list read's order stays.
    const [c] = rowsKnown(sent ? [sent] : [], heldForA(page([two, three])), () => true)
    assert.equal(c, sent)
  })

  it('pages older than the list read never reorder its writers: an event moves only the writer it is about (r4237660062)', () => {
    // The list read, after A's 1 was withdrawn, orders B, A. The thread held here is older: A1, B2, A3, all still shown.
    const current = assessed({
      messageSeq: 3,
      contributors: [
        { actorId: 'bea', name: 'Bea' },
        { actorId: 'ana', name: 'Ana' },
      ],
    })
    const a1 = msg(1, { actorId: 'ana', name: 'Ana' })
    const b2 = msg(2, { actorId: 'bea', name: 'Bea' })
    const older = [a1, b2, msg(3, { actorId: 'ana', name: 'Ana' })]
    // C (me) is confirmed at 4: placed by my own first, the list read's order kept.
    const mine = { author: 'member' as const, actorId: ME, name: 'Me', text: 'Four.', at, seq: 4 }
    const [sent] = withLastMessage([current], 'a', mine, page([...older, msg(4, { name: 'Me', text: 'Four.' })]))
    assert.deepEqual(
      sent?.contributors.map((p) => p.actorId),
      ['bea', 'ana', ME],
    )
    // Fresh pages (A1's tombstone held) and pages that don't run from 1: the same, B, A, then me.
    const a1Gone = { ...a1, name: null, text: null, withdrawn: { at: '2026-10-06T09:59:00.000Z' } }
    const four = msg(4, { name: 'Me', text: 'Four.' })
    for (const pages of [
      [a1Gone, b2, older[2] ?? a1, four],
      [b2, older[2] ?? a1, four],
    ]) {
      const [c] = withLastMessage([current], 'a', mine, page(pages))
      assert.deepEqual(
        c?.contributors.map((p) => p.actorId),
        ['bea', 'ana', ME],
      )
    }
    // An old receipt (B2) can't change the newer row at all.
    const b2Receipt = { author: 'member' as const, actorId: 'bea', name: 'Bea', text: 'Two.', at, seq: 2 }
    assert.equal(withLastMessage([current], 'a', b2Receipt, page(older))[0], current)
    // A withdraws 3 (not her first, as these pages say): she keeps her place.
    const threeGone = msg(3, { actorId: 'ana', name: null, text: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } })
    const [kept] = rowsKnown([current], heldForA(page([a1, b2, threeGone])), () => true)
    assert.deepEqual(
      kept?.contributors.map((p) => p.actorId),
      ['bea', 'ana'],
    )
  })

  it('a sender the newer row leaves out isn’t placed by a former message of theirs the pages still show (r4237660062)', () => {
    // The list read, after C's 2 was withdrawn, says B, A (messageSeq 3). The pages held are older: B1, C2, A3 shown.
    const current = assessed({
      messageSeq: 3,
      contributors: [
        { actorId: 'bea', name: 'Bea' },
        { actorId: 'ana', name: 'Ana' },
      ],
    })
    const b1 = msg(1, { actorId: 'bea', name: 'Bea' })
    const c2 = msg(2, { name: 'Me', text: 'Two.' })
    const a3 = msg(3, { actorId: 'ana', name: 'Ana' })
    const c4 = msg(4, { name: 'Me', text: 'Four.' })
    const mine = { author: 'member' as const, actorId: ME, name: 'Me', text: 'Four.', at, seq: 4 }
    const order = ['bea', 'ana', ME]
    // My first the row can still hold is past its place: 4, after B and A.
    for (const pages of [
      [b1, c2, a3, c4],
      [b1, { ...c2, name: null, text: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } }, a3, c4],
      [c2, a3, c4],
    ]) {
      const [sent] = withLastMessage([current], 'a', mine, page(pages))
      assert.deepEqual(
        sent?.contributors.map((p) => p.actorId),
        order,
      )
    }
    // A writer restored by a withdrawal, the same: lucía's 2 the row left out, her 6 still shown, her 7 withdrawn.
    const lucia2 = msg(2, { actorId: 'lucia', name: 'Lucía' })
    const lucia6 = msg(6, { actorId: 'lucia', name: 'Lucía' })
    const lucia7 = msg(7, { actorId: 'lucia', name: null, text: null, withdrawn: { at: '2026-10-06T10:01:00.000Z' } })
    const held = [
      b1,
      lucia2,
      a3,
      msg(4, { actorId: 'ana', name: 'Ana' }),
      msg(5, { actorId: 'bea', name: 'Bea' }),
      lucia6,
      lucia7,
    ]
    const [restored] = rowsKnown([current], heldForA(page(held)), () => true)
    assert.deepEqual(
      restored?.contributors.map((p) => p.actorId),
      ['bea', 'ana', 'lucia'],
    )
    // A row read before: its place is the list read's, not a receipt's (the receipt order of r4237576952 holds).
    const stale = assessed({ messageSeq: 1, contributors: [{ actorId: 'carla', name: 'Carla' }] })
    const carla1 = msg(1, { actorId: 'carla', name: 'Carla' })
    const three = { author: 'member' as const, actorId: ME, name: 'Me', text: 'Three.', at, seq: 3 }
    const [sent3] = withLastMessage([stale], 'a', three, page([carla1, lucia2, msg(3, { name: 'Me', text: 'Three.' })]))
    const four = msg(4, { actorId: 'lucia', name: null, text: null, withdrawn: { at: '2026-10-06T10:02:00.000Z' } })
    const [a] = rowsKnown(
      sent3 ? [sent3] : [],
      heldForA(page([carla1, lucia2, msg(3, { name: 'Me' }), four])),
      () => true,
    )
    assert.deepEqual(
      a?.contributors.map((p) => p.actorId),
      ['carla', 'lucia', ME],
    )
  })

  it('a writer this view took out on a withdrawal, read back from older pages, keeps the place the list read gave them (CX-0043)', () => {
    // The list read (messageSeq 105) names C, A, B: C1, A2, B3 still shown; A's 54 and B's 105 are withdrawn later.
    const row = assessed({
      messageSeq: 105,
      contributors: [
        { actorId: 'carla', name: 'carla' },
        { actorId: 'ana', name: 'ana' },
        { actorId: 'bea', name: 'bea' },
      ],
    })
    const newest = { messages: span(56, 105), before: '56' }
    const next = { messages: span(6, 55), before: '6' }
    const oldest = { messages: span(1, 5), before: null }
    const partial = { pages: [newest, next], pageParams: [null, '56'] }
    const whole = { pages: [newest, next, oldest], pageParams: [null, '56', '6'] }
    // Their words not in the pages read: taken out, failing closed.
    const [closed] = rowsKnown(
      [row],
      (id) => (id === 'a' ? partial : undefined),
      () => true,
    )
    assert.deepEqual(
      closed?.contributors.map((p) => p.actorId),
      ['carla'],
    )
    // The oldest page read too: back, in the list read's order, by their first places 2 and 3.
    const [back] = rowsKnown(
      closed ? [closed] : [],
      (id) => (id === 'a' ? whole : undefined),
      () => true,
    )
    assert.deepEqual(
      back?.contributors.map((p) => p.actorId),
      ['carla', 'ana', 'bea'],
    )
    // The fresh list read itself, with every page: as it was.
    assert.deepEqual(
      rowsKnown(
        [row],
        (id) => (id === 'a' ? whole : undefined),
        () => true,
      )[0]?.contributors.map((p) => p.actorId),
      ['carla', 'ana', 'bea'],
    )
  })

  it('firsts: proven by the places held from 1 without a gap, at any size, with nothing built per place (r4237627178)', () => {
    assert.deepEqual(
      [...firstsIn(page([msg(1), msg(2, { actorId: 'lucia' }), msg(4, { actorId: 'tomas' })]))],
      [
        [ME, 1],
        ['lucia', 2],
      ],
    )
    // Only the newest page of a long conversation, and places past 2^32: nothing proven, nothing thrown.
    const newest = Array.from({ length: 50 }, (_, i) => msg(5_000_001 + i))
    assert.equal(firstsIn(page(newest)).size, 0)
    assert.equal(firstsIn(page([msg(2 ** 40), msg(2 ** 40 + 1)])).size, 0)
  })

  it('a first place the pages read don’t hold from the start is never invented: such a writer goes last', () => {
    // Place 1 isn't read here, so neither writer's first message still shown is known to be their first.
    const stale = assessed({ messageSeq: 1, contributors: [{ actorId: ME, name: 'Me' }] })
    const written = [msg(2, { actorId: 'lucia', name: 'Lucía' }), msg(3, { actorId: 'tomas', name: 'Tomás' })]
    const five = msg(5, { actorId: 'tomas', name: null, text: null, withdrawn: { at: '2026-10-06T10:00:00.000Z' } })
    const six = msg(6, { actorId: 'lucia', name: null, text: null, withdrawn: { at: '2026-10-06T10:01:00.000Z' } })
    assert.equal(remainsAfter(page([...written, five]), five).firsts.size, 0)
    const afterFive = listWithdrawn(oneRow(stale), 'a', remainsAfter(page([...written, five]), five))
    const afterSix = listWithdrawn(afterFive, 'a', remainsAfter(page([...written, five, six]), six))
    // As they came, each once.
    assert.deepEqual(
      afterSix?.conversations[0]?.contributors.map((p) => p.actorId),
      [ME, 'tomas', 'lucia'],
    )
  })

  it('at the cap, a writer the row doesn’t name is among the others: nobody named is taken out for them', () => {
    const full = Array.from({ length: NAMED_AT_MOST }, (_, i) => ({ actorId: `p${String(i)}`, name: `P${String(i)}` }))
    const gone6 = { ...gone, actorId: 'lucia' }
    const thread = page([msg(2, { actorId: 'lucia', name: 'Lucía' }), gone6])
    // The reader (p199, in the last place kept, as the API keeps them) stays named, and in «Mine».
    const [a] = rowsKnown([assessed({ contributors: full })], heldForA(thread), () => true, 'p199')
    assert.deepEqual(a?.contributors, full)
    assert.equal(a?.othersUnnamed, true)
    assert.equal(narrowed(a ? [a] : [], { typed: '', open: false, mine: true }, 'p199').length, 1)
    // The same where the withdrawal is made here, and with no reader known.
    const b = listWithdrawn(oneRow(assessed({ contributors: full })), 'a', remainsAfter(thread, gone6, 'p199'))
    assert.deepEqual(b?.conversations[0]?.contributors, full)
    assert.deepEqual(rowsKnown([assessed({ contributors: full })], heldForA(thread), () => true)[0]?.contributors, full)
  })

  it('at the cap with every place from 1 read: the order is the API’s, the reader still in the last place kept', () => {
    // The 200 named wrote places 1 to 200; lucía, who reads here, first wrote 201; her 202 is then withdrawn.
    const full = Array.from({ length: NAMED_AT_MOST }, (_, i) => ({ actorId: `p${String(i)}`, name: `P${String(i)}` }))
    const theirs = full.map((p, i) => msg(i + 1, { actorId: p.actorId, name: p.name }))
    const lucia = msg(201, { actorId: 'lucia', name: 'Lucía' })
    const gone202 = msg(202, {
      actorId: 'lucia',
      name: null,
      text: null,
      withdrawn: { at: '2026-10-06T10:00:00.000Z' },
    })
    const thread = page([...theirs, lucia, gone202])
    const [a] = rowsKnown([assessed({ contributors: full })], heldForA(thread), () => true, 'lucia')
    assert.deepEqual(a?.contributors.slice(0, -1), full.slice(0, -1))
    assert.deepEqual(a?.contributors.at(-1), { actorId: 'lucia', name: 'Lucía' })
    assert.equal(a?.othersUnnamed, true)
    // Again: the same row.
    const [again] = rowsKnown(a ? [a] : [], heldForA(thread), () => true, 'lucia')
    assert.equal(again, a)
  })

  it('at the cap, the writer who reads here takes the last place kept, the rest unnamed: «Mine» holds (CX-0038)', () => {
    const full = Array.from({ length: NAMED_AT_MOST }, (_, i) => ({ actorId: `p${String(i)}`, name: `P${String(i)}` }))
    const gone6 = { ...gone, actorId: 'lucia' }
    const thread = page([msg(2, { actorId: 'lucia', name: 'Lucía' }), gone6])
    const [a] = rowsKnown([assessed({ contributors: full })], heldForA(thread), () => true, 'lucia')
    assert.equal(a?.contributors.length, NAMED_AT_MOST)
    assert.deepEqual(a?.contributors.at(-1), { actorId: 'lucia', name: 'Lucía' })
    assert.deepEqual(a?.contributors.slice(0, -1), full.slice(0, -1))
    assert.equal(a?.othersUnnamed, true)
    assert.equal(narrowed(a ? [a] : [], { typed: '', open: false, mine: true }, 'lucia').length, 1)
    // Again: the same row, no second place taken.
    const [again] = rowsKnown(a ? [a] : [], heldForA(thread), () => true, 'lucia')
    assert.equal(again, a)
  })

  it('a writer who stays is named by their newest message still shown, never by the withdrawn one', () => {
    const row = assessed({
      contributors: [
        { actorId: 'lucia', name: 'Lucía' },
        { actorId: ME, name: 'Synthetic Current Name' },
      ],
    })
    const former = [msg(1, { actorId: 'lucia', name: 'Lucía' }), msg(2, { name: 'Synthetic Former Name' })]
    assert.deepEqual(withdrawnIn(row, former)?.contributors, [
      { actorId: 'lucia', name: 'Lucía' },
      { actorId: ME, name: 'Synthetic Former Name' },
    ])
    // Their newest one still shown carries no name: «A member», as the API names them.
    const unnamed = [msg(1, { actorId: 'lucia', name: 'Lucía' }), msg(2, { name: null })]
    assert.deepEqual(withdrawnIn(row, unnamed)?.contributors[1], { actorId: ME, name: 'A member' })
    // The same through rowsKnown, where the name is all that changes: it is kept, not taken for no change (CX-0036).
    const [b] = rowsKnown([row], heldForA(page([...former, gone])), () => true)
    assert.deepEqual(b?.contributors[1], { actorId: ME, name: 'Synthetic Former Name' })
  })
})
