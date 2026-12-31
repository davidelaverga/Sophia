// Slides she made (docs/plans/real-results.md): one of them is large, and all of them are under it, in their order. What is another since the version before says so, and
// that is where one begins. A slide is a picture of what the file has: it is changed there, or by asking her for it.
import type { Space } from '../types.ts'
import type { DeckIs } from './record.ts'
import { make, Sheet, type About } from './thing.ts'
import './deck.css'

export type DeckContent = About & {
  is: DeckIs
  /** Another one is looked at. */
  onSlide: (id: string) => void
}
type Slide = DeckIs['slides'][number]
const WIDE = 980
/** Which of them are another than before, or weren’t there. */
export function changedIn(is: DeckIs, was: DeckIs | undefined): ReadonlySet<string> {
  if (!was) return new Set()
  const before = new Map(was.slides.map((one) => [one.id, one]))
  const isOther = ({ id, title, says, picture }: Slide): boolean => {
    const one = before.get(id)
    return !one || one.title !== title || one.says !== says || one.picture?.sha256 !== picture?.sha256
  }
  return new Set(is.slides.filter(isOther).map(({ id }) => id))
}
/** Without a picture it says what it has on it. */
const seenAs = ({ title, says, picture }: Slide, alt: string): HTMLElement =>
  picture === null
    ? make('div', { class: 'self-slide-says' }, make('strong', {}, title), make('span', {}, says))
    : make('img', { src: picture.url, alt, decoding: 'async', draggable: 'false' })

export class Deck extends Sheet<DeckIs> {
  readonly keepsShape = true
  private is: DeckIs
  private readonly onSlide: (id: string) => void
  private readonly large = make('div', { class: 'self-slide', role: 'group' })
  private readonly said = make('p', { class: 'self-slide-name', 'aria-live': 'polite' })
  private readonly strip = make('div', { class: 'self-slides', role: 'group', 'aria-label': 'All of them' })
  private changed: ReadonlySet<string> = new Set()
  private one = ''

  constructor(space: Space, { is, onSlide, ...about }: DeckContent) {
    super(space, about, 'self-deck', WIDE)
    this.is = is
    this.onSlide = onSlide
    this.el.append(this.large, this.said, this.strip)
    this.large.addEventListener('click', () => this.steps(1))
    this.el.addEventListener('keydown', (e) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
      if (by === undefined || !(e.target instanceof Element) || !e.target.closest('.self-slides')) return
      e.preventDefault()
      this.steps(by)
      this.strip.querySelector<HTMLElement>('[aria-current]')?.focus()
    })
    this.lays()
  }
  private lays(): void {
    const { slides } = this.is
    this.changed = changedIn(this.is, this.versions[this.at - 1]?.is)
    this.strip.replaceChildren(...slides.map((one, i) => this.small(one, i)))
    // On goes whoever looked at one that is still there; or else to what is another.
    const at =
      slides.find(({ id }) => id === this.one && this.changed.size === 0) ??
      slides.find(({ id }) => this.changed.has(id))
    this.shows(at?.id ?? slides.find(({ id }) => id === this.one)?.id ?? slides[0]?.id ?? '')
  }
  private small(one: Slide, i: number): HTMLElement {
    const isOther = this.changed.has(one.id)
    const name = `${String(i + 1)}. ${one.title}${isOther ? ', changed' : ''}`
    const button = make(
      'button',
      { type: 'button', 'data-slide': one.id, 'data-changed': isOther, 'aria-label': name },
      seenAs(one, ''),
    )
    button.addEventListener('click', () => this.goes(one.id))
    return button
  }
  private shows(id: string): void {
    const at = this.is.slides.findIndex((one) => one.id === id)
    const one = this.is.slides[at]
    if (!one) return
    const isBack = at < this.is.slides.findIndex((is) => is.id === this.one)
    this.one = id
    this.large.toggleAttribute('data-back', isBack)
    this.large.replaceChildren(seenAs(one, one.says ?? one.title))
    this.said.replaceChildren(
      make('b', {}, String(at + 1)),
      ` ${one.title.replaceAll('\n', ' ')}`,
      this.changed.has(id) ? make('i', {}, 'Changed') : '',
    )
    for (const el of this.strip.children) {
      const isIt = el.getAttribute('data-slide') === id
      if (isIt) el.setAttribute('aria-current', 'true')
      else el.removeAttribute('aria-current')
      if (isIt && el instanceof HTMLElement) this.rolls(el)
    }
  }
  /** Where they have no room beside each other they are rolled, and nothing else of the page is. */
  private rolls(el: HTMLElement): void {
    this.strip.scrollTo({ left: el.offsetLeft - (this.strip.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' })
  }
  private goes(id: string): void {
    if (id === this.one) return
    this.shows(id)
    this.onSlide(id)
  }
  private steps(by: number): void {
    const { slides } = this.is
    const next = slides[slides.findIndex(({ id }) => id === this.one) + by]
    if (next) this.goes(next.id)
  }
  /** The one that is large. */
  get slide(): string {
    return this.one
  }

  protected snapshot(): DeckIs {
    return this.is
  }
  protected puts(is: DeckIs): void {
    const isSame = JSON.stringify(is) === JSON.stringify(this.is)
    this.is = is
    // The version before it may be another too: what is said to have changed is by that.
    if (!isSame || this.changed.size > 0 || this.versions.length > 1) this.lays()
  }
  protected override text(): string {
    return [
      this.is.title,
      ...this.is.slides.map(({ title, says }, i) => `${String(i + 1)}. ${[title, says].filter(Boolean).join('\n')}`),
    ].join('\n\n')
  }
  override save(): void {
    const { file } = this.is
    if (file) make('a', { href: file.url, download: file.name }).click()
    else super.save()
  }
}
