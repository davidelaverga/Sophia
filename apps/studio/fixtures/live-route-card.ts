// The way there on Google's own map, in the page (the Maps Embed API): the steps of the day at its left, the map at its right, and what can
// be different about it above, by hand and by voice. Where that map can't stand here, it says so, and Google Maps opens it instead.
import { opens } from '../src/next/self/acts.ts'
import { make, Sheet } from '../src/next/self/things/thing.ts'
import type { Space } from '../src/next/self/types.ts'
import { Relief } from './land/relief.ts'
import { ask, type PlanBlock } from './live-ask.ts'
import {
  BY,
  embedOf,
  full,
  isSameWay,
  linkOf,
  short,
  wayInWords,
  type Facts,
  type WayAsked,
} from './live-route-rules.ts'
import type { LiveTrip } from './live-trip-card.ts'
import { took } from './live-trip-rules.ts'
import { clock } from './live-week-rules.ts'

export interface RouteIs {
  way: WayAsked
  /** Reckoned for that day; it is told, and the map says its own. */
  facts: Facts | null
}
interface Step {
  id: string
  way: WayAsked
}
const EMPTY: WayAsked = { from: '', to: '', stops: [], by: 'car', without: [] }
const KINDS = ['car', 'train', 'foot', 'bike'] as const
const AVOIDS = { motorway: 'No motorway', tolls: 'No tolls' } as const
const WIDE = 1040

/** Where the trip begins and where it goes, as a map finds both. */
export function endsOf(card: LiveTrip): { home: string; there: string } {
  const { compared, chosen, trip } = card
  return {
    home: compared?.home?.name || compared?.wants.home || trip.from,
    there: chosen ? full(chosen.name, chosen.town) : card.whole.found.place || trip.where,
  }
}
/** Where they stop on that way, as a map finds it. */
export const stopsOf = (card: LiveTrip, way: 'there' | 'back'): string[] =>
  (card.compared?.wants.breaks ?? []).flatMap((b) => (b.way === way && b.at ? [full(b.place, b.at.town)] : []))
/** The way there, as the trip has it. */
export function wayOfTrip(card: LiveTrip): WayAsked {
  const { home, there } = endsOf(card)
  const by = card.compared?.wants.by ?? (card.trip.by === 'train' ? 'train' : 'car')
  return { ...EMPTY, from: home, to: there, by, stops: by === 'car' ? stopsOf(card, 'there') : [] }
}
/** What a part of that day is called on a map; null where it is at no place of its own. */
export function placeOfStep(card: LiveTrip, { place }: PlanBlock): string | null {
  const is = card.whole.found.places.find(({ id }) => id === place)
  return is ? full(is.name, card.chosen?.town ?? card.whole.found.place) : null
}

/** Whether Google's map takes this key, and why not; asked once it is needed. */
interface Embeds {
  ok: boolean
  why: string
  key: string
}
let embeds: Promise<Embeds> | null = null
const asked = (): Promise<Embeds> =>
  (embeds ??= Promise.all([ask('embeds', {}), ask('map', {})])
    .then(([is, { key }]) => ({ ...is, key }))
    .catch(() => {
      embeds = null
      return { ok: false, why: 'this page’s own server doesn’t answer', key: '' }
    }))

export class LiveRoute extends Sheet<RouteIs> {
  private is: RouteIs = { way: EMPTY, facts: null }
  readonly trip: LiveTrip | null
  private readonly heading = make('h2')
  private readonly sub = make('p', { class: 'self-sub' })
  private readonly tools = make('div', { class: 'live-route-tools', role: 'group', 'aria-label': 'The way' })
  private readonly steps = make('ol', { class: 'live-route-steps', 'aria-label': 'The ways of that day' })
  private readonly frame = make('div', { class: 'live-route-map' })
  private readonly foot = make('div', { class: 'live-route-foot' })
  private readonly wants: (way: WayAsked, what: string) => void
  /** What the map shows now: it isn't loaded again for nothing. */
  private shown = ''
  /** Whether its map stands in the page, once that is known. */
  readonly isOnMap = async (): Promise<boolean> => (await asked()).ok || (await this.carves(this.way)) !== null

  constructor(
    space: Space,
    id: string,
    trip: LiveTrip | null,
    by: { wants: (way: WayAsked, what: string) => void; beside: readonly HTMLElement[] },
  ) {
    super(space, { id, name: 'The way', file: 'The way.txt' }, 'live-route', WIDE)
    this.trip = trip
    this.wants = by.wants
    const both = make('div', { class: 'live-route-both' }, this.steps, this.frame)
    this.foot.append(...by.beside)
    this.el.append(make('div', { class: 'live-route-in' }, this.heading, this.sub, this.tools, both, this.foot))
  }
  get way(): WayAsked {
    return this.is.way
  }
  get facts(): Facts | null {
    return this.is.facts
  }
  becomes(way: WayAsked, facts: Facts | null): void {
    this.is = { way, facts }
    this.name = `The way to ${short(way.to)}`
    this.file = `${this.name.replaceAll(/[^\p{L}\p{N} ]/gu, '')}.txt`
    this.el.setAttribute('aria-label', this.name)
    this.fills()
  }

  /* ── What is seen ── */
  private fills(): void {
    const { way } = this.is
    this.heading.textContent = `${short(way.from)} to ${short(way.to)}`
    this.saysHow('')
    this.fillsTools(way)
    this.steps.replaceChildren(...this.legs().map((leg) => leg.el))
    this.steps.hidden = this.steps.childElementCount === 0
    this.el.toggleAttribute('data-alone', this.steps.hidden)
    void this.maps(way)
    this.space.sized()
  }
  /** On what day and by what; and how long it takes, where the map itself doesn’t say it. */
  private saysHow(takes: string): void {
    const day = this.trip?.whole.days[0]?.name
    const how = wayInWords(this.is.way)
      .replace(/^from .*? to .*?(?= (?:by|on) )/u, '')
      .trim()
    this.sub.textContent = [day, how, takes].filter(Boolean).join(', ')
  }
  private chip(label: string, isOn: boolean, way: WayAsked, what: string): HTMLElement {
    const press = make('button', { type: 'button', 'aria-pressed': isOn ? 'true' : 'false' }, label)
    press.addEventListener('click', () => this.wants(way, what))
    return press
  }
  private fillsTools(way: WayAsked): void {
    const kinds = KINDS.map((by) => {
      const label = `${BY[by].charAt(0).toUpperCase()}${BY[by].slice(1)}`
      return this.chip(label, way.by === by, { ...way, by, without: by === 'car' ? way.without : [] }, label)
    })
    const avoids =
      way.by === 'car'
        ? (['motorway', 'tolls'] as const).map((one) => {
            const isOn = way.without.includes(one)
            const without = isOn ? way.without.filter((is) => is !== one) : [...way.without, one]
            return this.chip(AVOIDS[one], isOn, { ...way, without }, isOn ? `With ${one} again` : AVOIDS[one])
          })
        : []
    const stops = way.stops.map((stop) => {
      const is = this.chip(
        `Stop: ${short(stop)}`,
        true,
        { ...way, stops: way.stops.filter((one) => one !== stop) },
        `Without the stop in ${short(stop)}`,
      )
      is.title = 'Press to leave it out'
      return is
    })
    this.tools.replaceChildren(...kinds, make('i', {}), ...avoids, ...stops)
  }
  /** The ways of that day: there, to where they eat or stay, and home. */
  private legs(): (Step & { el: HTMLElement })[] {
    const { trip } = this
    if (!trip) return []
    const { home, there } = endsOf(trip)
    const base = wayOfTrip(trip)
    const { by } = this.is.way
    let at = home
    return trip.whole.blocks.flatMap((b) => {
      const place = b.kind === 'there' ? there : b.kind === 'back' ? home : placeOfStep(trip, b)
      const isWay = place !== null && short(place) !== short(at)
      const way: WayAsked = { ...base, by: isWay && b.kind === 'thing' ? by : base.by, from: at, to: place ?? at }
      if (place !== null) at = place
      return [{ id: b.id, way, el: this.stepIn(b, isWay ? way : null) }]
    })
  }
  private stepIn(b: PlanBlock, way: WayAsked | null): HTMLElement {
    const says = [make('span', {}, clock(b.from)), make('b', {}, b.name), make('small', {}, took(b.len))]
    if (!way) return make('li', {}, make('div', {}, ...says))
    const isShown = isSameWay(
      { ...way, by: this.is.way.by, without: this.is.way.without, stops: this.is.way.stops },
      this.is.way,
    )
    const press = make('button', { type: 'button', 'aria-pressed': isShown ? 'true' : 'false' }, ...says)
    press.title = `Show the way ${wayInWords(way)}`
    press.addEventListener('click', () => this.wants(way, b.name))
    return make('li', {}, press)
  }
  private readonly link = make(
    'a',
    { target: '_blank', rel: 'noreferrer noopener', class: 'live-route-link' },
    'Open in Google Maps',
  )
  private async maps(way: WayAsked): Promise<void> {
    this.link.href = linkOf(way)
    if (!this.link.isConnected) this.foot.append(this.link)
    const { ok, why, key } = await asked()
    if (this.is.way !== way) return
    if (!ok) {
      this.shown = ''
      if (await this.isCarved(way)) return
      this.frame.replaceChildren(
        make('p', {}, why === 'no key' ? withoutGoogle(way) : `Google’s map can’t stand in the page: ${why}.`),
        make('p', {}, 'The same way opens in Google Maps with a press on the link below.'),
      )
      return this.space.sized()
    }
    const src = embedOf(way, key)
    if (src === this.shown) return
    this.shown = src
    const map = make('iframe', {
      src,
      title: `The way ${wayInWords(way)}, on Google Maps`,
      allowfullscreen: true,
      loading: 'eager',
      referrerpolicy: 'strict-origin-when-cross-origin',
    })
    this.frame.replaceChildren(map)
  }

  /* ── Without Google's map: the way over the real ground, cut out of wood ── */
  private relief: Relief | null = null
  private readonly names = [make('b', {}), make('b', { 'data-to': true })] as const
  private carved: { way: WayAsked; is: Promise<Relief | null> } | null = null
  private carves(way: WayAsked): Promise<Relief | null> {
    if (this.carved?.way !== way) {
      const says = `The way ${wayInWords(way)}, over the ground as high as it is there`
      const is = ask('relief', { way }).then(
        ({ ground, facts }) => {
          if (this.is.way === way) this.is.facts ??= facts
          return ground && new Relief(ground, says, way.by === 'car' ? 'car' : 'foot')
        },
        () => null,
      )
      this.carved = { way, is }
    }
    return this.carved.is
  }
  private async isCarved(way: WayAsked): Promise<boolean> {
    const is = await this.carves(way)
    if (this.is.way !== way) return true
    this.relief = is
    if (!is) {
      this.whose.remove()
      return false
    }
    const { facts } = this.is
    if (facts) this.saysHow(`about ${took(facts.hours)} and ${String(facts.km)} km`)
    const [from, to] = this.names
    ;[from.textContent, to.textContent] = [short(way.from), short(way.to)]
    this.frame.replaceChildren(make('div', { class: 'live-route-ground' }, is.el, from, to))
    this.foot.prepend(this.whose)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) is.stands()
    else is.comes()
    this.space.sized()
    return true
  }
  /** Both are given to everyone, and it is said whose they are. */
  private readonly whose = make(
    'small',
    { class: 'self-sub' },
    make(
      'a',
      { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noreferrer noopener' },
      '© OpenStreetMap',
    ),
    ', ',
    make(
      'a',
      { href: 'https://registry.opendata.aws/terrain-tiles/', target: '_blank', rel: 'noreferrer noopener' },
      'Terrain Tiles',
    ),
  )
  draw(dt: number): void {
    const { relief, names } = this
    if (!relief?.el.isConnected) return
    relief.draw(dt)
    for (const [i, el] of names.entries()) {
      const { x, y } = relief.placeOf(i === 0 ? 'from' : 'to')
      el.style.left = `${String(x * 100)}%`
      el.style.top = `${String(y * 100)}%`
    }
  }

  /* ── In words ── */
  get inWords(): string {
    const { way, facts } = this.is
    const note = facts ? ` ${factsSaid(facts)}` : ''
    return `The way on the map: ${wayInWords(way)}.${note}`
  }

  /* ── As any of the things ── */
  protected snapshot(): RouteIs {
    return structuredClone(this.is)
  }
  protected puts({ way, facts }: RouteIs): void {
    this.becomes(way, facts)
  }
  protected override text(): string {
    return `${this.inWords}\n${linkOf(this.is.way)}`
  }
  override get how(): string | null {
    return 'Tell me what should be different, or press it above the map.'
  }
}
/** Why there is nothing to look at: what is only known with Google connected. */
const withoutGoogle = ({ by, without }: WayAsked): string => {
  if (by === 'train') return 'I only know trains with Google connected.'
  return without.length > 0
    ? 'I can only leave out motorways and tolls with Google connected.'
    : 'I couldn’t find that way on the map.'
}
/** «About 1 h 28 and 51 km, mostly over SS45», with whoever reckoned it: without its key it was never Google. */
export const factsSaid = ({ hours, km, over, isRough }: Facts): string =>
  `${isRough ? 'OpenStreetMap' : 'Google'} reckons about ${took(hours)} and ${String(km)} km for it${over === '' ? '' : `, mostly over ${over}`}.`
/** Another thing is a press away from here. */
export function goesTo(label: string, id: () => string | null): HTMLElement {
  const press = make('button', { type: 'button' }, label)
  press.addEventListener('click', () => {
    const to = id()
    if (to !== null) opens(to)
  })
  return press
}
