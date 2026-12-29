// A day away as one looks at it before one goes: where it is and how one gets there, what else it could have been, what the sky does by the
// hour, and the day itself step by step, each with where it is from. It is a plan like any other (live-plan-card.ts): it has its versions, it
// is told, mailed and put into a calendar the same way, and only looks another way. What it knows was looked up (live/trip.mjs).
import { make } from '../src/next/self/things/thing.ts'
import type { Space, Who } from '../src/next/self/types.ts'
import type { Compared, Connection, PlanBlock, Planned, Sky, Source, Spot, Trip, Wants, Way } from './live-ask.ts'
import { leftOpen, understood } from './live-brief.ts'
import { offersGoogleHere } from './live-connected.ts'
import { legsOf } from './live-legs.ts'
import { stopsSaid, toYou } from './live-news.ts'
import { HOME, WAY, type Done, type OneTrip } from './live-one-trip.ts'
import { planOf } from './live-one-view.ts'
import { hourOf } from './live-sky.ts'
import { LivePlan, link, openOn, planIn } from './live-plan-card.ts'
import { TripMap, type Mark } from './live-trip-map.ts'
import { chooses, comparedInWords, factsOf, isNear, took } from './live-trip-rules.ts'
import { clock } from './live-week-rules.ts'

/** What a press on it does. */
export interface Presses {
  spot: (card: LiveTrip, id: string) => void
  train: (card: LiveTrip, way: PlanBlock, train: Connection) => void
  /** The way there, on a map as large as the page. */
  route: (card: LiveTrip) => void
  /** What it really looks like there. */
  photos: (card: LiveTrip) => void
  /** It goes into their calendar here, or that is opened where it stands there already. */
  calendar: (card: LiveTrip) => void
  /** One part of it dragged to another hour, where it is seen in their week; hours of that day, and after midnight they go on. */
  moves: (card: LiveTrip, id: string, hour: number) => void
  /** Something she understood isn't right. */
  understood: (card: LiveTrip, what: string) => void
}
const at = (looked: string): string => {
  const is = new Date(looked)
  return Number.isNaN(is.getTime()) ? '' : `, looked up at ${clock(is.getHours() + is.getMinutes() / 60)}`
}
const pressOf = (label: string, run: () => void): HTMLElement => {
  const is = make('button', { type: 'button' }, label)
  is.addEventListener('click', run)
  return is
}
const from = ({ name, url }: Source): HTMLElement =>
  make('a', { href: url, target: '_blank', rel: 'noreferrer noopener' }, name)

const DAYTIME = { from: 8, to: 29 }
/** The same in words, with whose forecast it is and since when. */
function skySaid(is: Sky | null, looked: string): string {
  const hours = (is?.hours ?? []).filter(({ hour }) => hour >= DAYTIME.from && hour <= DAYTIME.to && hour % 3 === 0)
  if (!is || hours.length === 0) return 'There is no forecast for that day yet.'
  const each = hours.map(
    ({ hour, sky, temp, wet }) =>
      `${clock(hour)} ${sky}${temp === null ? '' : ` ${String(Math.round(temp))}°`}${wet === null ? '' : `, ${String(wet)}% chance of rain or snow`}`,
  )
  const until = clock((hours.at(-1)?.hour ?? 20) + 1)
  return `The forecast there for that day, by ${is.source.name}${at(looked)}: ${each.join('; ')}. The hours before 8:00 and after about ${until} are not in it, and can be asked for.`
}
function skyIn(is: Sky | null, looked: string): (Node | string)[] {
  if (!is || is.hours.length === 0)
    return [make('p', {}, 'There is no forecast for that day yet: it comes about ten days before.')]
  const hours = is.hours.filter(({ hour }) => hour >= DAYTIME.from && hour <= DAYTIME.to && hour % 2 === 0)
  const { snow, snowSource } = is
  const lies =
    snow && snowSource && ((snow.depth ?? 0) > 0 || snow.falls > 0)
      ? [
          ` About ${String(snow.depth ?? 0)} cm of snow on the ground${snow.falls > 0 ? `, and ${String(snow.falls)} cm more that day` : ''}, reckoned by `,
          from(snowSource),
          '.',
        ]
      : []
  return [
    make('ol', { class: 'live-trip-hours', 'aria-label': 'The sky by the hour' }, ...hours.map((one) => hourOf(one))),
    make('p', {}, 'Forecast: ', from(is.source), `${at(looked)}.`, ...lies),
  ]
}

/* ── The trains, one under another ── */
const changesIn = ({ changes }: Connection): string =>
  changes === 0 ? 'direct' : `${String(changes)} change${changes > 1 ? 's' : ''}`
function rowOf(it: Connection): HTMLElement {
  const stops = it.rides.map(({ from: a, to: b, leaves, arrives, line, company }) =>
    make(
      'li',
      {},
      make('b', {}, clock(leaves)),
      ` ${a} `,
      make('i', {}, [line, company].filter(Boolean).join(', ')),
      ` ${b} `,
      make('b', {}, clock(arrives)),
    ),
  )
  return make('ol', { class: 'live-trip-rides' }, ...stops)
}

/** One after another, each with its full stop. */
const sentences = (...all: readonly (string | undefined)[]): string =>
  all.flatMap((one) => (one ? [/[.!?]$/u.test(one) ? one : `${one}.`] : [])).join(' ')
const STATE: Readonly<Record<PlanBlock['state'], string>> = {
  looked: 'looked up',
  checked: '',
  unsure: 'hours not found',
  said: 'your time',
  simulated: 'time not looked up',
  own: '',
}

export class LiveTrip extends LivePlan {
  private readonly brief = make('p', { class: 'live-trip-brief', 'aria-label': 'What I understood' })
  private readonly map = new TripMap(() => this.presses.route(this))
  private readonly way = make('div', { class: 'live-trip-way' })
  private readonly looks = make('div', { class: 'live-trip-looks' })
  private readonly sky = make('div', { class: 'live-trip-sky' })
  private readonly spots = make('ol', { class: 'live-trip-spots', 'aria-label': 'Places compared' })
  private readonly steps = make('ol', { class: 'live-trip-steps', 'aria-label': 'The day, step by step' })
  private readonly each = new Map<string, HTMLElement[]>()
  private readonly presses: Presses
  /** Told whenever there is another version of it: their week goes along. */
  follows: (() => void) | null = null

  constructor(space: Space, id: string, trip: Trip, days: Planned['days'], presses: Presses) {
    super(space, id, trip, days, 960)
    this.presses = presses
    this.el.classList.add('live-trip')
    const where = make('div', { class: 'live-trip-where' }, this.map.el, this.way, this.looks, this.sky, this.spots)
    this.grid.before(this.brief, make('div', { class: 'live-trip-both' }, where, this.steps))
    this.keeps.textContent = 'Put it in my calendar'
    this.steps.addEventListener('focusin', (e) => {
      const step = e.target instanceof Element ? e.target.closest<HTMLElement>('li') : null
      if (step?.dataset['b'] !== undefined) this.picks(step.dataset['b'])
    })
    this.draws()
  }
  get compared(): Compared | null {
    return this.is.found.compared ?? null
  }
  get chosen(): Spot | null {
    return this.is.found.spot ?? null
  }
  /** The trip itself: all that is seen here of its hours is made from it (live-one-view.ts). */
  get kept(): OneTrip | null {
    return this.is.one ?? null
  }
  /** As it was made from the trip: nothing here is moved by itself. */
  override get whole(): Planned {
    return this.is
  }
  /** What was done until now, each with how it was before and the words it was done for. */
  get log(): Done[] {
    const its = this.versions.slice(0, this.at + 1).flatMap(({ is }) => {
      const plan = planIn(is)
      return plan?.one ? [{ one: plan.one, words: plan.words ?? '' }] : []
    })
    return its.slice(1).flatMap(({ one, words }, i) => {
      const before = its[i]
      return before && before.one !== one ? [{ before: before.one, after: one, words }] : []
    })
  }
  /** Which part they are at just now, as the trip calls it: "this" is that one. */
  get pointedAt(): string | null {
    const step = document.activeElement?.closest<HTMLElement>('.live-trip-steps > li')
    const id = step && this.el.contains(step) ? (step.dataset['b'] ?? null) : null
    return id === 'there' ? WAY : id === 'back' ? HOME : id
  }
  movesTo(id: string, hour: number): void {
    this.presses.moves(this, id, hour)
  }
  /** Which day it is. */
  get date(): string {
    return this.is.days[0]?.date ?? ''
  }

  /* ── What there is of it ── */
  /** The places are known, and one of them is it; the day there comes after. */
  takesPlaces(compared: Compared, spot: Spot | null): void {
    const { found, ...is } = this.whole
    const { spot: _spot, ways: _ways, sky: _sky, ...rest } = found
    const { one, ...without } = is
    const plan: Planned = {
      ...without,
      found: {
        ...rest,
        compared,
        ...(spot && { spot, place: spot.name, sky: spot.sky }),
        ...(spot?.way && { ways: { ...spot.way, looked: compared.looked } }),
      },
    }
    const isSame = spot !== null && spot.town === found.spot?.town
    this.becomes(one && isSame ? planOf(one, plan) : { ...plan, blocks: [] })
  }
  override becomes(plan: Planned): void {
    super.becomes(plan)
    this.draws()
  }
  draw(dt: number): void {
    this.map.draw(dt)
  }
  private draws(): void {
    const { found, blocks } = this.is
    const { compared, spot, ways } = found
    this.tellsBrief(compared?.wants ?? this.trip.wants)
    const looked = compared?.looked ?? ''
    const isTrain = ways?.by === 'train'
    // What is known of trains is not shown on a map, nor beside one: Google asks for that in Europe.
    this.map.el.hidden = isTrain || !spot?.at
    if (!isTrain) this.map.shows({ marks: this.marks(), line: ways?.by === 'car' ? ways.line : '' })
    this.way.replaceChildren(...this.wayIn(ways, looked))
    this.fillsPlace(spot, looked)
    this.comparesIn(compared)
    this.each.clear()
    this.steps.replaceChildren(...blocks.flatMap((b) => legsOf(b).map((one) => this.stepIn(one.b, b))))
    this.place()
  }
  private comparesIn(compared: Compared | undefined): void {
    const all = compared && compared.spots.length > 1 ? this.inOrder(compared) : []
    this.spots.replaceChildren(...all.map((one, i) => this.spotIn(one, i, compared ?? null)))
  }
  /** What she understood of it: a press on any of it, and they say what it should be instead. */
  private tellsBrief(wants: Wants | undefined): void {
    this.brief.hidden = wants === undefined
    if (!wants) return
    const { blocks } = this.is
    const isDone = blocks.length > 0
    const open = isDone && !blocks.some(({ kind }) => kind === 'back') ? leftOpen(wants) : []
    const its = understood(wants).map((what) => pressOf(what, () => this.presses.understood(this, what)))
    const left = open.map((what) => pressOf(`not settled: ${what}`, () => this.presses.understood(this, what)))
    for (const one of left) one.dataset['open'] = ''
    this.brief.replaceChildren(make('b', {}, 'What I understood'), ...its, ...left)
  }
  /** It stands in their week. */
  isIn(isThere: boolean): void {
    this.keeps.textContent = isThere ? 'See it in my calendar' : 'Put it in my calendar'
  }
  protected override toCalendar(): void {
    this.presses.calendar(this)
  }
  /** What else there is to see of it, and its sky. */
  private fillsPlace(spot: Spot | undefined, looked: string): void {
    if (!spot) {
      this.looks.replaceChildren()
      this.sky.replaceChildren()
      return
    }
    this.looks.replaceChildren(
      pressOf('Open the route', () => this.presses.route(this)),
      pressOf('See photos', () => this.presses.photos(this)),
      ...offersGoogleHere(),
    )
    this.sky.replaceChildren(...skyIn(spot.sky, looked))
  }
  /** The nearest first: "the second one" is the second they see. */
  inOrder({ spots }: Compared): readonly Spot[] {
    return spots.toSorted((a, b) => (a.way?.hours ?? 99) - (b.way?.hours ?? 99))
  }
  private marks(): Mark[] {
    const { compared, chosen: spot } = this
    if (!compared) return []
    const home = compared.home ? [{ sign: '', name: compared.home.name, at: compared.home, isChosen: false }] : []
    const some = this.inOrder(compared).flatMap((one, i) =>
      one.at ? [{ sign: String(i + 1), name: one.name, at: one.at, isChosen: one.id === spot?.id }] : [],
    )
    return [...home, ...some]
  }
  private wayIn(is: (Way & { looked: string }) | undefined, looked: string): (Node | string)[] {
    const { chosen: spot, compared } = this
    if (!spot || !compared) return []
    if (!is)
      return [
        make(
          'p',
          {},
          `I didn’t find out how long the way takes${compared.wants.by === 'train' ? ', or which trains go' : ''}.`,
        ),
      ]
    const home = compared.home?.name ?? compared.wants.home
    if (is.by === 'car')
      return [
        make(
          'p',
          {},
          make('b', {}, `${took(is.hours)} by car`),
          ` from ${home}, ${String(is.km)} km each way. `,
          from(is.source),
          `${is.traffic ? ', with the traffic to expect' : ', without traffic'}${at(looked)}.`,
        ),
      ]
    return [
      ...(['there', 'back'] as const).map((way) => this.trainsIn(way, is.trains[way])),
      make('p', {}, 'Trains: ', from(is.source), `${at(looked)}. Check before you go: I can’t buy tickets.`),
    ]
  }
  private trainsIn(kind: 'there' | 'back', all: readonly Connection[]): HTMLElement {
    const block = this.is.blocks.find((b) => b.kind === kind)
    const it = all.find(({ id }) => id === block?.train) ?? (block ? null : all[0])
    const others = all.filter((one) => one !== it)
    const other = (one: Connection) => {
      const press = make('button', { type: 'button' }, clock(one.leaves))
      press.title = `${clock(one.leaves)} to ${clock(one.arrives)}, ${changesIn(one)}`
      press.addEventListener('click', () => block && this.presses.train(this, block, one))
      return press
    }
    const says = it ? `${took(it.arrives - it.leaves)}, ${changesIn(it)}${it.fare ? `, ${it.fare}` : ''}` : ''
    return make(
      'section',
      { class: 'live-trip-train' },
      make('h3', {}, kind === 'there' ? 'There' : 'Back', make('small', {}, says)),
      it ? rowOf(it) : null,
      others.length > 0 ? make('p', { class: 'live-trip-others' }, 'Also at ', ...others.map(other)) : null,
    )
  }
  private spotIn(one: Spot, i: number, compared: Compared | null): HTMLElement {
    const { wants } = compared ?? { wants: null }
    const isChosen = one.id === this.chosen?.id
    const isFar = wants !== null && one.way !== null && !isNear(one, wants)
    const facts = [...(isFar ? ['too far'] : []), ...factsOf(one, wants?.needs ?? 'none')]
    const press = make(
      'button',
      { type: 'button', 'aria-pressed': isChosen ? 'true' : 'false' },
      make('span', {}, String(i + 1)),
      make('b', {}, one.name),
      make('small', {}, facts.join(' · ')),
    )
    press.addEventListener('click', () => this.presses.spot(this, one.id))
    const news = one.news === '' ? [] : [make('p', { title: one.news }, link(one.newsSource), ` ${one.news}`)]
    return make('li', { 'data-far': isFar }, press, ...news)
  }
  /** One after another: a way with a stop in it is a drive, the stop, and the drive on. */
  private stepIn(b: PlanBlock, whole: PlanBlock): HTMLElement {
    const place = this.is.found.places.find(({ id }) => id === b.place)
    const hours = openOn(b)
    const sure = [STATE[b.state], hours].filter(Boolean).join(', ')
    const its = b.source === '' ? [] : [link(b.source)]
    const isWay = b.kind === 'there' || b.kind === 'back'
    const dayAfter = b.from >= 30 ? 'next day, ' : b.from >= 24 ? 'in the night, ' : ''
    const gets = b.from + b.len === whole.from + whole.len ? `You arrive at ${clock(b.from + b.len)}` : ''
    const says = sentences(b.note, place?.what, isWay ? gets : '')
    const step = make(
      'li',
      { 'data-b': whole.id, 'data-kind': b.kind, ...(b.id !== whole.id && { 'data-leg': b.id }), tabindex: 0 },
      make('span', { class: 'live-trip-when' }, clock(b.from), make('small', {}, `${dayAfter}${took(b.len)}`)),
      make(
        'div',
        {},
        make('b', {}, b.name),
        make('p', { title: says }, says),
        make('small', {}, sure, sure !== '' && its.length > 0 ? ' · ' : '', ...its),
      ),
    )
    const all = this.each.get(whole.id) ?? []
    this.each.set(whole.id, [...all, step])
    return step
  }

  /* ── As a plan has it ── */
  /** Here a stop is a step of its own. */
  protected override get drawsStops(): boolean {
    return false
  }
  override blockEl(id: string): HTMLElement | null {
    return (this.each as LiveTrip['each'] | undefined)?.get(id)?.[0] ?? null
  }
  override place(): void {
    super.place()
    for (const [id, all] of (this.each as LiveTrip['each'] | undefined) ?? [])
      for (const el of all) el.toggleAttribute('data-on', this.has(id))
  }
  protected override weatherSaid(): readonly (Node | string)[] {
    return this.is.found.sky ? [] : super.weatherSaid()
  }
  protected override besides(): readonly (Node | string)[] {
    const { compared, spot } = this.is.found
    if (this.is.but) return [make('b', {}, toYou(this.is.but))]
    if (!compared || !spot) return []
    const is = chooses(compared)
    return is.but !== '' && is.spot?.id === spot.id ? [make('b', {}, is.but)] : []
  }
  protected override get hint(): string {
    return (this.compared?.spots.length ?? 0) > 1
      ? 'Press another place to go there instead, or tell me.'
      : 'Tell me what should be different.'
  }
  override get how(): string | null {
    return null
  }
  override keep(who: Who, what: string): void {
    super.keep(who, what)
    this.follows?.()
  }
  override undo(): void {
    super.undo()
    this.follows?.()
  }
  override goBack(): void {
    super.goBack()
    this.follows?.()
  }
  override get inWords(): string {
    const { found } = this.is
    const { compared, spot } = found
    const facts = spot ? `The way to ${spot.name}: ${factsOf(spot, compared?.wants.needs ?? 'none').join(', ')}.` : ''
    const others =
      compared && compared.spots.length > 1
        ? `Places that were compared:\n${comparedInWords(compared, spot?.id ?? '')}`
        : ''
    const stops = this.whole.blocks.flatMap((b) =>
      stopsSaid(b).map((one) => `On the way ${b.kind === 'back' ? 'home' : 'there'}, as part of it: ${one}.`),
    )
    return [super.inWords, ...stops, facts, skySaid(found.sky ?? null, compared?.looked ?? ''), others]
      .filter(Boolean)
      .join('\n')
  }
}
