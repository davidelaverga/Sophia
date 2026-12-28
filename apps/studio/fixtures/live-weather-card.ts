// The forecast they asked for, to be seen and not only heard: the hours they meant, each with its sky, how warm it is and how likely it gets wet.
// Asked for more hours of the same day there, it is the same card. It lies on the table with everything else (live-table.ts).
import { adds, opens } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { make, Sheet } from '../src/next/self/things/thing.ts'
import type { Weather } from './live-ask.ts'
import { hourOf } from './live-sky.ts'
import { clock } from './live-week-rules.ts'

const NOTHING: Weather = { place: '', day: '', when: '', says: '', short: '', source: null, hours: [] }
/** More than these are too many to look at one by one. */
const MANY = 12

export class LiveWeather extends Sheet<Weather> {
  private is: Weather = NOTHING
  private readonly heading = make('h2')
  private readonly sub = make('p', { class: 'self-sub' })
  private readonly short = make('p', { class: 'live-weather-short' })
  private readonly hours = make('ol', { class: 'live-trip-hours', 'aria-label': 'The sky by the hour' })
  private readonly foot = make('p', { class: 'live-photos-foot' })

  constructor(id: string) {
    super(space, { id, name: 'The weather', file: 'Weather.txt' }, 'live-weather', 620)
    const { heading, sub, short, hours, foot } = this
    this.el.append(make('div', { class: 'live-weather-in' }, heading, sub, short, hours, foot))
  }
  /** When it was last told. */
  toldAt = 0
  get whole(): Weather {
    return this.is
  }
  becomes(is: Weather): void {
    this.is = is
    this.name = `The weather in ${is.place}`
    this.el.setAttribute('aria-label', this.name)
    this.heading.textContent = is.place
    this.sub.textContent = `${is.day}, ${is.when}`
    this.short.textContent = `${is.short.charAt(0).toUpperCase()}${is.short.slice(1)}.`
    const each = is.hours.length > MANY ? is.hours.filter((_, i) => i % 2 === 0) : is.hours
    this.hours.replaceChildren(...each.map((one) => hourOf(one, true)))
    const at = new Date(this.toldAt || Date.now())
    // Kept from another day, it says so: a forecast grows old.
    const day =
      at.toDateString() === new Date().toDateString()
        ? ''
        : ` on ${at.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}`
    const { source } = is
    this.foot.replaceChildren(
      'Forecast: ',
      source ? make('a', { href: source.url, target: '_blank', rel: 'noreferrer noopener' }, source.name) : '',
      `, looked up${day} at ${clock(at.getHours() + at.getMinutes() / 60)}.`,
    )
    this.space.sized()
  }
  get inWords(): string {
    const { place, day, when, says, source } = this.is
    return `The forecast for ${place}, ${day}, ${when}, by ${source?.name ?? 'nobody'}: ${says}`
  }
  protected snapshot(): Weather {
    return this.is
  }
  protected puts(is: Weather): void {
    this.becomes(is)
  }
  protected override text(): string {
    return this.inWords
  }
}

const cardOf = ({ place, day }: Weather): LiveWeather | null =>
  now()
    .things.filter((one) => one instanceof LiveWeather)
    .find(({ whole }) => whole.place === place && whole.day === day) ?? null
/** What was told already of that place on that day, and when. */
export function weatherOf(is: Weather): { at: number; when: string; says: string } | null {
  const card = cardOf(is)
  return card && { at: card.toldAt, when: card.whole.when, says: card.whole.says }
}
let many = 0
/** Open in front of them; what was open lies on the table below, and can be gone back to. */
export function showsWeather(is: Weather): LiveWeather {
  const there = cardOf(is)
  const card = there ?? new LiveWeather(`weather-${String((many += 1))}`)
  card.toldAt = Date.now()
  card.becomes(is)
  if (!there) adds(card)
  opens(card.id)
  card.keep('sophia', `The forecast for ${is.when}`)
  return card
}
/** The same forecast as before the page was left, with when it was looked up (live-kept.ts). */
export function weatherAgain(is: Weather, toldAt: number): LiveWeather {
  many += 1
  const card = new LiveWeather(`weather-${String(many)}`)
  card.toldAt = toldAt
  card.becomes(is)
  adds(card)
  card.keep('sophia', `The forecast for ${is.when}`)
  return card
}
