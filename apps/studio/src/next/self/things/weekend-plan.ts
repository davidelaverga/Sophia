// The rules of a weekend: what moving one thing does to the rest of its day, or why it can't be. A train leaves when it leaves, one isn't
// anywhere before getting there nor after the train home, and what opens for a while is only then; anything else makes way. Pure.

export interface Block {
  id: string
  /** Which of the days, from the first. */
  day: number
  /** The hour, by halves. */
  from: number
  len: number
  name: string
  kind?: 'train' | 'free' | undefined
  /** For a train: there, or back home. */
  way?: 'there' | 'back' | undefined
  /** For what isn't always open. */
  opens?: { day: number; until: number } | undefined
  /** When it is open on each day, where that is known of more than one: on any other day it is closed. */
  open?: readonly { day: number; from: number; until: number }[] | null | undefined
  /** For a way that is no train: how it is said that it begins and that one is there, and why it can't be moved by hand. */
  goes?: { leaves: string; arrives: string; why?: string | undefined } | undefined
  /** It is done where they set out from, and not where they go to: before the train, or never. */
  home?: boolean | undefined
  /** Its hour was looked up. */
  sure: boolean
}
export interface Hours {
  from: number
  to: number
}
export interface Plan {
  /** Each with its number: «Friday 15». */
  days: readonly string[]
  hours: Hours
  blocks: readonly Block[]
}
export interface Move {
  id: string
  day: number
  from: number
}
/** Where it goes the rest make way: what moved, and to what hour. */
export interface Fits {
  no: false
  moved: ReadonlyMap<string, number>
}
export interface Refused {
  no: true
  says: string
  why: string
}

export const clock = (hour: number): string => {
  const all = Math.round(hour * 60)
  // An evening that goes on after midnight still belongs to its day: 25 is one o'clock.
  return `${String(Math.floor(all / 60) - (all > 1440 ? 24 : 0))}:${String(all % 60).padStart(2, '0')}`
}
export const dayName = (days: readonly string[], day: number): string => days[day]?.split(' ')[0] ?? ''

const LEFT = 'I left it where it was.'
const no = (says: string, why: string): Refused => ({ no: true, says, why })

/** The nearest place there is to where it was let go: within the weekend, and whole within the day. */
export function within({ days, hours }: Pick<Plan, 'days' | 'hours'>, { len }: Pick<Block, 'len'>, to: Move): Move {
  return {
    id: to.id,
    day: Math.max(0, Math.min(days.length - 1, to.day)),
    from: Math.max(hours.from, Math.min(hours.to - len, to.from)),
  }
}

/** When it is open on that day, or else on which. */
function opening(days: readonly string[], open: NonNullable<Block['open']>, day: number): string {
  const hours = (on: number) =>
    open
      .filter((is) => is.day === on)
      .map(({ from, until }) => `${clock(from)} to ${clock(until)}`)
      .join(' and ')
  if (open.some((is) => is.day === day)) return `On ${dayName(days, day)} it’s open ${hours(day)}.`
  const others = [...new Set(open.map((is) => is.day))].map((on) => `${dayName(days, on)} ${hours(on)}`)
  const isClosed = `It’s closed on ${dayName(days, day)}.`
  return others.length > 0 ? `${isClosed} It’s open ${others.join(', ')}.` : isClosed
}

const leaves = (b: Block): Refused =>
  no(
    `${b.goes?.leaves ?? 'The train leaves'} at ${clock(b.from)}`,
    b.goes?.why ??
      (b.sure
        ? 'It’s the time in the timetable, so it can’t be moved here.'
        : 'That time isn’t checked yet. Ask again before you move it.'),
  )
/** It is closed then. */
function closed(days: readonly string[], b: Block, { day, from }: Move): Refused | null {
  if (b.open && !b.open.some((is) => is.day === day && is.from <= from && is.until >= from + b.len))
    return no(`${b.name} can’t go there`, `${opening(days, b.open, day)} ${LEFT}`)
  if (b.opens && (day !== b.opens.day || from + b.len > b.opens.until))
    return no(
      `${b.name} can’t go there`,
      `It’s only open on ${dayName(days, b.opens.day)}, until ${clock(b.opens.until)}. ${LEFT}`,
    )
  return null
}
/** They have left by then. */
function gone({ days, blocks }: Plan, b: Block, { day, from }: Move): Refused | null {
  const there = blocks.find((x) => x.way === 'there')
  if (!there) return null
  return day > there.day || (day === there.day && from + b.len > there.from)
    ? no(
        'You’ll have left by then',
        `${there.goes?.leaves ?? 'The train leaves'} on ${dayName(days, there.day)} at ${clock(there.from)}. ${LEFT}`,
      )
    : null
}
/** One is still on the way there, or on the way home already. */
function away({ days, blocks }: Plan, b: Block, { day, from }: Move): Refused | null {
  const [there, back] = [blocks.find((x) => x.way === 'there'), blocks.find((x) => x.way === 'back')]
  if (there && day === there.day && from < there.from + there.len)
    return no(
      'You aren’t there yet at that time',
      `${there.goes?.arrives ?? 'The train gets in'} at ${clock(there.from + there.len)}. ${LEFT}`,
    )
  if (back && day === back.day && from + b.len > back.from)
    return no(
      back.goes ? 'You’d be on the way home' : 'You’d be on the train home',
      `${back.goes?.leaves ?? 'It leaves'} on ${dayName(days, back.day)} at ${clock(back.from)}. ${LEFT}`,
    )
  return null
}
const refused = (plan: Plan, b: Block, to: Move): Refused | null =>
  b.kind === 'train' ? leaves(b) : (closed(plan.days, b, to) ?? (b.home ? gone : away)(plan, b, to))

/** What a move does to the rest, or why it can't be. */
export function fits(plan: Plan, to: Move): Fits | Refused {
  const b = plan.blocks.find((x) => x.id === to.id)
  if (!b) return { no: false, moved: new Map() }
  const why = refused(plan, b, to)
  if (why) return why
  const moved = new Map<string, number>()
  const rest = plan.blocks
    .filter((x) => x !== b && x.day === to.day && x.kind !== 'free')
    .toSorted((x, y) => x.from - y.from)
  let end = to.from + b.len
  for (const x of rest) {
    if (x.from >= end || x.from + x.len <= to.from) continue
    // A train makes way for nobody: it leaves when it leaves.
    if (x.kind === 'train')
      return no(`${b.name} can’t go there`, `The rest of the day would run into the train at ${clock(x.from)}. ${LEFT}`)
    // What makes way has to be open there as well.
    if (x.open && !x.open.some((is) => is.day === to.day && is.from <= end && is.until >= end + x.len))
      return no(
        `${b.name} can’t go there`,
        `${x.name} would have to make way. ${opening(plan.days, x.open, to.day)} ${LEFT}`,
      )
    moved.set(x.id, end)
    end += x.len
  }
  return end > plan.hours.to
    ? no('It doesn’t fit there', `${dayName(plan.days, to.day)} would go on past ${clock(plan.hours.to)}. ${LEFT}`)
    : { no: false, moved }
}
