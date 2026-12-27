// A calendar's frame, as one knows it: the hours down its side, the days over it with today marked, what has no hour in a row of its own
// under them, and a line for now. Where something stands is when it is. The whole day is there; it opens at the morning, and the rest is
// rolled to, as the weeks after are.
import { make } from '../src/next/self/things/thing.ts'
import type { Found } from './live-ask.ts'
import { hourOf, weekday } from './live-week-days.ts'
import { clock, type Span } from './live-week-rules.ts'

export interface Framed {
  days: Found['days']
  /** The hours it goes over. */
  to: number
  today: number
  allDay: readonly { id: string; day: number; name: string }[]
  timed: readonly Timed[]
}
interface Timed {
  day: number
  from: number
  len: number
  name: string
}
/** When most days begin. */
const MORNING = 7
/** The room for the hours at its side, as in live.css. */
const SIDE = 46
/** A day is no narrower than this. */
const LEAST = 74
const month = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })
const full = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })

export class Frame {
  readonly el = make('div', { class: 'live-cal' })
  /** To another week, and back to today. */
  readonly turns = make('div', { class: 'live-cal-turns', role: 'group', 'aria-label': 'Which days' })
  private readonly roll = make('div', { class: 'live-cal-roll', role: 'region', 'aria-label': 'Calendar', tabindex: 0 })
  private readonly sheet = make('div', { class: 'live-cal-sheet' })
  private readonly heads = make('div', { class: 'live-cal-heads' })
  private readonly free = make('div', { class: 'live-cal-all' })
  private readonly hours = make('div', { class: 'live-cal-hours', 'aria-hidden': 'true' })
  private readonly line = make('div', { class: 'live-cal-now', 'aria-hidden': 'true' })
  /** What is earlier or later than what is seen now is named at that edge, so that nobody has to look for it. */
  private readonly earlier = make('div', { class: 'live-cal-more' })
  private readonly later = make('div', { class: 'live-cal-more', 'data-later': true })
  private readonly grid: HTMLElement
  private readonly tall: number
  private readonly seen: () => void
  private is: Framed = { days: [], to: 24, today: 0, allDay: [], timed: [] }
  private span: Span = { from: 0, to: 6 }
  /** Where it is to be rolled to as soon as it has its size. */
  private at: { day: number; hour: number } = { day: 0, hour: MORNING }

  constructor(grid: HTMLElement, tall: number, seen: () => void) {
    this.grid = grid
    this.tall = tall
    this.seen = seen
    const [heads, all] = [make('div', { class: 'live-cal-row' }), make('div', { class: 'live-cal-row live-cal-free' })]
    heads.append(make('span', { class: 'live-cal-corner' }), this.heads)
    all.append(make('span', { class: 'live-cal-corner' }, 'all day'), this.free)
    this.sheet.style.setProperty('--tall', `${String(tall)}px`)
    this.roll.append(this.sheet)
    this.el.append(this.roll, this.earlier, this.later)
    grid.replaceWith(this.el)
    this.sheet.append(
      make('div', { class: 'live-cal-top' }, heads, all),
      make('div', { class: 'live-cal-row' }, this.hours, grid),
    )
    const turn = (label: string, says: string, to: () => number) => {
      const button = make('button', { type: 'button', 'aria-label': label }, says)
      button.addEventListener('click', () => this.goes(to(), null))
      return button
    }
    this.turns.append(
      turn('The week before', '‹', () => this.at.day - 7),
      turn('Go to today', 'Today', () => this.is.today),
      turn('The week after', '›', () => this.at.day + 7),
    )
    // The wheel over it is its own, and doesn't turn back what was said (use-wheel.ts).
    for (const what of ['wheel', 'touchstart', 'touchmove'])
      this.roll.addEventListener(what, (e) => e.stopPropagation(), { passive: true })
    this.roll.addEventListener('scroll', () => this.rolled(), { passive: true })
    new ResizeObserver(() => this.fits()).observe(this.roll)
    window.setInterval(() => this.ticks(), 30_000)
  }

  /** What stands in it now. */
  fills(is: Framed): void {
    this.is = is
    const many = String(is.days.length)
    this.sheet.style.setProperty('--many', many)
    this.grid.style.height = `${String(is.to * this.tall)}px`
    const monthOf = (i: number, date: string) => (i === 0 || date.endsWith('-01') ? ` ${month(date)}` : '')
    this.heads.replaceChildren(
      ...is.days.map(({ date, name }, i) => {
        const label = `${full(date)}${i === is.today ? ', today' : ''}`
        const [day = '', of = ''] = name.split(' ')
        const marks = { 'data-today': i === is.today, 'data-over': i < is.today, 'data-off': weekday(date) > 4 }
        const says = make('span', {}, `${day.slice(0, 3)}${monthOf(i, date)}`)
        return make(
          'div',
          { class: 'live-cal-day', role: 'img', 'aria-label': label, ...marks },
          says,
          make('b', {}, of),
        )
      }),
    )
    for (const [i, el] of [...this.grid.querySelectorAll('.self-day')].entries()) {
      el.toggleAttribute('data-off', weekday(is.days[i]?.date ?? '1970-01-01') > 4)
      el.toggleAttribute('data-over', i < is.today)
    }
    this.free.parentElement?.toggleAttribute('hidden', is.allDay.length === 0)
    this.free.replaceChildren(
      ...is.days.map((_, i) =>
        make(
          'div',
          {},
          ...is.allDay.filter(({ day }) => day === i).map(({ id, name }) => make('span', { 'data-b': id }, name)),
        ),
      ),
    )
    this.hours.replaceChildren(
      ...Array.from({ length: is.to }, (_, i) => make('span', { 'data-next': i > 24 }, i === 0 ? '' : clock(i))),
    )
    if (this.line.parentElement !== this.grid) this.grid.append(this.line)
    this.ticks()
    this.tellsMore()
  }
  /** These days are seen, from the morning on; or from earlier, if something begins earlier. */
  opens(span: Span, earliest: number): void {
    this.span = span
    this.at = { day: span.from, hour: Math.max(0, Math.min(MORNING, Math.floor(earliest))) }
    this.was = 0
    this.fits()
  }
  /** Whether one there would be seen now. */
  has({ day, from }: { day: number; from: number }): boolean {
    const top = this.roll.scrollTop / this.tall
    return day >= this.first && day <= this.last && from >= top && from < top + this.seenHours
  }
  /** They are seen, without anybody having to look for them: as many of them as there is room for, from the first. */
  reveals(all: readonly { day: number; from: number; len: number }[]): void {
    const { day } = this.at
    const isIn = (one: { day: number }) => one.day >= day && one.day < day + this.many
    const [other] = all.some(isIn) ? [] : all
    const weeks = other
      ? Math.sign(other.day - day) * Math.ceil(Math.abs(other.day - day - (other.day > day ? this.many - 1 : 0)) / 7)
      : 0
    const its = other ? all : all.filter(isIn)
    if (its.length === 0) return
    const [from, to] = [Math.min(...its.map((b) => b.from)), Math.max(...its.map((b) => b.from + b.len))]
    const { hour } = this.at
    const isSeen = from >= hour && to <= hour + this.seenHours
    // With no room for all of it, it begins with the first.
    const low = Math.min(from - 0.25, to + 0.25 - this.seenHours)
    const top = from < hour || to - from > this.seenHours ? Math.min(from - 0.25, Math.max(low, MORNING - 0.25)) : low
    if (weeks !== 0 || !isSeen) this.goes(day + weeks * 7, isSeen ? null : Math.max(0, top))
  }
  get first(): number {
    return Math.round(this.roll.scrollLeft / Math.max(1, this.wide))
  }
  get last(): number {
    return Math.min(this.is.days.length, this.first + this.many) - 1
  }
  private goes(day: number, hour: number | null): void {
    const first = Math.max(0, Math.min(this.is.days.length - this.many, day))
    this.at = { day: first, hour: hour ?? this.at.hour }
    const top = this.at.hour * this.tall
    this.going = Date.now() + 900
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    this.roll.scrollTo({ left: first * this.wide, top, behavior: isStill ? 'instant' : 'smooth' })
  }

  /* ── How much there is room for ── */
  private many = 7
  private wide = 0
  private was = 0
  private going = 0
  private get seenHours(): number {
    return Math.max(4, (this.roll.clientHeight - this.topTall) / this.tall)
  }
  private get topTall(): number {
    return this.sheet.firstElementChild instanceof HTMLElement ? this.sheet.firstElementChild.offsetHeight : 0
  }
  private fits(): void {
    const room = this.roll.clientWidth - SIDE
    if (room <= 0) return
    const many = Math.max(1, Math.min(this.span.to - this.span.from + 1, Math.floor(room / LEAST)))
    this.sheet.style.setProperty('--seen', String(many))
    this.many = many
    this.wide = room / many
    // Only as high as it is now, something else may lie further down.
    if (this.was === room) return this.tellsMore()
    this.was = room
    this.roll.scrollTo({ left: this.at.day * this.wide, top: this.at.hour * this.tall, behavior: 'instant' })
    this.tellsMore()
  }
  private tellsMore(): void {
    const [top, first] = [this.roll.scrollTop / this.tall, this.first]
    const low = top + this.seenHours
    const out = {
      earlier: ({ from, len }: Timed) => from + len <= top + 0.25,
      later: ({ from }: Timed) => from >= low - 0.25,
    }
    for (const where of ['earlier', 'later'] as const) {
      const its = this.is.timed.filter(out[where])
      this[where].style.top = where === 'earlier' ? `${String(this.topTall)}px` : ''
      this[where].replaceChildren(
        ...Array.from({ length: this.many }, (_, i) => {
          const on = its.filter(({ day }) => day === first + i).toSorted((a, b) => a.from - b.from)
          const [one] = on
          if (!one) return make('span')
          const more = on.length > 1 ? ` and ${String(on.length - 1)} more` : ''
          const button = make(
            'button',
            { type: 'button' },
            `${where === 'later' ? '↓' : '↑'} ${clock(one.from)} ${one.name}${more}`,
          )
          button.addEventListener('click', () => this.reveals([one]))
          return button
        }),
      )
    }
  }
  private rolled(): void {
    this.tellsMore()
    if (this.roll.clientWidth - SIDE === this.was) this.at = { day: this.first, hour: this.roll.scrollTop / this.tall }
    this.seen()
  }
  private ticks(): void {
    const { days, today } = this.is
    this.line.hidden = today < 0 || today >= days.length
    this.line.style.top = `${String(hourOf() * this.tall)}px`
    this.line.style.left = `${String((today * 100) / Math.max(1, days.length))}%`
    this.line.style.width = `${String(100 / Math.max(1, days.length))}%`
  }
}
