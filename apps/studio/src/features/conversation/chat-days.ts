// The day lines in the room's chat (docs/plans/chat-times.md): the first message of each day, in the viewer's zone,
// opens one, «Today», «Yesterday», a weekday within the week, then the date; never ahead. Pure, so it is unit-tested.
import { dayLabel } from '../../app/time-words.ts'

/** For each message's time, the day line it opens, or null; a time that isn't one opens nothing. */
export function dayBreaks(times: readonly string[], now: number): Array<string | null> {
  let last = ''
  return times.map((at) => {
    const date = new Date(at)
    if (Number.isNaN(date.getTime())) return null
    const day = date.toDateString()
    if (day === last) return null
    last = day
    return dayLabel(date, now, { past: true })
  })
}

/**
 * Where the call's lines with Sophia stand among the discussion (chat-one-timeline.md): before each discussion line, the
 * call's lines said before it, in time; after the last, the rest. Both are already in time order; a line of each at the
 * same moment puts the discussion's first, and a discussion time that isn't one takes none before it.
 */
export function turnSlots<T>(
  said: readonly string[],
  turns: readonly T[],
  atOf: (turn: T) => number,
): { before: T[][]; after: T[] } {
  let next = 0
  const before = said.map((at) => {
    const time = Date.parse(at)
    const start = next
    for (let turn = turns[next]; turn !== undefined && atOf(turn) < time; turn = turns[next]) next += 1
    return turns.slice(start, next)
  })
  return { before, after: turns.slice(next) }
}

/** A clock time as the day lines read it; one that isn't a time reads as none. */
const isoOf = (ms: number) => (Number.isFinite(ms) ? new Date(ms).toISOString() : '')

/**
 * The day lines of the discussion and the call's lines together, in the order they are drawn (chat-one-timeline.md):
 * the line that opens a day says it by its own time, a message or one of the call's lines, so a page left open past
 * midnight keeps yesterday's lines yesterday's (Codex P2 on #585). The list's very first line, if it is one of the
 * call's, says none: nothing above it to tell apart.
 */
export function slotDays<T>(
  said: readonly string[],
  slots: { before: readonly (readonly T[])[]; after: readonly T[] },
  atOf: (turn: T) => number,
  now: number,
): { said: Array<string | null>; turns: Map<T, string> } {
  const order: Array<{ at: string; said: number } | { at: string; turn: T }> = []
  said.forEach((at, i) => {
    for (const turn of slots.before[i] ?? []) order.push({ at: isoOf(atOf(turn)), turn })
    order.push({ at, said: i })
  })
  for (const turn of slots.after) order.push({ at: isoOf(atOf(turn)), turn })
  const days = dayBreaks(
    order.map((line) => line.at),
    now,
  )
  const out = { said: said.map((): string | null => null), turns: new Map<T, string>() }
  order.forEach((line, k) => {
    const day = days[k] ?? null
    if ('said' in line) out.said[line.said] = day
    else if (day !== null && k > 0) out.turns.set(line.turn, day)
  })
  return out
}

/**
 * Whether this session's lines (the turns with Sophia, today's) need «Today» above them: the discussion before them
 * ends on another day. With no discussion, nothing is above them to tell apart.
 */
export function todayAfter(lastAt: string | undefined, now: number): boolean {
  if (lastAt === undefined) return false
  const last = new Date(lastAt)
  return !Number.isNaN(last.getTime()) && last.toDateString() !== new Date(now).toDateString()
}

/** A line of the discussion as the grouping reads it: a message (with its author) or a withdrawn place. */
interface Said {
  type: 'entry' | 'withdrawn'
  actorId: string
  createdAt: string
}

/**
 * For each line, whether it goes on the one before (chat-pace.md): the same author's message, said in the same minute,
 * with nothing between (no day line, no withdrawn place, no reply's quote, no gap). It then shows no name or time of its
 * own: the line above says them. A time that isn't one never groups.
 */
export function goesOn(lines: readonly Said[], days: readonly (string | null)[], apart: (i: number) => boolean) {
  return lines.map((line, i) => {
    const before = lines[i - 1]
    if (!before || line.type !== 'entry' || before.type !== 'entry' || days[i] || apart(i)) return false
    if (line.actorId !== before.actorId) return false
    const [a, b] = [new Date(before.createdAt), new Date(line.createdAt)]
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return false
    return Math.floor(a.getTime() / 60_000) === Math.floor(b.getTime() / 60_000)
  })
}
