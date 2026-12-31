// Some of a kind beside each other, to choose from (docs/plans/one-table.md): each with its picture, and all of them answer the same few questions on the
// same line, so that they are compared at a glance. One is taken with a press, or by its name; the others stay, for it may be another yet. Of those that were
// looked up each says where that is from, what wasn't found, and what isn't as they wanted (docs/plans/real-results.md).
import type { Space } from '../types.ts'
import type { Figure } from './figure.ts'
import type { OptionIs, OptionsIs, SourceIs } from './record.ts'
import { make, Sheet, type About } from './thing.ts'
import './away.css'

export interface OptionsContent extends About {
  is: OptionsIs
  /** What is seen of one of them, where that is more than its picture: a drawing that moves, or what somebody else gives of that place. */
  figure?: (one: OptionIs) => Figure | null
  /** One of them is pressed; left out where there is nothing to be chosen. */
  takes?: (id: string) => void
  /** The pointer is over that one: it may show how it goes. */
  over?: (id: string) => void
  /** What a press does, said beside it. */
  how?: (is: OptionsIs) => string | null
}
const WIDE: Readonly<Record<number, number>> = { 1: 720, 2: 760 }
const MANY = 980
/** More than that don’t stand beside each other: each is a line, and all are seen at once. */
const BESIDE = 3
/** An answer as long as that has no room beside its question. */
const LONG = 16
/** A picture that is hardly wider than it is high is of one thing, and is seen whole. */
const WHOLE = 1.25
const NOT_FOUND = 'not found'

const isLong = ({ options }: OptionsIs): boolean =>
  options.some(({ says }) => says.some((is) => is !== null && is.length > LONG))
const hostOf = (url: string): string => new URL(url).hostname.replace(/^www\./u, '')
/** Without a picture it is told from the others by how its name begins. */
export const firstOf = (name: string): HTMLElement =>
  make('b', { 'aria-hidden': 'true' }, /[\p{L}\p{N}]/u.exec(name)?.[0].toUpperCase() ?? '')
function pictureOf({ name, picture }: OptionIs): HTMLElement {
  if (picture === null) return firstOf(name)
  const img = make('img', { src: picture, alt: '', referrerpolicy: 'no-referrer', decoding: 'async' })
  img.addEventListener('load', () => {
    img.toggleAttribute('data-whole', img.naturalWidth < img.naturalHeight * WHOLE)
    img.toggleAttribute('data-here', true)
  })
  img.addEventListener('error', () => img.replaceWith(firstOf(name)))
  return img
}
/** Where it is from: a page of the web is gone to, and what is none is named. */
const linkTo = ({ name, url }: SourceIs, of: string): HTMLElement | string => {
  if (url === null) return name
  return make(
    'a',
    { href: url, target: '_blank', rel: 'noreferrer noopener', title: name, 'aria-label': `${hostOf(url)}, on ${of}` },
    hostOf(url),
  )
}

export class Options extends Sheet<OptionsIs> {
  protected is: OptionsIs
  private readonly content: OptionsContent
  private readonly heading = make('h2')
  private readonly all = make('ul', { class: 'self-options' })
  private readonly from = make('p', { class: 'self-sub' })
  private figures: ReadonlyMap<string, Figure> = new Map()

  constructor(space: Space, content: OptionsContent) {
    super(space, content, 'self-options-made', WIDE[content.is.options.length] ?? MANY)
    this.content = content
    this.is = content.is
    this.el.append(make('div', { class: 'self-in' }, this.heading, this.all, this.from))
    this.lays(content.is)
  }

  /* ── All of them ── */
  /** Laid out anew only where they are others: one that is taken stays where it is. */
  private lays(is: OptionsIs): void {
    const { title, options, from, asks } = is
    const pictures = options.map((one) => [one, this.content.figure?.(one) ?? null] as const)
    this.figures = new Map(pictures.flatMap(([{ id }, figure]) => (figure ? [[id, figure] as const] : [])))
    this.heading.textContent = title
    this.from.textContent = from ?? ''
    this.from.hidden = from === null
    this.wide = WIDE[options.length] ?? MANY
    this.all.style.setProperty('--many', String(options.length))
    this.all.style.setProperty('--rows', String(asks.length))
    this.all.toggleAttribute('data-lines', options.length > BESIDE)
    this.all.toggleAttribute('data-long', isLong(is))
    this.all.toggleAttribute(
      'data-bare',
      pictures.every(([{ picture }, figure]) => picture === null && !figure),
    )
    // Each of them has the questions as well, for whoever is read to.
    const over = make('li', { class: 'self-asks', 'aria-hidden': 'true' }, ...asks.map((one) => make('span', {}, one)))
    this.all.replaceChildren(over, ...options.map((one, i) => this.option(one, i, asks)))
    this.marks()
  }
  private option(one: OptionIs, i: number, asks: readonly string[]): HTMLElement {
    const { id, name, says, best, but, source } = one
    const answers = says.map((is, n) =>
      make('div', { 'data-none': is === null }, make('dt', {}, asks[n] ?? ''), make('dd', {}, is ?? NOT_FOUND)),
    )
    const el = make(
      'li',
      { 'data-option': id },
      this.face(one, best),
      make('dl', {}, ...answers),
      make('p', { class: 'self-but' }, but),
      make('p', { class: 'self-source' }, source && linkTo(source, name)),
    )
    el.style.setProperty('--nth', String(i))
    return el
  }
  /** What one looks at, and all of which is pressed. */
  private face({ id, name, ...one }: OptionIs, best: string | null): HTMLElement {
    const { takes, over } = this.content
    const seen = this.figures.get(id)?.el ?? pictureOf({ id, name, ...one })
    const within = [make('div', { class: 'self-figure' }, seen), make('strong', {}, name), make('span', {}, best)]
    if (!takes) return make('div', { class: 'self-face' }, ...within)
    const button = make('button', { type: 'button', class: 'self-face', 'aria-pressed': 'false' }, ...within)
    button.addEventListener('click', () => takes(id))
    // By a hand that only passes over it, and not by a finger that presses it.
    button.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && over?.(id))
    return button
  }
  one(id: string): HTMLElement | null {
    return this.all.querySelector<HTMLElement>(`[data-option="${CSS.escape(id)}"]`)
  }
  /** One of them is there, as she comes to it; or all, one after another. */
  comes(id?: string): void {
    for (const el of this.all.children) if (id === undefined || el === this.one(id)) el.toggleAttribute('data-on', true)
  }

  /* ── The one that is taken ── */
  takes(id: string | null): void {
    this.is = { ...this.is, taken: id }
    this.marks()
    this.told()
  }
  private marks(): void {
    for (const el of this.all.children) {
      const isIt = this.is.taken !== null && el.getAttribute('data-option') === this.is.taken
      el.toggleAttribute('data-taken', isIt)
      el.querySelector('button.self-face')?.setAttribute('aria-pressed', String(isIt))
    }
  }
  protected snapshot(): OptionsIs {
    return this.is
  }
  protected puts(is: OptionsIs): void {
    const wasOther = is.options !== this.is.options && JSON.stringify(is.options) !== JSON.stringify(this.is.options)
    this.is = is
    if (!wasOther) return this.marks()
    this.lays(is)
    this.comes()
    this.space.sized()
  }
  draw(dt: number): void {
    for (const figure of this.figures.values()) figure.draw?.(dt)
  }
  protected override text(): string {
    const { title, asks, options, from, taken } = this.is
    const each = options.map(({ id, name, says, best, but, source }) =>
      [
        `${name}${id === taken ? ' (taken)' : ''}`,
        best,
        ...says.map((is, i) => `${asks[i] ?? ''}: ${is ?? NOT_FOUND}`),
        but && `Not as wanted: ${but}`,
        source && (source.url ?? source.name),
      ]
        .filter(Boolean)
        .join('\n'),
    )
    return [title, ...each, from].filter(Boolean).join('\n\n')
  }
  override get how(): string | null {
    const { how, takes } = this.content
    if (how) return how(this.is)
    return takes ? 'Press another one to go that way.' : null
  }
}
