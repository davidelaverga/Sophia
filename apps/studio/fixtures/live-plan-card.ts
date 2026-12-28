// A weekend that was really planned (live/plan.mjs), on Luis's own card of one (things/weekend.ts): it can become another, says of each part
// how sure it is and what that comes from, and is moved by her under the same rules as by hand.
import { cant } from '../src/next/self/acts.ts'
import { now } from '../src/next/self/store.ts'
import { make, saveFile } from '../src/next/self/things/thing.ts'
import { clock, dayName, fits, type Block, type Fits, type Refused } from '../src/next/self/things/weekend-plan.ts'
import { Weekend, type BlockContent, type Spot, type WeekendContent } from '../src/next/self/things/weekend.ts'
import type { Space, Who } from '../src/next/self/types.ts'
import { ask, whyOf, type PlanBlock, type Planned, type Trip } from './live-ask.ts'
import { legsOf, planWithLegs } from './live-legs.ts'

const TINT: Partial<Record<PlanBlock['look'], 'mint' | 'cream'>> = { out: 'mint', see: 'cream' }
/** Lower than so many hours, its hour and its name share one line. */
const LOW = 1.25
const TOLD = 'Tell me when it really goes, and I’ll plan around it.'
/** What begins after midnight is of the evening before, and that is said. */
export const after = ({ from }: Pick<Block, 'from'>): string =>
  from >= 30 ? ' the next day' : from >= 24 ? ' after midnight' : ''
/** How each way is said. */
const GOES = {
  none: { leaves: 'You leave', arrives: 'You get there', why: TOLD },
  car: { leaves: 'You leave', arrives: 'You get there', why: 'Tell me when you want to leave instead.' },
  train: { leaves: 'The train leaves', arrives: 'The train gets in' },
  plane: { leaves: 'Your flight leaves', arrives: 'Your flight gets in' },
  ferry: { leaves: 'The ferry leaves', arrives: 'The ferry gets in' },
  bus: { leaves: 'The bus leaves', arrives: 'The bus gets in' },
}
const whyNot = ({ by, state }: PlanBlock) =>
  state === 'simulated'
    ? `That time is simulated. ${TOLD}`
    : 'why' in GOES[by]
      ? undefined
      : 'That’s when it goes, so the rest is planned around it.'

const isWay = ({ kind }: PlanBlock) => kind === 'there' || kind === 'back'
function contentOf(b: PlanBlock): BlockContent {
  const tint = TINT[b.look]
  return {
    id: b.id,
    day: b.day,
    from: b.from,
    len: b.len,
    name: b.name,
    ...(b.note !== '' && b.len >= 2 && { note: b.note }),
    ...(tint && { tint }),
    ...(isWay(b) && {
      kind: 'train' as const,
      way: b.kind === 'there' ? ('there' as const) : ('back' as const),
      goes: { ...GOES[b.by], ...(whyNot(b) && { why: whyNot(b) }) },
    }),
    ...(b.kind === 'free' && { kind: 'free' as const }),
    open: b.open,
    sure: b.state !== 'simulated' && b.state !== 'unsure',
  }
}
interface Kept extends Spot {
  plan: Planned
}
const NOTHING: Spot = { id: '', day: 0, from: 0, sure: true }
const isKept = (spot: Spot): spot is Kept => 'plan' in spot
/** The plan that a version of a card has in it. */
export const planIn = ([first]: readonly Spot[]): Planned | null => (first && isKept(first) ? first.plan : null)

export const link = (url: string): HTMLElement =>
  make('a', { href: url, target: '_blank', rel: 'noreferrer noopener' }, new URL(url).hostname.replace(/^www\./u, ''))
const month = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const daysAre = (days: Planned['days']): string => {
  const [first, last] = [days[0], days.at(-1)]
  if (!first || !last) return ''
  if (first === last) return `${first.name} ${month(first.date)}`
  const from =
    month(first.date) === month(last.date) ? first.name : `${first.name} ${month(first.date).split(' ')[0] ?? ''}`
  return `${from} to ${last.name} ${month(last.date)}`
}
const EMPTY = { weather: { says: '', isForecast: false, source: '' }, places: [], why: '' }
/** «open 10:00 to 22:00», on that day, where that was looked up. */
export function openOn({ open, day }: Pick<PlanBlock, 'open' | 'day'>): string {
  const its = (open ?? []).filter((one) => one.day === day)
  if (its.length === 0 || its.some(({ from, until }) => until - from >= 24)) return ''
  return `open ${its.map(({ from, until }) => `${clock(from)} to ${clock(until)}`).join(' and ')}`
}

/** How a week of one's own is laid out: every hour has to be seen, and nobody has to look for the evening. */
const WEEK = { wide: 1000, tall: () => Math.round(Math.max(28, Math.min(44, (window.innerHeight - 415) / 16.5))) }
export class LivePlan extends Weekend {
  /** Everything known of it, as it was last given; where each part stands now is on the card. */
  protected is: Planned
  private readonly heading: HTMLElement | null
  private readonly notes = make('p', { class: 'live-plan-notes' })
  private readonly finds = make('ul', { class: 'live-plan-finds', 'aria-label': 'Found so far' })
  private readonly foot = make('div', { class: 'live-plan-about', role: 'status' })
  protected readonly keeps = make('button', { type: 'button', class: 'live-plan-calendar' }, 'Save as a calendar file')
  /** What there is to do with it in their Google Calendar (live-google.ts). */
  readonly google = make('div', { class: 'live-plan-google' })
  private picked: string | null = null
  trip: Trip

  constructor(space: Space, id: string, trip: Trip, days: Planned['days'], wide?: number) {
    const plan: Planned = {
      title: 'A plan',
      why: '',
      days,
      hours: { from: 9, to: 22 },
      blocks: [],
      found: { place: trip.where, days, ...EMPTY },
    }
    const content: WeekendContent = {
      id,
      name: plan.title,
      file: 'A plan.ics',
      of: [trip.where, trip.party, daysAre(days)].filter(Boolean).join(', '),
      days: days.map(({ name }) => name),
      hours: plan.hours,
      blocks: [],
      ...(trip.kind === 'week' && { tall: WEEK.tall(), wide: WEEK.wide }),
      ...(wide !== undefined && { wide }),
    }
    super(space, content)
    this.is = plan
    this.trip = trip
    this.heading = this.el.querySelector('h2')
    this.el.classList.add('live-plan')
    this.el.querySelector('.self-sub')?.after(this.notes, this.finds)
    this.keeps.addEventListener('click', () => this.toCalendar())
    this.el
      .querySelector('.self-in')
      ?.append(make('div', { class: 'live-plan-foot' }, this.foot, this.keeps), this.google)
    this.el.addEventListener('focusin', (e) => {
      const part = e.target instanceof Element ? e.target.closest<HTMLElement>('.self-block') : null
      if (part?.dataset['b'] !== undefined) this.picks(part.dataset['b'])
    })
    this.tellsOf()
  }

  /* ── What it is ── */
  /** All of it, with each part where it stands now. */
  get whole(): Planned {
    const at = new Map(this.blocks.map((b) => [b.id, b]))
    const blocks = this.is.blocks.flatMap((b) => {
      const is = at.get(b.id)
      return is ? [{ ...b, day: is.day, from: is.from, len: is.len }] : []
    })
    return { ...this.is, blocks: blocks.toSorted((a, b) => a.day - b.day || a.from - b.from) }
  }
  /** It becomes that; what is new in it is not seen yet. */
  becomes(plan: Planned): void {
    this.is = plan
    this.name = plan.title
    this.file = `${plan.title.replaceAll(/[^\p{L}\p{N} ]/gu, '')}.ics`
    this.el.setAttribute('aria-label', plan.title)
    if (this.heading) this.heading.textContent = plan.title
    this.finds.replaceChildren()
    this.lays({ days: plan.days.map(({ name }) => name), hours: plan.hours, blocks: plan.blocks.map(contentOf) })
    if (this.picked !== null && !plan.blocks.some(({ id }) => id === this.picked)) this.picked = null
    this.tellsOf()
    this.space.sized()
  }
  findsOne(name: string): void {
    if ([...this.finds.children].some((one) => one.textContent === name)) return
    this.finds.append(make('li', {}, name))
    this.space.sized()
  }
  /** What is said of all of it: where, who, when, the weather, and what is not certain. */
  protected tellsOf(): void {
    const { found, blocks, days } = this.is
    const sub = this.el.querySelector('.self-sub')
    if (sub) sub.textContent = [found.place, this.trip.party, daysAre(this.daysSeen(days))].filter(Boolean).join(', ')
    const some = [...this.weatherSaid()]
    if (blocks.some(({ state }) => state === 'simulated'))
      some.push(make('b', {}, 'Travel times are simulated, not looked up.'))
    this.notes.replaceChildren(...some, ...this.besides())
    this.about()
  }
  protected weatherSaid(): readonly (Node | string)[] {
    const { says, isForecast, source } = this.is.found.weather
    if (says === '') return []
    return [`${isForecast ? 'Forecast' : 'Weather'}: ${says} `, ...(source === '' ? [] : [link(source), ' '])]
  }
  protected daysSeen(days: Planned['days']): Planned['days'] {
    return days
  }
  /** What the press at its foot does. */
  protected toCalendar(): void {
    this.save()
  }
  /** As it goes out of here: in a mail, a letter or a file. */
  get given(): Planned {
    return planWithLegs(this.whole)
  }
  /** What else there is to say of it. */
  protected besides(): readonly (Node | string)[] {
    return []
  }
  protected get hint(): string {
    return 'Press anything to see where it’s from.'
  }
  private about(): void {
    const b = this.whole.blocks.find(({ id }) => id === this.picked)
    if (!b) {
      this.foot.textContent = this.is.blocks.length > 0 ? this.hint : ''
      return
    }
    const place = this.is.found.places.find(({ id }) => id === b.place)
    const open = (b.open ?? []).filter(({ day }) => day === b.day)
    const isAlways = open.some(({ from, until }) => until - from >= 24)
    const hours = isAlways
      ? 'always open'
      : open.map(({ from, until }) => `${clock(from)} to ${clock(until)}`).join(' and ')
    const says = this.saysOf(b, isAlways, hours)
    const more = [place?.what, b.note].filter(Boolean).join(' ')
    this.foot.replaceChildren(
      make('b', {}, b.name),
      ` ${says} ${more} `,
      ...(b.source === '' ? [] : [link(b.source)]),
      ...this.more(b),
    )
  }
  /** What else there is of one of it. */
  protected more(_b: PlanBlock): readonly (Node | string)[] {
    return []
  }
  /** How sure one of it is, and why. */
  protected saysOf(b: PlanBlock, isAlways: boolean, hours: string): string {
    return {
      simulated: `This time is simulated. ${TOLD}`,
      said: 'You gave this time.',
      own: b.kind === 'free' ? '' : 'My own idea: there’s nothing to check.',
      checked: isAlways
        ? 'Always open.'
        : `Open on ${dayName(
            this.is.days.map(({ name }) => name),
            b.day,
          )} ${hours}.`,
      unsure: 'I didn’t find when it’s open. Check before you go.',
      looked: 'Looked up, as it goes that day.',
    }[b.state]
  }
  protected picks(id: string): void {
    this.picked = id
    this.about()
  }
  /** The one they have pressed last: "this" is that one. */
  get pressed(): string | null {
    return this.picked
  }
  protected override whenOf(b: Readonly<Block>): string {
    const time = `${clock(b.from)} to ${clock(b.from + b.len)}`
    // Asked for before this one is made up as well.
    return b.sure ? time : b.kind === 'train' ? `${time}, simulated` : `${time}, not checked`
  }
  override place(): void {
    super.place()
    // Too low for two lines: its name and its hour are in one.
    for (const { id, len } of this.blocks) this.blockEl(id)?.toggleAttribute('data-short', len < 1.5)
    for (const { id, len, from, sure } of this.blocks) if (len < 1.5 && sure) this.says(id, clock(from))
    const all = new Map((this.is as Planned | undefined)?.blocks.map((b) => [b.id, b]))
    for (const { id, from, len } of this.blocks) {
      const is = all.get(id)
      if (is) this.putsLegs({ ...is, from, len })
    }
  }
  /** Where a way is drawn as long as it takes, it is what it is made of: the drive, the stop, the drive on. */
  protected get drawsStops(): boolean {
    return true
  }
  /** Each part of it is a block to look at, and all of them are still one to move. */
  private putsLegs(whole: PlanBlock): void {
    const el = this.blockEl(whole.id)
    if (!el || !this.drawsStops) return
    for (const one of el.querySelectorAll('.live-leg')) one.remove()
    const legs = legsOf(whole)
    el.toggleAttribute('data-legs', legs.length > 1)
    if (legs.length < 2) return
    for (const { leg, b } of legs) {
      const [begins, ends] = [clock(b.from), clock(b.from + b.len)]
      const is = make(
        'span',
        {
          class: 'live-leg',
          title: `${b.name}, ${begins} to ${ends}`,
          'data-stop': leg.startsWith('stop'),
          'data-low': b.len < LOW,
        },
        make('b', {}, b.name),
        make('i', {}, b.len < LOW ? begins : `${begins}–${ends}`),
      )
      is.style.top = `${String(((b.from - whole.from) / whole.len) * 100)}%`
      is.style.height = `calc(${String((b.len / whole.len) * 100)}% - 2px)`
      el.append(is)
    }
  }
  /** In a talk she nearly always speaks: that alone keeps nobody's hand off it. */
  protected override get mayMove(): boolean {
    return super.mayMove || (now().her?.is === 'speak' && this.isLast)
  }
  override get how(): string | null {
    return this.isLast && !this.compares ? 'Drag anything to move it, or tell me.' : null
  }

  /* ── Moved by her, as by hand ── */
  /** Where nobody named the hour, the nearest one at which nothing else has to move, if there is one that day. */
  near(id: string, to: { day: number; from: number; len: number }): number {
    const { plan } = this
    const blocks = plan.blocks.map((b) => (b.id === id ? { ...b, len: to.len } : b))
    const costs = (from: number): number => {
      const is = fits({ ...plan, blocks }, { id, day: to.day, from })
      return is.no ? Infinity : is.moved.size * 100
    }
    const steps = Array.from({ length: 25 }, (_, i) => to.from + (i - 12) / 4).filter(
      (from) => from >= plan.hours.from && from + to.len <= plan.hours.to,
    )
    const best = steps
      .map((from) => ({ from, cost: costs(from) + Math.abs(from - to.from) }))
      .toSorted((a, b) => a.cost - b.cost)[0]
    return best && best.cost < Infinity ? best.from : to.from
  }
  /** Free time is what is left: where something stands in it now, only its longest stretch is still free. */
  private tidies(): void {
    const is = this.whole
    const blocks = is.blocks.flatMap((b) => {
      if (b.kind !== 'free') return [b]
      const its = is.blocks.filter(
        (o) => o.kind !== 'free' && o.day === b.day && o.from < b.from + b.len && o.from + o.len > b.from,
      )
      if (its.length === 0) return [b]
      const edges = [b.from, ...its.flatMap((o) => [o.from, o.from + o.len]), b.from + b.len]
      const gaps: { from: number; len: number }[] = []
      for (let i = 0; i < edges.length; i += 2)
        gaps.push({ from: edges[i] ?? 0, len: (edges[i + 1] ?? 0) - (edges[i] ?? 0) })
      const [longest] = gaps.toSorted((x, y) => y.len - x.len)
      return longest && longest.len >= 1 ? [{ ...b, ...longest }] : []
    })
    if (blocks.length !== is.blocks.length || blocks.some((b, i) => b !== is.blocks[i])) this.becomes({ ...is, blocks })
  }
  /** Another time, day or length for one part; what had to make way goes along, or it stays and why. */
  putsAt(id: string, to: { day: number; from: number; len: number }): Refused | (Fits & { said: string }) {
    const { plan } = this
    const blocks = plan.blocks.map((b) => (b.id === id ? { ...b, len: to.len } : b))
    const is = fits({ ...plan, blocks }, { id, day: to.day, from: to.from })
    if (is.no) return is
    const names = this.is.days.map(({ name }) => name)
    const moved = this.whole
    this.becomes({
      ...moved,
      blocks: moved.blocks.map((b) => (b.id === id ? { ...b, ...to } : { ...b, from: is.moved.get(b.id) ?? b.from })),
    })
    const name = (one: string) => this.is.blocks.find((b) => b.id === one)?.name ?? ''
    const rest = [...is.moved].map(([one, from]) => `${name(one)} is now at ${clock(from)}.`)
    const said = [`${name(id)}: ${dayName(names, to.day)}, ${clock(to.from)} to ${clock(to.from + to.len)}.`, ...rest]
    return { ...is, said: said.join(' ') }
  }
  /** A way really goes then, as they said; false where the rest of the day no longer goes with it. */
  goes(
    id: string,
    to: { day: number; from: number; len: number },
    how: Partial<Pick<PlanBlock, 'state' | 'train' | 'note'>> = {},
  ): boolean {
    const is = this.whole
    const way = is.blocks.find((b) => b.id === id)
    if (!way) return false
    const end = to.from + to.len
    const clashes = is.blocks.some((b) => {
      if (b.id === id || b.kind === 'free') return false
      if (way.kind === 'there') return b.day < to.day || (b.day === to.day && b.from < end)
      return b.day > to.day || (b.day === to.day && b.from + b.len > to.from)
    })
    if (clashes) return false
    this.becomes({
      ...is,
      blocks: is.blocks.map((b) => (b.id === id ? { ...b, ...to, state: 'said' as const, ...how } : b)),
    })
    return true
  }
  takesOut(id: string): string | null {
    const is = this.whole
    const one = is.blocks.find((b) => b.id === id)
    if (!one || is.blocks.length < 2) return null
    this.becomes({ ...is, blocks: is.blocks.filter((b) => b !== one) })
    return one.name
  }
  override keep(by: Who, what: string): void {
    this.tidies()
    super.keep(by, what)
    this.about()
  }

  /** What was only noted, or read from elsewhere, is no version of its own, and is there when the last one is looked at again. */
  holds(): void {
    const last = this.versions.at(-1)
    if (last && this.isLast) Object.assign(last, { is: this.snapshot() })
  }

  /* ── Its versions: each has all of it ── */
  protected override snapshot(): readonly Kept[] {
    const plan = this.whole
    // One without a name, for where there is nothing in it yet.
    return [NOTHING, ...this.blocks].map(({ id, day, from, sure }) => ({ id, day, from, sure, plan }))
  }
  protected override puts(is: readonly Spot[]): void {
    const plan = planIn(is)
    if (plan) {
      this.becomes(plan)
      this.allArrive()
    }
    super.puts(is)
  }

  /* ── Taken out of here ── */
  /** As plain text, as she and any model has it before them. */
  get inWords(): string {
    const { days, blocks } = this.whole
    const how = {
      simulated: ' (time simulated)',
      unsure: ' (hours not checked)',
      said: ' (they gave this time)',
      own: '',
      checked: '',
      looked: '',
    }
    return days
      .flatMap((_, i) => {
        const its = blocks.filter((b) => b.day === i)
        const name = this.dayInWords(i, its.length > 0)
        const hours = (b: PlanBlock) => (openOn(b) === '' ? '' : ` (${openOn(b)} that day)`)
        const says = its.map((b) => `${this.whenInWords(b)} ${b.name}${how[b.state]}${hours(b)}`).join(', ')
        return name === null ? [] : [`${name}: ${says || 'nothing'}`]
      })
      .join('\n')
  }
  protected whenInWords(b: PlanBlock): string {
    return b.allDay ? 'all day' : `${clock(b.from)} to ${clock(b.from + b.len)}${after(b)}`
  }
  /** What a day is called there, or nothing where it isn't told of. */
  protected dayInWords(day: number, _hasAny: boolean): string | null {
    return this.is.days[day]?.name ?? null
  }
  protected override text(): string {
    return `${this.name}\n\n${super.text()}`
  }
  get calendar(): Planned & { id: string; made: string } {
    const when = this.versions[this.at]?.when ?? this.made
    return { ...this.given, id: `${this.id}-${String(this.made.getTime())}`, made: when.toISOString() }
  }
  /** A file that any calendar opens. */
  override save(): void {
    ask('calendar', { plan: this.calendar })
      .then(({ file }) => saveFile(this.file, new Blob([file], { type: 'text/calendar' })))
      .catch((e: unknown) => cant('The calendar file wasn’t made', whyOf(e)))
  }
}
