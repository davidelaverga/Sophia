// A week of one's own (live-week-rules.ts) on the plan's card (live-plan-card.ts), as a calendar is read (live-week-frame.ts): what has its
// time, and what found room, which looks lighter. By hand and by voice it is moved by the same rules, and what is not in it yet stands above it.
import { opens } from '../src/next/self/acts.ts'
import { make } from '../src/next/self/things/thing.ts'
import type { Block, Fits, Move, Refused } from '../src/next/self/things/weekend-plan.ts'
import type { WeekendContent } from '../src/next/self/things/weekend.ts'
import type { Space } from '../src/next/self/types.ts'
import type { LiveTrip } from './live-trip-card.ts'
import type { AllDay, Entry, Part, PlanBlock, Planned, Put, Room, Trip, WeekIs, WeekState } from './live-ask.ts'
import { isGoogles } from './live-google-rules.ts'
import { withLegs } from './live-legs.ts'
import { stopsSaid } from './live-news.ts'
import { WHOLE } from './live-one-view.ts'
import { after, link, LivePlan } from './live-plan-card.ts'
import { dateOf, firstSeen, hourOf, type Around } from './live-week-days.ts'
import { Frame } from './live-week-frame.ts'
import { bare, beside, clock, EMPTY, entryOf, laid, legOf, moved, NIGHT, type Span } from './live-week-rules.ts'

const NONE: WeekIs = { parts: [], open: [], allDay: [] }
const NO_WEATHER = { says: '', isForecast: false, source: '' }
const WAY = { train: 'Train', car: 'Drive', plane: 'Flight', ferry: 'Ferry', bus: 'Bus', none: 'Way', unknown: 'Way' }
const first = (name: string): string => name.split(' ')[0] ?? name
/** «Monday, Wednesday and Friday». */
export const and = (some: readonly string[]): string =>
  some.length < 2 ? (some[0] ?? '') : `${some.slice(0, -1).join(', ')} and ${some.at(-1) ?? ''}`
/** What has no hour is of its day all the same, and stands there as every other part does. */
const partOf = ({ id, entry, day }: AllDay): Part => ({ id, entry, day, from: 0, len: 24, is: 'set' })
/** As low as half an hour, so that its name can be read. */
const LOWEST = 0.5
const nameOf = (e: Entry, { id, is }: Part): string => {
  if (is === 'there') return `${WAY[e.by]} there`
  if (is === 'back') return `${WAY[e.by]} back`
  return (is === 'outing' ? legOf(e, id)?.name : null) ?? e.name
}
function stateOf(e: Entry, { id, is }: Part, { put }: WeekState): PlanBlock['state'] {
  if (is === 'there' || is === 'back') {
    if (e.planned) return 'looked'
    return ['car', 'none', 'unknown'].includes(e.by) ? 'own' : 'simulated'
  }
  return is === 'set' ||
    id in put ||
    (is === 'outing' && (e.isTheirs === true || e.from !== null || `${e.id}-main` in put))
    ? 'said'
    : 'own'
}

/** Seven days are beside each other: only what is needed of an hour. */
const brief = (hour: number): string => clock(hour).replace(/:00$/u, '')
/** What is done there: each thing with its own place and the page it is from, a whole day out with what it is made of. */
function outingOf(e: Entry, id: string): Pick<PlanBlock, 'note' | 'source' | 'by'> {
  const its = legOf(e, id)
  // What one does there is told beside it where it is one whole day; each thing with its own hours says it itself.
  const all = its && its.id !== WHOLE ? '' : (e.steps ?? e.what ?? '')
  return { note: its?.note || all, source: its?.source || (e.source ?? ''), by: 'none' }
}
/** One part of an entry as the frame draws it: a way with its stops, or what is done there. */
function blockOf(e: Entry, p: Part, state: WeekState): PlanBlock {
  const way = p.is === 'there' || p.is === 'back' ? p.is : null
  return {
    id: p.id,
    name: nameOf(e, p),
    note: '',
    kind: way ?? 'thing',
    by: e.by === 'unknown' ? 'none' : e.by,
    look: e.look,
    day: p.day,
    from: p.from,
    len: p.len,
    place: null,
    state: stateOf(e, p, state),
    open: null,
    source: '',
    ...(p.is === 'outing' && outingOf(e, p.id)),
    ...(way && { stops: legOf(e, p.id)?.stops ?? [] }),
  }
}
/** « On the way there: Lunch at Area Conero Ovest from 14:15 to 15:00.» */
const onIt = (e: Entry, at: Part | undefined, to = 'there'): string =>
  at
    ? stopsSaid({ from: at.from, stops: legOf(e, at.id)?.stops ?? [] })
        .map((one) => ` On the way ${to}: ${one}.`)
        .join('')
    : ''
const stopsIn = (e: Entry, there: Part | undefined, back: Part | undefined): string =>
  `${onIt(e, there)}${onIt(e, back, 'home')}`
const isGuessed = (e: Entry, { from }: { from: number }): boolean =>
  e.kind === 'outing' && !e.planned && !e.lenSaid && e.from === from
/** What goes on round something else in it is said as the one it is. */
function timeOf(e: Entry, { id, from, len }: Part, parts: readonly Part[]): string {
  if (isGuessed(e, { from })) return `from ${clock(from)}`
  const isCut = parts.some((p) => p.id.startsWith(`${id}~`))
  return isCut && e.from !== null
    ? `${clock(e.from)} to ${clock(e.from + e.len)}`
    : `${clock(from)} to ${clock(from + len)}${after({ from })}`
}
const thenIn = (e: Entry, p: Part): string =>
  `, then ${nameOf(e, p)}, ${clock(p.from)} to ${clock(p.from + p.len)}${after(p)}`

export class LiveWeek extends LivePlan {
  private readonly frame: Frame
  /** Each day away in it, as it was planned by itself (live-trip.ts). */
  readonly trips = new Map<string, LiveTrip>()
  constructor(space: Space, id: string, trip: Trip, { days, week }: Around) {
    super(space, id, trip, days)
    this.frame = new Frame(this.grid, this.tall, () => this.tellsDays())
    this.el.classList.add('live-week')
    this.el.querySelector('h2')?.after(this.frame.turns)
    this.fills(EMPTY, { days, week })
    this.sees()
  }
  /** The week they mean, among all the days there are. */
  get week(): Span {
    return this.is.own?.week ?? { from: 0, to: this.is.days.length - 1 }
  }
  get today(): number {
    const is = dateOf()
    return this.is.days.findIndex(({ date }) => date === is)
  }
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
  /** A day as it is said: in their week by its name, and any other by its date as well. */
  dayOf(i: number | undefined): string {
    const is = this.is.days[i ?? -1]
    if (i === undefined || !is) return ''
    const isTheirs = i >= this.week.from && i <= this.week.to
    if (i === this.today) return `today, ${is.name}`
    if (i === this.today + 1 && !isTheirs) return `tomorrow, ${is.name}`
    return isTheirs ? first(is.name) : is.name
  }
  /** Days that follow each other are said as from the first to the last. */
  private daysSaid(on: readonly number[]): string {
    const is = [...new Set(on)].toSorted((a, b) => a - b)
    const isRow = is.length > 2 && is.every((day, i) => i === 0 || day === (is[i - 1] ?? 0) + 1)
    return isRow ? `${this.dayOf(is[0])} to ${this.dayOf(is.at(-1))}` : and(is.map((day) => this.dayOf(day)))
  }
  protected override get gap(): number {
    return 0
  }
  /** What has no hour stands in a row of its own. */
  protected override lays(is: Pick<WeekendContent, 'days' | 'hours' | 'blocks'>): void {
    // The first time, there is only the plain sheet of it (thing.ts).
    const all = (this.is as Planned | undefined)?.blocks ?? []
    const allDay = all.filter((b) => b.allDay)
    super.lays({ ...is, blocks: is.blocks.filter(({ id }) => !allDay.some((b) => b.id === id)) })
    const timed = all.filter((b) => !b.allDay)
    ;(this.frame as Frame | undefined)?.fills({
      days: this.is.days,
      to: is.hours.to,
      today: this.today,
      allDay,
      timed,
    })
  }
  override get whole(): Planned {
    const is = super.whole
    const allDay = this.is.blocks.filter((b) => b.allDay)
    return { ...is, blocks: [...allDay, ...is.blocks].toSorted((a, b) => a.day - b.day || a.from - b.from) }
  }
  /** Only their week, and any other day there is something on. */
  override get given(): Planned {
    const { days, blocks, ...is } = this.whole
    const its = days.flatMap((_, i) =>
      (i >= this.week.from && i <= this.week.to) || blocks.some(({ day }) => day === i) ? [i] : [],
    )
    return {
      ...is,
      days: its.flatMap((i) => days[i] ?? []),
      blocks: withLegs(blocks.map((b) => ({ ...b, day: its.indexOf(b.day) }))),
    }
  }
  /** How long it lasts is only her guess, until the day is planned. */
  protected override whenInWords(b: PlanBlock): string {
    const e = this.entry(b.id)
    return e && isGuessed(e, b) ? `from ${clock(b.from)}` : super.whenInWords(b)
  }
  protected override dayInWords(i: number, hasAny: boolean): string | null {
    const isTheirs = i >= this.week.from && i <= this.week.to
    const isNear = i === this.today || i === this.today + 1
    if (!hasAny && !isTheirs && !isNear) return null
    const name = this.is.days[i]?.name ?? ''
    return i === this.today ? `${name} (today)` : i === this.today + 1 ? `${name} (tomorrow)` : name
  }
  protected override daysSeen(days: Planned['days']): Planned['days'] {
    const frame = this.frame as Frame | undefined
    return frame ? days.slice(frame.first, frame.last + 1) : days
  }
  /** The dates of the days that are seen now. */
  get datesSeen(): string[] {
    return this.is.days.slice(this.frame.first, this.frame.last + 1).map(({ date }) => date)
  }
  private tellsDays(): void {
    this.tellsOf()
  }
  /** Their week is what is seen of it, from the morning on. */
  sees(): void {
    const span = firstSeen(this.week, this.today)
    const its = this.is.blocks.filter(({ day, allDay }) => !allDay && day >= span.from && day <= span.to)
    this.frame.opens(span, Math.min(24, ...its.map(({ from }) => from)))
  }
  /** What is new in it is where they look. */
  reveals(ids: readonly string[]): void {
    this.frame.reveals(this.blocks.filter(({ id }) => ids.includes(id)))
  }
  isInSight(id: string): boolean {
    const b = this.one(id)
    return b !== undefined && this.frame.has(b)
  }
  /** It is another week they mean. */
  turnsTo(is: Around): void {
    this.fills(this.state, is)
    this.sees()
  }
  /** Everything where it belongs now; what found room before stays there, as far as it can. */
  fills(state: WeekState, { days, week }: Around = { days: this.is.days, week: this.week }): void {
    const now = new Date()
    const today = days.findIndex(({ date }) => date === dateOf(now))
    const is = laid(state, { week, today, hour: hourOf(now) + 0.5 }, this.laidOut.parts)
    const none = new Set(is.allDay.map(({ id }) => id))
    const blocks = [...is.allDay.map(partOf), ...is.parts].flatMap((p): PlanBlock[] => {
      const e = state.entries.find(({ id }) => id === p.entry)
      if (!e) return []
      return [{ ...blockOf(e, p, state), ...(none.has(p.id) && { allDay: true }) }]
    })
    const out = state.entries.find(({ weather }) => weather !== undefined && weather.says !== '')
    const on = is.parts.find((p) => p.entry === out?.id)?.day
    const weather = out?.weather
      ? { ...out.weather, says: `${on === undefined ? '' : `${this.dayOf(on)}: `}${out.weather.says}` }
      : NO_WEATHER
    this.becomes({
      title: week.to > week.from ? 'Your week' : 'Your day',
      why: '',
      days,
      // The whole day, and as far into the night as something goes on.
      hours: { from: 0, to: Math.ceil(Math.max(24, ...blocks.map(({ from, len }) => from + len))) },
      blocks,
      found: { place: '', why: '', weather, places: [], days },
      own: { state, is, week },
    })
  }
  override place(): void {
    super.place()
    // A working day is the ground the rest stands on.
    for (const { id, len } of this.blocks) this.blockEl(id)?.toggleAttribute('data-long', len >= 4 && !this.isAway(id))
    const own = new Set(
      (this.is as Planned | undefined)?.blocks.filter(({ state }) => state === 'own').map(({ id }) => id),
    )
    const places = beside(this.blocks)
    for (const { id, day, len } of this.blocks) {
      const el = this.blockEl(id)
      const { at, of } = places.get(id) ?? { at: 0, of: 1 }
      if (!el) continue
      el.toggleAttribute('data-mine', own.has(id))
      el.toggleAttribute('data-google', this.onlySeen(id) !== null)
      el.toggleAttribute('data-low', len < 1)
      el.style.height = `${String(Math.max(LOWEST, len) * this.tall - 2)}px`
      const many = String(this.is.days.length * of)
      el.style.left = `calc(${String(day * of + at)} * 100% / ${many} + 1px)`
      el.style.width = `calc(100% / ${many} - 3px)`
    }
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
  /** What stands in their Google Calendar is only looked at here. */
  private onlySeen(id: string): Refused | null {
    const e = this.entry(id)
    if (!e || !isGoogles(e)) return null
    return {
      no: true,
      says: `${e.name} is in your Google Calendar`,
      why: 'I can only look at it here. Change it there, and I’ll read it again.',
    }
  }
  /** Another hour is the trip's own to change, and is only seen here; its way home may also be on the day after. */
  ofTrip(id: string, { day, from }: Pick<Put, 'day' | 'from'>): (() => void) | null {
    const [e, b, trip] = [this.entry(id), this.one(id), this.trips.get(entryOf(id))]
    const leg = e && legOf(e, id)
    if (!leg || !b || !trip) return null
    const since = day - (e.days[0] ?? 0)
    const isSameDay = day === b.day || (leg.is === 'back' && (since === 0 || since === 1))
    return isSameDay ? () => trip.movesTo(leg.id, since * 24 + from) : null
  }
  protected override fit(to: Move): Fits | Refused {
    const no = this.onlySeen(to.id)
    if (no) return no
    if (this.ofTrip(to.id, to)) return { no: false, moved: new Map() }
    const is = this.to(to.id, to)
    return 'week' in is ? { no: false, moved: new Map() } : this.no(to.id, is.with)
  }
  override drop(id: string, day: number, from: number): void {
    const b = this.one(id)
    const to = { day: Math.max(0, Math.min(this.is.days.length - 1, day)), from }
    if (!b || (to.day === b.day && to.from === b.from)) return this.place()
    const moves = this.ofTrip(id, to)
    if (moves) {
      this.place()
      return moves()
    }
    const is = this.to(id, to)
    const no = this.onlySeen(id)
    if (no || !('week' in is)) {
      const { says, why } = no ?? this.no(id, 'with' in is ? is.with : null)
      this.place()
      return this.space.cant(says, why)
    }
    const [name, before] = [this.nameOf(id), this.said]
    this.fills(is.week)
    this.allArrive()
    this.keep('you', `You moved ${name.charAt(0).toLowerCase()}${name.slice(1)}`)
    const others = this.since(before, entryOf(id))
    this.space.changed(this, `${name}: ${this.dayOf(to.day)}, ${clock(to.from)}`, others.join(' '))
  }

  /* ── In words ── */
  /** Each thing once, with all its times: «Work: Monday to Friday, 9:00 to 18:00». */
  get said(): ReadonlyMap<string, string> {
    const { entries } = this.state
    const { parts, allDay } = this.laidOut
    return new Map(
      entries.flatMap((e): [string, string][] => {
        const whole = allDay.filter(({ entry }) => entry === e.id).map(({ day }) => day)
        if (whole.length > 0) return [[e.id, `${e.name}: ${this.daysSaid(whole)}, all day.`]]
        const its = parts.filter((p) => p.entry === e.id && !p.id.includes('~') && (p.is === 'set' || p.is === 'room'))
        const [begins, ...more] = parts.filter((p) => p.entry === e.id && p.is === 'outing')
        const isFirst = (p: Part) => begins !== undefined && bare(p.id) === bare(begins.id)
        const main = begins ? [begins, ...more.filter(isFirst)] : []
        const times = Map.groupBy([...its, ...main], (p) => timeOf(e, p, parts))
        if (times.size === 0) return []
        const on = [...times].map(([time, some]) => `${this.daysSaid(some.map(({ day }) => day))}, ${time}`)
        const ways = parts.filter((p) => p.entry === e.id && (p.is === 'there' || p.is === 'back'))
        const [there, back] = [ways.find((p) => p.is === 'there'), ways.find((p) => p.is === 'back')]
        const name = (begins && legOf(e, begins.id)?.name) ?? e.name
        const others = more.filter((p) => !isFirst(p))
        return [
          [
            e.id,
            `${name}: ${on.join('; ')}${others.map((p) => thenIn(e, p)).join('')}${this.waysSaid(there, back, begins)}.${stopsIn(e, there, back)}`,
          ],
        ]
      }),
    )
  }
  /** «, leaving at 12:45 and home at 23:00», and where they stay the night, on which day. */
  private waysSaid(there: Part | undefined, back: Part | undefined, main: Part | undefined): string {
    if (!there) return ''
    // Whoever is there before it begins is told when.
    const isEarly = main !== undefined && (main.day - there.day) * 24 + main.from - there.from - there.len > 0.01
    const arrives = isEarly ? ` and there at ${clock(there.from + there.len)}` : ''
    const leaves = `, leaving at ${clock(there.from)}${arrives}`
    if (!back) return `${leaves}, with no way home yet`
    const gets = back.from + back.len
    const at = `at ${clock(gets)}`
    if (back.day !== there.day) return `${leaves} and home on ${this.dayOf(back.day)} ${at}`
    return `${leaves} and home ${gets >= NIGHT ? `the next day ${at}` : `${at}${gets > 24 ? ' in the night' : ''}`}`
  }
  /** What is new or stands elsewhere since; what was read from their own calendar is no change of hers. */
  since(before: ReadonlyMap<string, string>, but = ''): string[] {
    const isRead = (id: string) => this.state.entries.some((e) => e.id === id && isGoogles(e))
    return [...this.said]
      .filter(([id, says]) => id !== but && before.get(id) !== says && !isRead(id))
      .map(([, says]) => says)
  }
  /** What is not in it, and what is in it at the same time as something else. */
  get missing(): readonly Room[] {
    return this.laidOut.open.filter(({ why }) => why !== 'both')
  }
  get doubled(): readonly Room[] {
    return this.laidOut.open.filter(({ why }) => why === 'both')
  }
  /** Why one is not in it. */
  whyNot(is: Room): string {
    const e = this.entry(is.entry)
    if (!e) return ''
    if (is.why === 'named') return `${e.name}: no day yet.`
    if (is.why === 'hour') return `${[e.name, this.dayOf(is.day)].filter(Boolean).join(' on ')}: no time yet.`
    const { at, with: other } = is
    if (at && other && is.why === 'both')
      return `${e.name} on ${this.dayOf(at.day)} is at the same time as ${this.nameOf(other.id)}, ${clock(other.from)} to ${clock(other.from + other.len)}.`
    if (at && other)
      return `${e.name} on ${this.dayOf(at.day)} at ${clock(at.from)}: ${this.nameOf(other.id)} is there from ${clock(other.from)} to ${clock(other.from + other.len)}.`
    const some = e.times > 1 ? `${String(is.many)} of ${String(e.times)} times ${e.name.toLowerCase()}` : e.name
    const hours = [e.earliest, e.latest].flatMap((hour) => (hour === null ? [] : [clock(hour)]))
    return `${some}: no room${hours.length === 2 ? ` between ${hours.join(' and ')}` : ''}.`
  }
  protected override besides(): readonly (Node | string)[] {
    const { missing, doubled } = this
    const said = (title: string, some: readonly Room[]) =>
      some.length > 0 ? [make('b', {}, `${title}: `), `${some.map((is) => this.whyNot(is)).join(' ')} `] : []
    return [...said('Not in it yet', missing), ...said('At the same time', doubled)]
  }
  protected override get hint(): string {
    const mine = this.is.blocks.some(({ state, kind }) => state === 'own' && kind === 'thing')
    return `${mine ? 'In violet is where I found room. ' : ''}${super.hint}`
  }
  protected override whenOf({ from, len, kind, sure }: Readonly<Block>): string {
    const time = `${brief(from)}–${brief(from + len)}`
    return kind === 'train' && !sure ? `${time}, simulated` : time
  }
  protected override saysOf(b: PlanBlock): string {
    if (this.onlySeen(b.id)) return 'From your Google Calendar. I only look at it here.'
    if (b.state === 'looked') return 'Looked up for that day.'
    if (b.kind !== 'thing')
      return b.state === 'simulated'
        ? 'This time is simulated, not looked up.'
        : 'It goes along with where you’re going.'
    if (b.state === 'said') return b.id in this.state.put ? 'You put it there.' : 'You gave this time.'
    return b.note === '' ? 'I found room here. Drag it, or tell me when you’d rather.' : 'I chose the time.'
  }
  /** A day away has more to see than has room here. */
  protected override more(b: PlanBlock): readonly (Node | string)[] {
    const [card, { google = '' } = {}] = [this.trips.get(entryOf(b.id)), this.entry(b.id)]
    if (google !== '') return [link(google)]
    if (!card) return []
    const press = make('button', { type: 'button', class: 'live-week-trip' }, 'Show the day')
    press.addEventListener('click', () => opens(card.id))
    return [' ', press]
  }
  override get inWords(): string {
    const { missing, doubled } = this
    const said = (title: string, some: readonly Room[]) =>
      some.length > 0 ? `\n${title}: ${some.map((is) => this.whyNot(is)).join(' ')}` : ''
    const not = `${said('Not in it yet', missing)}${said('At the same time', doubled)}`
    const away = this.state.entries.flatMap(({ name, steps }) => (steps ? [`\n${name}, step by step: ${steps}`] : []))
    return this.is.blocks.length === 0 && not === ''
      ? 'Nothing is in it yet.'
      : `${super.inWords}${away.join('')}${not}`
  }
}
export const opensWeek = (space: Space, id: string, is: Around): LiveWeek => {
  const { from, to } = is.week
  const none = { where: '', isPlace: false, start: '', from: '', party: '', wishes: [] }
  return new LiveWeek(space, id, { kind: 'week', days: to - from + 1, ...none }, is)
}
