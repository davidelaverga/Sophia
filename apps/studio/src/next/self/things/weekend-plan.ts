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

export const clock = (hour: number): string => `${String(Math.floor(hour))}:${hour % 1 === 0 ? '00' : '30'}`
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

function refused({ days, blocks }: Plan, b: Block, { day, from }: Move): Refused | null {
  const [there, back] = [blocks.find((x) => x.way === 'there'), blocks.find((x) => x.way === 'back')]
  if (b.kind === 'train')
    return no(
      `The train leaves at ${clock(b.from)}`,
      b.sure
        ? 'It’s the time in the timetable, so it can’t be moved here.'
        : 'That time isn’t checked yet. Ask again before you move it.',
    )
  if (b.opens && (day !== b.opens.day || from + b.len > b.opens.until))
    return no(
      `${b.name} can’t go there`,
      `It’s only open on ${dayName(days, b.opens.day)}, until ${clock(b.opens.until)}. ${LEFT}`,
    )
  if (day === there?.day && from < there.from + there.len)
    return no('You aren’t there yet at that time', `The train gets in at ${clock(there.from + there.len)}. ${LEFT}`)
  if (day === back?.day && from + b.len > back.from)
    return no('You’d be on the train home', `It leaves on ${dayName(days, back.day)} at ${clock(back.from)}. ${LEFT}`)
  return null
}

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
    moved.set(x.id, end)
    end += x.len
  }
  return end > plan.hours.to
    ? no('It doesn’t fit there', `${dayName(plan.days, to.day)} would go on past ${clock(plan.hours.to)}. ${LEFT}`)
    : { no: false, moved }
}
