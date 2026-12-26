// A week of one's own (live-week-rules.ts) on the plan's card (live-plan-card.ts): what has its time, and what found room, which looks
// lighter. By hand and by voice it is moved by the same rules, and what is not in it yet stands above it.
import { make } from '../src/next/self/things/thing.ts'
import type { Block, Fits, Move, Refused } from '../src/next/self/things/weekend-plan.ts'
import type { WeekendContent } from '../src/next/self/things/weekend.ts'
import type { Space } from '../src/next/self/types.ts'
import type { Entry, Part, PlanBlock, Planned, Put, Room, WeekIs, WeekState } from './live-ask.ts'
import { LivePlan } from './live-plan-card.ts'
import { clock, EMPTY, entryOf, laid, moved } from './live-week-rules.ts'

const NONE: WeekIs = { parts: [], open: [] }
const NO_WEATHER = { says: '', isForecast: false, source: '' }
const WAY = { train: 'Train', car: 'Drive', plane: 'Flight', ferry: 'Ferry', bus: 'Bus', none: 'Way', unknown: 'Way' }
const first = (name: string): string => name.split(' ')[0] ?? name
const short = (day: string): string => day.replace(/^(\p{L}{3})\p{L}*/u, '$1')
/** «Monday, Wednesday and Friday». */
export const and = (some: readonly string[]): string =>
  some.length < 2 ? (some[0] ?? '') : `${some.slice(0, -1).join(', ')} and ${some.at(-1) ?? ''}`
/** Days that follow each other are said as from the first to the last. */
function daysSaid(on: readonly number[], names: readonly string[]): string {
  const is = [...new Set(on)].toSorted((a, b) => a - b)
  const isRow = is.length > 2 && is.every((day, i) => i === 0 || day === (is[i - 1] ?? 0) + 1)
  const name = (day: number | undefined) => first(names[day ?? 0] ?? '')
  return isRow ? `${name(is[0])} to ${name(is.at(-1))}` : and(is.map(name))
}
const nameOf = (e: Entry, { is }: Part): string => {
  if (is === 'there') return `${WAY[e.by]} there`
  return is === 'back' ? `${WAY[e.by]} back` : e.name
}
function stateOf(e: Entry, { id, is }: Part, { put }: WeekState): PlanBlock['state'] {
  if (is === 'there' || is === 'back') return ['car', 'none', 'unknown'].includes(e.by) ? 'own' : 'simulated'
  return is === 'set' || id in put || (is === 'outing' && (e.from !== null || `${e.id}-main` in put)) ? 'said' : 'own'
}

export class LiveWeek extends LivePlan {
  get state(): WeekState {
    return this.is.own?.state ?? EMPTY
  }
  get laidOut(): WeekIs {
    return this.is.own?.is ?? NONE
  }
  get names(): readonly string[] {
    return this.is.days.map(({ name }) => name)
  }
  entry(id: string): Entry | undefined {
    return this.state.entries.find((e) => e.id === entryOf(id))
  }
  /** Seven of them are narrow: «Mon 28». */
  protected override lays(is: Pick<WeekendContent, 'days' | 'hours' | 'blocks'>): void {
    super.lays({ ...is, days: is.days.length > 4 ? is.days.map(short) : is.days })
  }
  /** Everything where it belongs now; what found room before stays there, as far as it can. */
  fills(state: WeekState, days: Planned['days'] = this.is.days): void {
    const today = new Date().toLocaleDateString('en-CA')
    const over = days.filter(({ date }) => date < today).length
    const was = days[0]?.date === this.is.days[0]?.date ? this.laidOut.parts : []
    const is = laid(state, days.length, Math.min(over, days.length - 1), was)
    const blocks = is.parts.flatMap((p): PlanBlock[] => {
      const e = state.entries.find(({ id }) => id === p.entry)
      if (!e) return []
      return [
        {
          id: p.id,
          name: nameOf(e, p),
          note: p.is === 'outing' ? (e.what ?? '') : '',
          kind: p.is === 'there' || p.is === 'back' ? p.is : 'thing',
          by: e.by === 'unknown' || p.is === 'outing' ? 'none' : e.by,
          look: e.look,
          day: p.day,
          from: p.from,
          len: p.len,
          place: null,
          state: stateOf(e, p, state),
          open: null,
          source: p.is === 'outing' ? (e.source ?? '') : '',
        },
      ]
    })
    const out = state.entries.find(({ weather }) => weather !== undefined && weather.says !== '')
    const on = is.parts.find((p) => p.entry === out?.id)?.day
    const weather = out?.weather
      ? { ...out.weather, says: `${on === undefined ? '' : `${first(days[on]?.name ?? '')}: `}${out.weather.says}` }
      : NO_WEATHER
    this.becomes({
      title: days.length > 1 ? 'Your week' : 'Your day',
      why: '',
      days,
      hours: {
        from: Math.max(0, Math.floor(Math.min(8, ...blocks.map(({ from }) => from)))),
        to: Math.min(24, Math.ceil(Math.max(21, ...blocks.map(({ from, len }) => from + len)))),
      },
      blocks,
      found: { place: '', why: '', weather, places: [], days },
      own: { state, is },
    })
  }
  override place(): void {
    super.place()
    // A working day is the ground the rest stands on.
    for (const { id, len } of this.blocks) this.blockEl(id)?.toggleAttribute('data-long', len >= 4 && !this.isAway(id))
    const own = new Set(
      (this.is as Planned | undefined)?.blocks.filter(({ state }) => state === 'own').map(({ id }) => id),
    )
    for (const { id } of this.blocks) this.blockEl(id)?.toggleAttribute('data-mine', own.has(id))
  }

  private isAway(id: string): boolean {
    return this.entry(id)?.kind === 'outing'
  }

  /* ── Moved ── */
  private to(id: string, { day, from }: Pick<Put, 'day' | 'from'>, len?: number) {
    const b = this.one(id)
    return moved(this.state, this.laidOut, id, { day, from, len: len ?? b?.len ?? 1 })
  }
  private no(id: string, other: Part | null): Refused {
    const why = other
      ? `${this.nameOf(other.id)} is there, from ${clock(other.from)} to ${clock(other.from + other.len)}.`
      : 'The day isn’t long enough for it there.'
    return { no: true, says: `${this.nameOf(id)} can’t go there`, why: `${why} I left it where it was.` }
  }
  nameOf(id: string): string {
    return this.is.blocks.find((b) => b.id === id)?.name ?? this.entry(id)?.name ?? ''
  }
  protected override fit(to: Move): Fits | Refused {
    const is = this.to(to.id, to)
    return 'week' in is ? { no: false, moved: new Map() } : this.no(to.id, is.with)
  }
  override drop(id: string, day: number, from: number): void {
    const b = this.one(id)
    const to = { day: Math.max(0, Math.min(this.is.days.length - 1, day)), from }
    if (!b || (to.day === b.day && to.from === b.from)) return this.place()
    const is = this.to(id, to)
    if (!('week' in is)) {
      const { says, why } = this.no(id, is.with)
      this.place()
      return this.space.cant(says, why)
    }
    const [name, before] = [this.nameOf(id), this.said]
    this.fills(is.week)
    this.allArrive()
    this.keep('you', `You moved ${name.charAt(0).toLowerCase()}${name.slice(1)}`)
    const others = this.since(before, entryOf(id))
    this.space.changed(this, `${name}: ${first(this.names[to.day] ?? '')}, ${clock(to.from)}`, others.join(' '))
  }

  /* ── In words ── */
  /** Each thing once, with all its times: «Work: Monday to Friday, 9:00 to 18:00». */
  get said(): ReadonlyMap<string, string> {
    const { entries } = this.state
    const { parts } = this.laidOut
    return new Map(
      entries.flatMap((e): [string, string][] => {
        const its = parts.filter((p) => p.entry === e.id && !p.id.includes('~') && (p.is === 'set' || p.is === 'room'))
        const main = parts.filter((p) => p.entry === e.id && p.is === 'outing')
        const times = Map.groupBy([...its, ...main], ({ id, from, len }) => {
          const isCut = parts.some((p) => p.id.startsWith(`${id}~`))
          return isCut && e.from !== null
            ? `${clock(e.from)} to ${clock(e.from + e.len)}`
            : `${clock(from)} to ${clock(from + len)}`
        })
        if (times.size === 0) return []
        const on = [...times].map(
          ([time, some]) =>
            `${daysSaid(
              some.map(({ day }) => day),
              this.names,
            )}, ${time}`,
        )
        const ways = parts.filter((p) => p.entry === e.id && (p.is === 'there' || p.is === 'back'))
        const [there, back] = [ways.find((p) => p.is === 'there'), ways.find((p) => p.is === 'back')]
        const leave =
          there && back ? `, leaving at ${clock(there.from)} and home at ${clock(back.from + back.len)}` : ''
        return [[e.id, `${e.name}: ${on.join('; ')}${leave}.`]]
      }),
    )
  }
  /** What is new or stands elsewhere since. */
  since(before: ReadonlyMap<string, string>, but = ''): string[] {
    return [...this.said].filter(([id, says]) => id !== but && before.get(id) !== says).map(([, says]) => says)
  }
  /** Why one is not in it. */
  whyNot(is: Room): string {
    const e = this.entry(is.entry)
    const day = (i: number | undefined) => first(this.names[i ?? -1] ?? '')
    if (!e) return ''
    if (is.why === 'named') return `${e.name}: no day yet.`
    if (is.why === 'hour') return `${[e.name, day(is.day)].filter(Boolean).join(' on ')}: no time yet.`
    const { at, with: other } = is
    if (at && other)
      return `${e.name} on ${day(at.day)} at ${clock(at.from)}: ${this.nameOf(other.id)} is there from ${clock(other.from)} to ${clock(other.from + other.len)}.`
    const some = e.times > 1 ? `${String(is.many)} of ${String(e.times)} times ${e.name.toLowerCase()}` : e.name
    const hours = [e.earliest, e.latest].flatMap((hour) => (hour === null ? [] : [clock(hour)]))
    return `${some}: no room${hours.length === 2 ? ` between ${hours.join(' and ')}` : ''}.`
  }
  protected override besides(): readonly (Node | string)[] {
    const { open } = this.laidOut
    const mine = this.is.blocks.some(({ state, kind }) => state === 'own' && kind === 'thing')
    return [
      ...(open.length > 0 ? [make('b', {}, 'Not in it yet: '), open.map((is) => this.whyNot(is)).join(' '), ' '] : []),
      ...(mine ? ['Outlined is where I found room.'] : []),
    ]
  }
  protected override whenOf({ from, len, kind, sure }: Readonly<Block>): string {
    const time = `${clock(from)}–${clock(from + len)}`
    return kind === 'train' && !sure ? `${time}, simulated` : time
  }
  protected override saysOf(b: PlanBlock): string {
    if (b.kind !== 'thing')
      return b.state === 'simulated'
        ? 'This time is simulated, not looked up.'
        : 'It goes along with where you’re going.'
    if (b.state === 'said') return b.id in this.state.put ? 'You put it there.' : 'You gave this time.'
    return b.note === '' ? 'I found room here. Drag it, or tell me when you’d rather.' : 'I chose the time.'
  }
  override get inWords(): string {
    const { open } = this.laidOut
    const not = open.length > 0 ? `\nNot in it yet: ${open.map((is) => this.whyNot(is)).join(' ')}` : ''
    return this.is.blocks.length === 0 && not === '' ? 'Nothing is in it yet.' : `${super.inWords}${not}`
  }
}
export const opensWeek = (space: Space, id: string, days: Planned['days']): LiveWeek => {
  const trip = {
    kind: 'week' as const,
    where: '',
    isPlace: false,
    start: '',
    days: days.length,
    from: '',
    party: '',
    wishes: [],
  }
  const week = new LiveWeek(space, id, trip, days)
  week.el.classList.add('live-week')
  week.fills(EMPTY)
  return week
}
