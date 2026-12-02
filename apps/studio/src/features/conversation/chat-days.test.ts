import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dayBreaks, goesOn, slotDays, todayAfter, turnSlots } from './chat-days.ts'

const local = (day: number, hour: number) => new Date(2026, 9, day, hour, 5).toISOString()
const NOW = new Date(2026, 9, 15, 18, 0).getTime()

describe('the day lines in the room’s chat (chat-times.md)', () => {
  it('opens a line at each day’s first message, in the viewer’s zone, and none for the rest', () => {
    const times = [local(8, 9), local(14, 9), local(14, 23), local(15, 0), local(15, 17)]
    assert.deepEqual(dayBreaks(times, NOW), ['Oct 8', 'Yesterday', null, 'Today', null])
  })

  it('a weekday within the week; a time that isn’t one opens nothing', () => {
    assert.deepEqual(dayBreaks([local(12, 10), 'not a time', local(12, 11)], NOW), ['Monday', null, null])
  })

  it('says Today above the turns with Sophia when the discussion before them ends on another day', () => {
    assert.equal(todayAfter(local(14, 23), NOW), true)
    assert.equal(todayAfter(local(15, 9), NOW), false)
    assert.equal(todayAfter(undefined, NOW), false)
  })
})

const at = (m: number, s = 0) => `2026-11-22T10:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}Z`
const said = (actorId: string, createdAt: string, type: 'entry' | 'withdrawn' = 'entry') => ({
  type,
  actorId,
  createdAt,
})
const none = () => false

describe('a message that goes on the one before (chat-pace.md)', () => {
  it('the same author in the same minute: one name and time for the run', () => {
    const lines = [said('ana', at(1, 5)), said('ana', at(1, 40)), said('ana', at(1, 59)), said('ana', at(2, 1))]
    assert.deepEqual(goesOn(lines, [null, null, null, null], none), [false, true, true, false])
  })

  it('another author, a day line, a withdrawn place or a line kept apart start again', () => {
    const lines = [said('ana', at(1)), said('luis', at(1)), said('luis', at(1)), said('luis', at(1), 'withdrawn')]
    assert.deepEqual(goesOn(lines, [null, null, 'Today', null], none), [false, false, false, false])
    const two = [said('ana', at(1)), said('ana', at(1))]
    assert.deepEqual(
      goesOn(two, [null, null], (i) => i === 1),
      [false, false],
    )
  })

  it('a time that isn’t one never groups', () => {
    assert.deepEqual(goesOn([said('ana', 'soon'), said('ana', 'soon')], [null, null], none), [false, false])
  })
})

const atOf = (t: { at: number }) => t.at
/** A local time on 28 November 2026 (or `day`), as the discussion holds it. */
const localAt = (hm: string, day = '2026-11-28') => `${day}T${hm}:00`
const turn = (hm: string, day = '2026-11-28') => ({ at: Date.parse(localAt(hm, day)) })

describe('the call’s lines among the discussion (chat-one-timeline.md)', () => {
  const now = Date.parse('2026-11-28T23:50:00')

  it('puts a turn said before a message before it, in time, and the rest after the last', () => {
    const turns = [turn('23:42'), turn('23:44')]
    const slots = turnSlots([localAt('23:40'), localAt('23:43')], turns, atOf)
    assert.deepEqual(slots.before, [[], [turns[0]]])
    assert.deepEqual(slots.after, [turns[1]])
  })

  it('puts the discussion first at the same moment, and takes none before a time that isn’t one', () => {
    const turns = [turn('23:43')]
    assert.deepEqual(turnSlots([localAt('23:43')], turns, atOf).after, turns)
    assert.deepEqual(turnSlots(['not a time'], turns, atOf).before, [[]])
  })

  it('opens the call’s first lines on Today after a message of another day, and that message’s day stays its own', () => {
    const first = turn('23:42')
    const times = [localAt('22:00', '2026-11-27')]
    const days = slotDays(times, turnSlots(times, [first], atOf), atOf, now)
    assert.deepEqual(days.said, ['Yesterday'])
    assert.equal(days.turns.get(first), 'Today')
  })

  it('says no day above the list’s first line when it is one of the call’s, nor within a day', () => {
    const turns = [turn('23:42'), turn('23:44')]
    assert.equal(slotDays([], turnSlots([], turns, atOf), atOf, now).turns.size, 0)
    const times = [localAt('22:00')]
    const days = slotDays(times, turnSlots(times, turns, atOf), atOf, now)
    assert.deepEqual(days.said, ['Today'])
    assert.equal(days.turns.size, 0)
  })

  it('keeps a call line from before midnight yesterday’s, and the message after midnight opens Today (Codex P2 on #585)', () => {
    const late = turn('23:55', '2026-11-27')
    const times = [localAt('23:00', '2026-11-27'), localAt('00:03')]
    const days = slotDays(times, turnSlots(times, [late], atOf), atOf, now)
    assert.deepEqual(days.said, ['Yesterday', 'Today'])
    assert.equal(days.turns.has(late), false)
  })
})
