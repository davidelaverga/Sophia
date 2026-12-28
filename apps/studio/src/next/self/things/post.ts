// A card (docs/plans/one-table.md): both its sides at once, with words on the picture that are moved by hand; and, where it is to go to somebody, what the
// mail needs besides, under it. She can make it ready and no more: it only goes when a person presses Send, and can still be stopped then.
import type { Space } from '../types.ts'
import type { Figure } from './figure.ts'
import { make, Sheet, type About } from './thing.ts'
import './post.css'

export interface PostIs {
  /** On the picture, and where they are on it, 0…1. */
  words: string
  at: { x: number; y: number }
  back: readonly string[]
}
export interface Mail {
  to: string
  name: string
  subject: string
}
export type Goes = 'card' | 'mail' | 'going' | 'gone'
export interface PostContent extends About, PostIs {
  figure: Figure
  /** Pressed by a person, and by nobody else; and stopped again. */
  sends: () => void
  stops: () => void
  /** The words were written, or moved, by hand. */
  onWords: () => void
}
const between = (x: number, least: number, most: number) => Math.min(most, Math.max(least, x))

export class Post extends Sheet<PostIs> {
  readonly figure: Figure
  private is: PostIs
  private readonly content: PostContent
  private readonly words = make('p', {
    class: 'self-lettering',
    contenteditable: 'plaintext-only',
    spellcheck: 'false',
  })
  private readonly front: HTMLElement
  private readonly back = make('div', { class: 'self-side-back' })
  private readonly mail = make('div', { class: 'self-mail', hidden: true })
  private readonly to = make('b')
  private readonly subject = make('input', { type: 'text', 'aria-label': 'Subject' })
  private readonly said = make('p', { class: 'self-sub', role: 'status' })
  private readonly send = make('button', { type: 'button', class: 'self-main' }, 'Send')
  private readonly stop = make('button', { type: 'button', hidden: true }, 'Stop it')
  private state: Goes = 'card'

  constructor(space: Space, content: PostContent) {
    super(space, content, 'self-post', 900)
    this.content = content
    this.figure = content.figure
    this.is = { words: content.words, at: content.at, back: content.back }
    this.words.ariaLabel = 'The words on the picture'
    this.front = make('div', { class: 'self-figure' }, content.figure.el, this.words)
    const [to, subject] = [
      make('div', {}, make('span', {}, 'To'), this.to),
      make('label', {}, make('span', {}, 'Subject'), this.subject),
    ]
    this.mail.append(to, subject, make('div', { class: 'self-goes-by' }, this.said, this.stop, this.send))
    this.send.addEventListener('click', () => content.sends())
    this.stop.addEventListener('click', () => content.stops())
    this.words.addEventListener('blur', () => this.isWritten())
    this.words.addEventListener('pointerdown', (e) => this.grab(e))
    this.el.append(
      make('div', { class: 'self-in' }, make('div', { class: 'self-sides' }, this.front, this.back), this.mail),
    )
    this.puts(this.is)
  }
  get goes(): Goes {
    return this.state
  }
  /* ── The words on it ── */
  private isWritten(): void {
    const words = this.words.textContent.trim()
    if (words === this.is.words) return
    this.is = { ...this.is, words }
    this.content.onWords()
  }
  /** As much of them is there: she writes them. */
  writes(words: string): void {
    this.is = { ...this.is, words }
    this.words.textContent = words
  }
  /** Taken by the hand they go with it, and are written in where they are only pressed. */
  private grab(e: PointerEvent): void {
    if (e.button !== 0 || this.space.busy()) return
    const [box, from] = [this.front.getBoundingClientRect(), { x: e.clientX, y: e.clientY, at: this.is.at }]
    let far = false
    const move = (m: PointerEvent) => {
      const by = { x: m.clientX - from.x, y: m.clientY - from.y }
      far ||= Math.hypot(by.x, by.y) > 5
      if (!far) return
      m.preventDefault()
      this.words.blur()
      this.stands({
        x: between(from.at.x + by.x / box.width, 0.16, 0.84),
        y: between(from.at.y + by.y / box.height, 0.1, 0.9),
      })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (far) this.content.onWords()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  private stands(at: PostIs['at']): void {
    this.is = { ...this.is, at }
    this.words.style.left = `${(at.x * 100).toFixed(2)}%`
    this.words.style.top = `${(at.y * 100).toFixed(2)}%`
  }
  piece(what: 'front' | 'words' | 'back' | 'mail' | 'send'): HTMLElement {
    return { front: this.front, words: this.words, back: this.back, mail: this.mail, send: this.send }[what]
  }
  /** The other side of it is there. */
  turns(): void {
    this.back.toggleAttribute('data-on', true)
  }

  /* ── It goes to somebody ── */
  readiesMail({ to, name, subject }: Mail): void {
    this.to.replaceChildren(name, make('span', {}, to))
    this.subject.value = subject
    this.mail.hidden = false
    this.isGoing('mail', 'It goes as a picture, with both its sides.')
    this.space.sized()
  }
  isGoing(goes: Goes, says: string): void {
    this.state = goes
    this.said.textContent = says
    this.send.hidden = goes !== 'mail'
    this.stop.hidden = goes !== 'going'
    this.el.dataset['goes'] = goes
  }

  protected snapshot(): PostIs {
    return this.is
  }
  protected puts(is: PostIs): void {
    this.is = is
    this.words.textContent = is.words
    this.stands(is.at)
    this.back.replaceChildren(...is.back.map((one) => make('p', {}, one)))
  }
  draw(dt: number): void {
    this.figure.draw?.(dt)
  }
  protected override text(): string {
    return [this.is.words, ...this.is.back].join('\n\n')
  }
  override get how(): string | null {
    return 'Drag the words to where you want them, or write others.'
  }
}
