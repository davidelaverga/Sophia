import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PersonalAnswerControlView, PersonalControlledTurn, PersonalTurn } from '@sophia/contracts'
import {
  askAbout,
  conversationRows,
  dayLabel,
  daysOf,
  heard,
  introText,
  notePrefill,
  opensHere,
  opensWithIntro,
  RECORDED,
  topicOf,
  welcomeDue,
  type ConversationInput,
  withReadBack,
  keptOnReadBack,
  backOnSpaceRead,
  wentSince,
  withEarlierPage,
  controlLine,
  keptOf,
} from './conversation-view.ts'

const NOW = new Date(2026, 8, 30, 21, 0)
const at = (daysAgo: number, h: number, m = 0) => new Date(2026, 8, 30 - daysAgo, h, m).toISOString()

let seq = 0
function turn(
  author: 'person' | 'sophia',
  text: string,
  createdAt: string,
  extra: Partial<PersonalTurn> = {},
): PersonalTurn {
  seq += 1
  return {
    id: `t${seq}`,
    seq,
    author,
    text,
    createdAt,
    replyTo: null,
    reply: author === 'person' ? 'answered' : null,
    suggestion: null,
    ...extra,
  }
}

const input = (turns: PersonalTurn[], more: Partial<ConversationInput> = {}): ConversationInput => ({
  turns,
  sending: null,
  now: NOW,
  name: 'Ana',
  fromTheStart: false,
  ...more,
})

const shape = (rows: ReturnType<typeof conversationRows>) =>
  rows.map((r) =>
    r.kind === 'turn' ? `${r.author}${r.first ? '' : '+'}` : r.kind === 'day' ? `day:${r.label}` : r.kind,
  )

describe('dayLabel', () => {
  it('names today, yesterday, a weekday this week, then the date', () => {
    assert.equal(dayLabel(new Date(2026, 8, 30, 1), NOW), 'Today')
    assert.equal(dayLabel(new Date(2026, 8, 29, 23), NOW), 'Yesterday')
    assert.equal(dayLabel(new Date(2026, 8, 28), NOW), 'Monday')
    assert.equal(dayLabel(new Date(2026, 8, 21), NOW), 'Sep 21')
    assert.equal(dayLabel(new Date(2025, 11, 31), NOW), 'Dec 31, 2025')
  })
})

describe('conversationRows', () => {
  it('under her first line of a new day, how you arrive; gone once you say something', () => {
    const greeted = [
      turn('person', 'Yesterday’s words', at(1, 20)),
      turn('sophia', 'An answer', at(1, 20, 1), { replyTo: 'x' }),
      turn('sophia', 'Morning. How are you arriving today?', at(0, 9)),
    ]
    const rows = conversationRows(input(greeted))
    assert.deepEqual(shape(rows).slice(-2), ['sophia', 'arrive'])
    const arrive = rows.at(-1)
    assert.deepEqual(arrive?.kind === 'arrive' ? arrive.ways.map((w) => w.label) : [], [
      'Light today',
      'Steady',
      'Heavy today',
    ])
    const said = [...greeted, turn('person', 'Steady today.', at(0, 9, 2))]
    assert.equal(shape(conversationRows(input(said))).includes('arrive'), false)
    assert.equal(shape(conversationRows(input(greeted, { answers: false }))).includes('arrive'), false)
  })

  it('opens a first conversation with Sophia’s introduction and three ways in', () => {
    const rows = conversationRows(input([], { fromTheStart: true }))
    assert.deepEqual(shape(rows), ['day:Today', 'intro', 'starters'])
    assert.equal(introText('Ana').startsWith('Hi Ana, I’m Sophia.'), true)
    const ready = { label: 'Get ready for Standup · Launch', note: 'starts in 10 min', words: 'Help me get ready.' }
    const led = conversationRows(input([], { fromTheStart: true, ready }))
    const ways = led.find((r) => r.kind === 'starters')
    assert.deepEqual(ways?.kind === 'starters' ? ways.ways.map((w) => w.label) : [], [
      'Get ready for Standup · Launch',
      'Something’s on my mind',
      'Help me get ready for something',
      'Just talk',
    ])
    assert.equal(introText(null).startsWith('Hi, I’m Sophia.'), true)
  })

  it('reads each turn a bounded number of times, however long the conversation read back', () => {
    const many = Array.from({ length: 2_000 }, (_, i) =>
      turn(i % 2 ? 'sophia' : 'person', `Turn ${String(i)}`, at(0, 10)),
    )
    let reads = 0
    const counted = new Proxy(many, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads += 1
        return Reflect.get(target, key, receiver) as unknown
      },
    })
    conversationRows(input(counted))
    assert.ok(reads < many.length * 10, `${String(reads)} reads of ${String(many.length)} turns`)
  })

  it('offers no ways in where Sophia can’t answer: the field says why', () => {
    const rows = conversationRows(input([], { fromTheStart: true, answers: false }))
    assert.deepEqual(shape(rows), ['day:Today', 'intro'])
  })

  it('asks nothing where Sophia can’t answer: her introduction ends on what the space is (home-no-companion.md)', () => {
    assert.equal(
      introText('Ana', false),
      'Hi Ana, I’m Sophia. This space is just for you: nothing here reaches your projects unless you carry it.',
    )
    assert.equal(introText('Ana').endsWith('What’s on your mind?'), true)
    const intro = conversationRows(input([], { fromTheStart: true, answers: false })).find((r) => r.kind === 'intro')
    assert.equal(intro && 'text' in intro && intro.text.includes('?'), false)
  })

  it('divides by day, groups turns from the same side, and shows the wait at the end', () => {
    const turns = [
      turn('person', 'I keep putting off the slides', at(2, 21, 10)),
      turn('sophia', 'Which slide do you avoid?', at(2, 21, 10)),
      turn('person', 'I have a pitch on Friday', at(1, 22, 40)),
      turn('person', 'And I am not sleeping', at(1, 22, 41), { reply: 'pending' }),
    ]
    assert.deepEqual(shape(conversationRows(input(turns))), [
      'day:Monday',
      'person',
      'sophia',
      'day:Yesterday',
      'person',
      'person+',
      'typing',
    ])
  })

  it('shows what was just sent at once, with Sophia writing after it, and the starters go', () => {
    const rows = conversationRows(input([], { fromTheStart: true, sending: { text: 'Just talk', at: NOW, epoch: 0 } }))
    assert.deepEqual(shape(rows), ['day:Today', 'intro', 'person', 'typing'])
  })

  it('offers a suggestion after the reply, folds it once the person moves on, and keeps a kept one', () => {
    const asked = turn('person', 'I cannot sleep', at(0, 20))
    const reply = turn('sophia', 'What helps?', at(0, 20), {
      replyTo: asked.id,
      suggestion: { id: 's1', text: 'Sleep has been short', state: 'open' },
    })
    const open = conversationRows(input([asked, reply]))
    assert.deepEqual(
      open
        .filter((r) => r.kind === 'suggestion')
        .map((r) => (r.kind === 'suggestion' ? [r.shown, r.askedTurnId] : null)),
      [['open', asked.id]],
    )
    const later = turn('person', 'Anyway', at(0, 20, 5))
    const folded = conversationRows(input([asked, reply, later]))
    assert.equal(folded.find((r) => r.kind === 'suggestion')?.kind === 'suggestion', true)
    assert.deepEqual(
      folded.flatMap((r) => (r.kind === 'suggestion' ? [r.shown] : [])),
      ['folded'],
    )
    // A suggestion row breaks the grouping: the next Sophia turn opens with her dot again.
    assert.deepEqual(shape(conversationRows(input([asked, reply, turn('sophia', 'Also…', at(0, 20, 1))]))), [
      'day:Today',
      'person',
      'sophia',
      'suggestion',
      'sophia',
    ])
  })

  it('says when Sophia could not answer, so the person can ask again', () => {
    const failed = turn('person', 'Hello?', at(0, 19), { reply: 'failed' })
    assert.deepEqual(shape(conversationRows(input([failed]))), ['day:Today', 'person', 'failed'])
  })
})

describe('askAbout (docs/plans/find-ask-sophia.md)', () => {
  it('asks Sophia about the words looked for, as typed and trimmed', () => {
    assert.equal(askAbout('  vacation '), 'What did I tell you about vacation?')
    assert.equal(askAbout('the Porto trip'), 'What did I tell you about the Porto trip?')
  })
})

describe('opensHere (docs/plans/personal-first-talk.md)', () => {
  it('holds while the rows offer the ways to start, and not once something is said', () => {
    assert.equal(opensHere(conversationRows(input([], { fromTheStart: true }))), true)
    const said = [
      turn('person', 'Today I want to plan the week.', at(0, 9)),
      turn('sophia', 'Where to start?', at(0, 9, 1)),
    ]
    assert.equal(opensHere(conversationRows(input(said, { fromTheStart: true }))), false)
  })
})

describe('the words around the conversation', () => {
  it('names a day by what was talked about, and a message by its topic', () => {
    const turns = [
      turn('person', 'I have a pitch on Friday', at(1, 22)),
      turn('person', 'I cannot sleep', at(1, 23)),
      turn('person', 'Weekend plans with nobody', at(0, 9)),
    ]
    assert.deepEqual(
      daysOf(conversationRows(input(turns))).map((d) => [d.label, d.topics]),
      [
        ['Yesterday', 'the pitch · sleep'],
        ['Today', 'Weekend plans with…'],
      ],
    )
    assert.equal(topicOf('Just talk'), 'a chat')
  })

  it('quotes your words as you wrote them, to the first sentence (docs/plans/personal-day-menu.md)', () => {
    assert.equal(topicOf('Davide and I disagreed about the pricing tiers.'), 'Davide and I…')
    assert.equal(topicOf('Starting over. Today I want to plan the week calmly.'), 'Starting over')
    // A topic Sophia names stays as she names it.
    assert.equal(topicOf('I cannot sleep'), 'sleep')
    // A colon or a semicolon goes on with the sentence (Codex on #291).
    assert.equal(topicOf('Today: plan the week calmly'), 'Today plan the…')
  })

  it('lists a day’s topic once, whatever its case (Codex on #291)', () => {
    const turns = [turn('person', 'Roadmap timing', at(0, 9)), turn('person', 'roadmap timing', at(0, 10))]
    assert.deepEqual(
      daysOf(conversationRows(input(turns))).map((d) => d.topics),
      ['Roadmap timing'],
    )
  })

  it('prefills a note with Sophia’s suggestion when there is one, else the words, cut short', () => {
    assert.equal(notePrefill('I have a pitch', { id: 's', text: 'Pitch on Friday', state: 'open' }), 'Pitch on Friday')
    assert.equal(notePrefill('I have a pitch', { id: 's', text: 'Pitch on Friday', state: 'kept' }), 'I have a pitch')
    // Long words cut in characters: an emoji at the cut is never split.
    assert.equal(notePrefill('😊'.repeat(80), null), `${'😊'.repeat(70)}…`)
    assert.equal(notePrefill('x'.repeat(80), null), `${'x'.repeat(70)}…`)
  })
})

describe('what a screen reader hears', () => {
  const asked = turn('person', 'Are you there?', at(0, 20), { reply: 'pending' })
  const before = turn('sophia', 'Hello again.', at(0, 19))
  const answered = { ...asked, reply: 'answered' as const }
  const reply = turn('sophia', 'I am.', at(0, 20, 1))

  it('nothing at a load: what was already there is not read out', () => {
    assert.equal(heard(null, [before, answered, reply], false, false), null)
  })

  it('nothing when earlier days are read back: old replies are not news', () => {
    const old = [turn('person', 'Long ago', at(9, 10)), turn('sophia', 'An old reply.', at(9, 10, 1))]
    const recent = [turn('person', 'Today', at(0, 10)), turn('sophia', 'A recent reply.', at(0, 10, 1))]
    const older = old.map((t, i) => ({ ...t, id: `old-${String(i)}`, seq: i + 1 }))
    assert.equal(heard(recent, [...older, ...recent], false, false), null)
  })

  it('Sophia beginning to write, then her reply, never the person’s own turn', () => {
    assert.equal(heard([before], [before, asked], true, false), 'Sophia is writing…')
    assert.equal(heard([before, asked], [before, answered, reply], false, true), 'Sophia: I am.')
    assert.equal(
      heard([before, answered, reply], [before, answered, reply, turn('person', 'Good', at(0, 21))], false, false),
      null,
    )
  })

  it('every new reply in one read, in order: two quick messages', () => {
    const second = turn('sophia', 'Still here.', at(0, 20, 2))
    assert.equal(
      heard([before, asked], [before, answered, reply, second], false, true),
      'Sophia: I am. Sophia: Still here.',
    )
  })

  it('a reply that failed, also while a later message waits, and again after Ask again', () => {
    const later = turn('person', 'Hello?', at(0, 20, 3), { reply: 'pending' })
    const failed = { ...asked, reply: 'failed' as const }
    assert.equal(heard([before, asked, later], [before, failed, later], true, true), 'Sophia couldn’t answer this one.')
    assert.equal(heard([before, failed], [before, asked], true, false), 'Sophia is writing…')
    assert.equal(heard([before, asked], [before, failed], false, true), 'Sophia couldn’t answer this one.')
  })
})

describe('a conversation that starts again', () => {
  it('opens with the introduction after an erasure too, whatever number its first turn has', () => {
    const first = turn('person', 'Starting again', at(0, 20), { seq: 7 })
    assert.equal(opensWithIntro([first], false, NOW), true)
    assert.equal(opensWithIntro([first], true, NOW), false, 'not when earlier turns exist')
  })
})

describe('a long conversation read back', () => {
  const run = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => ({
      ...turn('person', `Turn ${from + i}`, at(0, 9)),
      seq: from + i,
    }))

  it('shows what was read back before the window the space lists, once', () => {
    const window = run(501, 1000)
    assert.equal(withReadBack([], window), window, 'nothing read back: the window as it is')
    const shown = withReadBack(run(401, 500), window)
    assert.deepEqual([shown.length, shown[0]?.seq, shown.at(-1)?.seq], [600, 401, 1000])
    assert.equal(withReadBack(run(401, 520), window).length, 600, 'what the window lists is shown once')
  })

  it('keeps what leaves the window as new turns come, so nothing read goes missing', () => {
    const read = run(401, 500)
    const before = run(501, 1000)
    const after = run(511, 1010)
    const kept = keptOnReadBack(read, before, after)
    assert.deepEqual([kept.length, kept[0]?.seq, kept.at(-1)?.seq], [110, 401, 510])
    assert.equal(keptOnReadBack(read, before, before), read, 'nothing left the window: the same turns')
    assert.equal(withReadBack(kept, after).length, 610)
  })

  it('lets what was read back go once the space is erased: another epoch keeps none of it', () => {
    const back = { epoch: 1, turns: run(401, 500), more: true }
    assert.equal(backOnSpaceRead(back, run(501, 1000), { epoch: 2, turns: run(1, 3) }), null)
    assert.equal(backOnSpaceRead(null, [], { epoch: 2, turns: [] }), null)
    const same = backOnSpaceRead(back, run(501, 1000), { epoch: 1, turns: run(511, 1010) })
    assert.deepEqual([same?.turns.length, same?.turns.at(-1)?.seq], [110, 510], 'the same epoch keeps what left')
  })

  it('knows when something was forgotten since: a note, or a turn as recent as those listed, not one that left', () => {
    const all = run(501, 513)
    const before = { turns: all.slice(0, 10), notes: [{ id: 'n1' }, { id: 'n2' }] }
    const now = (turns: PersonalTurn[], notes = before.notes) => wentSince(before, { turns, notes })
    assert.equal(now(before.turns), false, 'nothing changed')
    assert.equal(now(all.slice(3)), false, 'new turns came, the first ones left the window')
    assert.equal(now(before.turns, [{ id: 'n2' }, { id: 'n3' }]), true, 'a note went, whatever came')
    assert.equal(now(before.turns.filter((t) => t.seq !== 505)), true, 'a turn went')
    assert.equal(now([]), true, 'every turn went')
    assert.equal(wentSince({ turns: [], notes: [] }, before), false, 'the first read')
  })

  it('joins a page that arrives to what was read back by then, each turn once', () => {
    // 401..500 read back; while 301..400 was on its way, 501..510 left the window into what was read back.
    const now = { epoch: 1, turns: run(401, 510), more: true }
    const joined = withEarlierPage(now, 1, { turns: run(301, 400), earlier: true })
    assert.deepEqual(
      [joined.turns.length, joined.turns[0]?.seq, joined.turns.at(-1)?.seq, joined.more],
      [210, 301, 510, true],
    )
    const overlapping = withEarlierPage(now, 1, { turns: run(391, 410), earlier: false })
    assert.equal(new Set(overlapping.turns.map((t) => t.seq)).size, overlapping.turns.length, 'each turn once')
    const fresh = withEarlierPage(now, 2, { turns: run(1, 3), earlier: false })
    assert.deepEqual(
      fresh.turns.map((t) => t.seq),
      [1, 2, 3],
      'nothing read back in another epoch is joined',
    )
  })
})

/** Each day's name and its moment. */
const notes = (rows: ReturnType<typeof conversationRows>) =>
  rows.flatMap((r) => (r.kind === 'day' ? [[r.label, r.note]] : []))

describe('moments on the days (personal-moments.md §2)', () => {
  const since = (first: Date, more: Partial<ConversationInput> = {}) =>
    notes(
      conversationRows(
        input([turn('person', 'Then', first.toISOString()), turn('person', 'Now', at(0, 9))], { whole: true, ...more }),
      ),
    ).at(-1)?.[1]

  it('a day that follows the one before by a week or more says how long it was', () => {
    const away = [
      turn('person', 'Before', at(14, 10)),
      turn('sophia', 'Mm.', at(14, 10, 1)),
      turn('person', 'Back', at(0, 9)),
    ]
    assert.deepEqual(notes(conversationRows(input(away))), [
      ['Sep 16', null],
      ['Today', '14 days later'],
    ])
    const week = [turn('person', 'Before', at(7, 10)), turn('person', 'Back', at(0, 9))]
    assert.deepEqual(notes(conversationRows(input(week))).at(-1), ['Today', '7 days later'])
    const days = [turn('person', 'Before', at(6, 10)), turn('person', 'Back', at(0, 9))]
    assert.deepEqual(notes(conversationRows(input(days))).at(-1), ['Today', null])
  })

  it('where you began: the first day, once the whole conversation is read, never on the first day itself', () => {
    const turns = [turn('person', 'First', at(20, 10)), turn('person', 'Now', at(0, 9))]
    assert.deepEqual(notes(conversationRows(input(turns, { whole: true }))), [
      ['Sep 10', 'Where you began'],
      ['Today', '20 days later'],
    ])
    assert.deepEqual(notes(conversationRows(input(turns)))[0], ['Sep 10', null])
    const today = [turn('person', 'First', at(0, 9))]
    assert.deepEqual(notes(conversationRows(input(today, { whole: true }))), [['Today', null]])
  })

  it('a month, three, six months and each year together, on that day; the time away gives way to it', () => {
    assert.equal(since(new Date(2026, 7, 30, 10)), 'a month together')
    assert.equal(since(new Date(2026, 5, 30, 10)), 'three months together')
    assert.equal(since(new Date(2026, 2, 30, 10)), 'six months together')
    assert.equal(since(new Date(2025, 8, 30, 10)), 'a year together')
    assert.equal(since(new Date(2024, 8, 30, 10)), 'two years together')
    // Two months is no milestone: only the time away is said.
    assert.equal(since(new Date(2026, 6, 30, 10)), '62 days later')
    // A first day on the 31st comes round on a shorter month's last day.
    assert.equal(since(new Date(2026, 2, 31, 10)), 'six months together')
    // Not known without the first day.
    assert.equal(since(new Date(2026, 7, 30, 10), { whole: false }), '31 days later')
    // Years in words, past five too; a leap day comes round on Feb 28.
    assert.equal(since(new Date(2019, 8, 30, 10)), 'seven years together')
    assert.equal(
      notes(
        conversationRows(
          input(
            [
              turn('person', 'Leap', new Date(2024, 1, 29, 10).toISOString()),
              turn('person', 'Now', new Date(2025, 1, 28, 9).toISOString()),
            ],
            { whole: true, now: new Date(2025, 1, 28, 21) },
          ),
        ),
      ).at(-1)?.[1],
      'a year together',
    )
  })

  it('a first turn stamped a little ahead (a clock skewed past midnight) is not yet where you began', () => {
    const ahead = new Date(NOW.getTime() + 4 * 3_600_000).toISOString() // tomorrow, 01:00
    assert.deepEqual(notes(conversationRows(input([turn('person', 'Early', ahead)], { whole: true }))), [
      ['Today', null],
    ])
  })

  it('days across a change of clocks still count whole', () => {
    // The zone in force now, by name: deleting TZ wouldn't bring it back (on Windows it falls to UTC).
    const zone = process.env['TZ'] ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    process.env['TZ'] = 'Europe/Madrid' // clocks go forward on Mar 29, 2026: that day is 23 hours long
    try {
      const now = new Date(2026, 3, 5, 12)
      const turns = [
        turn('person', 'Before', new Date(2026, 2, 22, 23, 30).toISOString()),
        turn('person', 'After', new Date(2026, 3, 5, 9).toISOString()),
      ]
      assert.equal(notes(conversationRows(input(turns, { now }))).at(-1)?.[1], '14 days later')
    } finally {
      process.env['TZ'] = zone
    }
  })
})

describe('today’s moment before anything is said (personal-small-p2.md)', () => {
  it('a return after a week or more, or on a milestone, opens today’s divider with its moment', () => {
    const away = [turn('person', 'Before', at(12, 10))]
    assert.deepEqual(notes(conversationRows(input(away))).at(-1), ['Today', '12 days later'])
    const month = [turn('person', 'First', new Date(2026, 7, 30, 10).toISOString())]
    assert.deepEqual(notes(conversationRows(input(month, { whole: true }))).at(-1), ['Today', 'a month together'])
    // Nothing to say of today: no divider for it yet.
    const yesterday = [turn('person', 'Before', at(1, 10))]
    assert.deepEqual(notes(conversationRows(input(yesterday))).at(-1), ['Yesterday', null])
    // A last turn stamped tomorrow (a skewed clock) on a milestone day: one Today, never two.
    const skewed = [
      turn('person', 'First', new Date(2026, 7, 30, 10).toISOString()),
      turn('person', 'Ahead', new Date(NOW.getTime() + 4 * 3_600_000).toISOString()),
    ]
    const days = notes(conversationRows(input(skewed, { whole: true }))).map(([label]) => label)
    assert.equal(days.filter((d) => d === 'Today').length, 1)
    // Words on their way today bring today's divider, once.
    const going = conversationRows(input(away, { sending: { text: 'Back', at: new Date(NOW), epoch: 1 } }))
    assert.deepEqual(
      notes(going).filter(([label]) => label === 'Today'),
      [['Today', '12 days later']],
    )
  })
})

describe('a message kept without asking her (A52 recorded)', () => {
  const greeting = turn('sophia', 'Morning. How are you arriving today?', at(0, 9))
  const keptNow = (words: string, when: string) => turn('person', words, when, { reply: 'recorded' })

  it('shows your own words, then quietly that they are kept and she was not asked: no wait, no Ask again', () => {
    const kept = keptNow('A thought to keep.', at(0, 10))
    const rows = conversationRows(input([turn('sophia', 'Earlier.', at(1, 9)), kept]))
    assert.deepEqual(shape(rows).slice(-2), ['person', 'recorded'])
    const words = rows.find((r) => r.kind === 'turn' && r.author === 'person')
    assert.equal(words?.kind === 'turn' ? words.text : null, 'A thought to keep.')
    const said = rows.at(-1)
    assert.deepEqual(said?.kind === 'recorded' ? [said.key, said.turnId] : null, [`recorded-${kept.id}`, kept.id])
    for (const kind of ['typing', 'failed', 'arrive', 'starters']) assert.equal(shape(rows).includes(kind), false)
    assert.equal(RECORDED, 'Kept — not asked yet')
  })

  it('beside a legacy message still waiting, only that one waits; a failed one still offers Ask again', () => {
    const waiting = turn('person', 'Please answer.', at(0, 10), { reply: 'pending' })
    const failed = turn('person', 'Did this go?', at(0, 10, 2), { reply: 'failed' })
    const rows = conversationRows(input([waiting, keptNow('Kept.', at(0, 10, 1)), failed]))
    assert.deepEqual(shape(rows).slice(1), ['person', 'person+', 'recorded', 'person', 'failed', 'typing'])
  })

  it('a kept message after her line of the day is something you said: the ways to arrive go', () => {
    const rows = conversationRows(input([greeting, keptNow('Already here.', at(0, 9, 5))]))
    assert.equal(shape(rows).includes('arrive'), false)
  })

  it('is not news to a screen reader: kept words are yours, and nothing is writing', () => {
    const before = turn('sophia', 'Hello.', at(0, 9))
    assert.equal(heard([before], [before, keptNow('Mine.', at(0, 10))], false, false), null)
  })

  it('a welcome back is decided without kept messages, as the server decides (0099)', () => {
    const quiet = turn('sophia', 'An answer.', at(0, 18), { replyTo: 'x' })
    // Her last answer is three hours old: kept words since don't make the quiet spell shorter.
    assert.equal(welcomeDue([quiet, keptNow('Kept just now.', at(0, 20, 59))], NOW), true)
    // Only kept words, however old: nothing to welcome back from.
    assert.equal(welcomeDue([keptNow('Long kept.', at(2, 9))], NOW), false)
    // Her welcome, then kept words: no second welcome.
    const welcome = turn('sophia', 'Welcome back.', at(0, 12))
    assert.equal(welcomeDue([quiet, welcome, keptNow('After it.', at(0, 13))], NOW), false)
    // The legacy rule is unchanged: a recent answered message means none is due.
    assert.equal(welcomeDue([quiet, turn('person', 'Hi.', at(0, 20, 30))], NOW), false)
  })
})

// INC03-DES-001: a controlled space's turns (A54), shown as read. Synthetic words and ids only.
const INPUT = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`
function controlled(
  base: PersonalTurn | PersonalControlledTurn,
  extra: Partial<PersonalControlledTurn> = {},
): PersonalControlledTurn {
  return { ...base, input: null, prompt: 'eligible', activity: true, ...extra }
}
const withInput = (n: number, control: 'active' | 'held' | 'withdrawn') => ({
  input: { inputId: INPUT(n), control, revision: 1 },
})
function viewOf(
  n: number,
  t: PersonalControlledTurn,
  control: Partial<PersonalAnswerControlView['control']>,
  extra: Partial<Omit<PersonalAnswerControlView, 'control'>> = {},
): PersonalAnswerControlView {
  return {
    inputId: INPUT(n),
    turnId: t.id,
    seq: t.seq,
    createdAt: t.createdAt,
    reply: t.reply,
    decisions: [],
    route: null,
    control: {
      state: 'active',
      revision: 1,
      heldReason: null,
      withdrawnPhase: null,
      replaces: null,
      replacedBy: [],
      ...control,
    },
    prior: { financial: 'settled', effect: 'none', answer: 'published' },
    calls: [],
    withheld: [],
    ...extra,
  }
}
/** A never admitted input's view, as 0103 gives it: no call, so nothing financial, no effect, no answer. */
const NEVER_ADMITTED = { prior: { financial: 'none', effect: 'none', answer: 'none' } } as const
const rowsOf = (turns: readonly PersonalControlledTurn[], views: readonly PersonalAnswerControlView[]) =>
  conversationRows({
    turns,
    sending: null,
    now: NOW,
    name: null,
    fromTheStart: false,
    views: new Map(views.map((v) => [v.inputId, v])),
  })

describe('a controlled space’s messages say how their answers stand, in their control’s own terms', () => {
  it('keeps the recorded status for active inputs not yet admitted, with or without their views', () => {
    const recorded = ['A thought kept without asking.', 'Waiting for a payer.'].map((text, i) =>
      controlled(turn('person', text, at(0, 20), { reply: 'recorded' }), {
        input: { inputId: INPUT(i + 1), control: 'active', revision: 0 },
        prompt: 'excluded',
        activity: false,
      }),
    )
    const views = recorded.map((t, i) => viewOf(i + 1, t, { revision: 0 }, NEVER_ADMITTED))
    for (const read of [views, []]) {
      const rows = rowsOf(recorded, read)
      assert.deepEqual(shape(rows), ['day:Today', 'person', 'recorded', 'person', 'recorded'])
      assert.deepEqual(
        rows.flatMap((r) => (r.kind === 'recorded' ? [r.turnId] : [])),
        recorded.map((t) => t.id),
      )
    }
  })

  it('keeps explicit held, withdrawn and withheld statuses ahead of the recorded fallback', () => {
    const t = controlled(turn('person', 'Keep this thought.', at(0, 20), { reply: 'recorded' }), {
      input: { inputId: INPUT(1), control: 'active', revision: 0 },
    })
    const withheld = {
      callId: INPUT(30),
      text: 'Kept aside.',
      suggestion: null,
      source: 'late_settlement' as const,
      at: at(0, 21),
    }
    const cases = [
      viewOf(1, t, { state: 'held', heldReason: 'admission_off' }, NEVER_ADMITTED),
      viewOf(1, t, { state: 'withdrawn', withdrawnPhase: 'before_admission' }, NEVER_ADMITTED),
      viewOf(1, t, {}, { withheld: [withheld] }),
    ]
    for (const view of cases) {
      const rows = rowsOf([t], [view])
      assert.deepEqual(shape(rows), ['day:Today', 'person', 'control'])
    }
    for (const state of ['held', 'withdrawn'] as const) {
      assert.deepEqual(shape(rowsOf([{ ...t, ...withInput(1, state) }], [])), ['day:Today', 'person', 'control'])
    }
    const pending = { ...t, reply: 'pending' as const }
    assert.deepEqual(shape(rowsOf([pending], [viewOf(1, pending, { revision: 0 })])), ['day:Today', 'person', 'typing'])
  })

  it('held says not asked yet only while its control is held; a replacement made active keeps its link silently', () => {
    const y = controlled(turn('person', 'Shorter, please.', at(0, 20), { reply: 'recorded' }), {
      ...withInput(2, 'held'),
      prompt: 'excluded',
      activity: false,
    })
    const held = viewOf(2, y, { state: 'held', heldReason: 'admission_off', replaces: INPUT(1) }, NEVER_ADMITTED)
    assert.equal(controlLine(y, held), 'Held to replace an earlier message — not asked yet · answers are off')
    const active = controlled({ ...y, reply: 'pending' }, withInput(2, 'active'))
    assert.equal(controlLine(active, viewOf(2, active, { state: 'active', replaces: INPUT(1) })), null)
    const plain = viewOf(2, y, { state: 'held', heldReason: 'prior_cost_unresolved' }, NEVER_ADMITTED)
    assert.equal(controlLine(y, plain), 'Held — not asked yet · waits until the earlier cost is settled')
  })

  it('withdrawn says when, as its phase records it: never that Sophia was asked, nor that no answer came', () => {
    const x = controlled(turn('person', 'Draft it.', at(0, 19)), { reply: 'withdrawn', ...withInput(3, 'withdrawn') })
    const said = (phase: PersonalAnswerControlView['control']['withdrawnPhase']) =>
      controlLine(x, viewOf(3, x, { state: 'withdrawn', withdrawnPhase: phase }))
    assert.equal(said('after_launch'), 'Withdrawn; work may already have started')
    assert.equal(said('after_publication'), 'Withdrawn after her answer was published')
    assert.equal(said('before_admission'), 'Cancelled before it was sent to Sophia')
    assert.equal(said('before_launch'), 'Withdrawn before Sophia was asked')
    assert.equal(said(null), 'Withdrawn')
    // Without its view, the turn's own control: withdrawn, and no more.
    assert.equal(controlLine(x, undefined), 'Withdrawn')
    const unsettled = viewOf(
      3,
      x,
      { state: 'withdrawn', withdrawnPhase: 'after_launch' },
      { prior: { financial: 'unresolved', effect: 'possible', answer: 'withheld' } },
    )
    assert.equal(controlLine(x, unsettled), 'Withdrawn; work may already have started · cost not settled yet')
  })

  it('rows: one status row per controlled message, its kept answers with it; no kept-not-asked or Ask again besides', () => {
    seq = 0
    const x = controlled(turn('person', 'Draft it.', at(0, 19)), {
      ...withInput(1, 'withdrawn'),
      prompt: 'excluded',
    })
    const hers = controlled(turn('sophia', 'A draft.', at(0, 19, 1), { replyTo: x.id }), { prompt: 'excluded' })
    const z = controlled(turn('person', 'Never mind.', at(0, 19, 30), { reply: 'recorded' }), {
      ...withInput(2, 'withdrawn'),
      activity: false,
    })
    const w = controlled(turn('person', 'Tell the team?', at(0, 20), { reply: 'failed' }), withInput(3, 'withdrawn'))
    const failed = controlled(turn('person', 'Again?', at(0, 20, 30), { reply: 'failed' }), withInput(4, 'active'))
    const waiting = controlled(turn('person', 'One more thing.', at(0, 20, 50), { reply: 'pending' }))
    const kept = {
      callId: INPUT(30),
      text: 'Thursday.',
      suggestion: null,
      source: 'late_settlement' as const,
      at: at(0, 21),
    }
    const rows = rowsOf(
      [x, hers, z, w, failed, waiting],
      [
        viewOf(1, x, { state: 'withdrawn', withdrawnPhase: 'after_publication' }),
        viewOf(2, z, { state: 'withdrawn', withdrawnPhase: 'before_admission' }, NEVER_ADMITTED),
        viewOf(3, w, { state: 'withdrawn', withdrawnPhase: 'after_launch' }, { withheld: [kept] }),
        viewOf(4, failed, {}),
      ],
    )
    const status = rows.filter((r) => r.kind === 'control' || r.kind === 'recorded' || r.kind === 'failed')
    assert.deepEqual(
      status.map((r) => (r.kind === 'control' ? [r.kind, r.turnId, r.line, r.kept.length] : [r.kind, r.turnId])),
      [
        ['control', x.id, 'Withdrawn after her answer was published', 0],
        ['control', z.id, 'Cancelled before it was sent to Sophia', 0],
        ['control', w.id, 'Withdrawn; work may already have started', 1],
        ['failed', failed.id],
      ],
    )
    assert.equal(rows.at(-1)?.kind, 'typing', 'the unrelated wait still shows her writing')
    assert.deepEqual(keptOf(viewOf(3, w, {}, { withheld: [kept] })), [
      { callId: kept.callId, text: 'Thursday.', suggestion: null, at: kept.at },
    ])
    assert.equal(
      rows.some((r) => r.kind === 'recorded'),
      false,
      `${RECORDED} isn’t said of a controlled message`,
    )
  })

  it('a stale read says so after the turns, as of when its last full read ended', () => {
    const t = controlled(turn('person', 'Hi.', at(0, 20)))
    const rows = conversationRows({
      turns: [t],
      sending: null,
      now: NOW,
      name: null,
      fromTheStart: false,
      stale: at(0, 20, 5),
    })
    assert.deepEqual(
      rows.filter((r) => r.kind === 'stale'),
      [{ kind: 'stale', key: 'stale', asOf: at(0, 20, 5) }],
    )
  })

  it('a welcome back follows the controlled activity: a cancelled, never sent message isn’t time together', () => {
    const quiet = controlled(turn('person', 'Earlier.', at(0, 15)))
    const cancelled = controlled(turn('person', 'Never mind.', at(0, 20, 40), { reply: 'recorded' }), {
      ...withInput(9, 'withdrawn'),
      prompt: 'excluded',
      activity: false,
    })
    assert.equal(welcomeDue([quiet, cancelled], NOW), true, 'the last activity is hours old')
    const sent = controlled(cancelled, { reply: 'withdrawn', ...withInput(9, 'withdrawn'), activity: true })
    assert.equal(welcomeDue([quiet, sent], NOW), false, 'a withdrawn message that was sent counts')
  })
})
