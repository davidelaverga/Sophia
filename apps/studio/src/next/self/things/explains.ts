// A page that explains (docs/plans/one-table.md): she leads through it as she speaks, so each piece of it comes when she is there; what moves on it is
// moved by her words and by hand. Under it is all there is of the subject, a part to each page, and any of them is one press away.
import type { Space } from '../types.ts'
import type { Figure, Reading } from './figure.ts'
import { make, Sheet, type About } from './thing.ts'
import './table.css'

/** One part of the subject: behind, this one, or still to come. */
export interface SubjectPart {
  id: string
  name: string
}
export interface ExplainsPage {
  part: string
  title: string
  lead: string
  reads: readonly Reading[]
}
export interface ExplainsContent extends About {
  figure: Figure
  parts: readonly SubjectPart[]
  page: ExplainsPage
  /** What it rests on, said under it. */
  from: string
  /** Another part was asked for by hand. */
  onPart: (id: string) => void
}
type Piece = 'title' | 'figure' | 'reads' | 'parts'
const WIDE = 720

export class Explains extends Sheet<ExplainsPage> {
  readonly figure: Figure
  private page: ExplainsPage
  private readonly heading = make('h2')
  private readonly lead = make('p', { class: 'self-lead' })
  private readonly reads = make('dl', { class: 'self-reads' })
  private readonly parts: HTMLElement
  private readonly pieces: Readonly<Record<Piece, HTMLElement>>
  private readonly done = new Set<string>()

  constructor(space: Space, { figure, parts, page, from, onPart, ...about }: ExplainsContent) {
    super(space, about, 'self-explains', WIDE)
    this.figure = figure
    this.page = page
    const all = parts.map(({ id, name }) => {
      const button = make('button', { type: 'button', 'data-part': id }, name)
      button.addEventListener('click', () => onPart(id))
      return make('li', {}, button)
    })
    this.parts = make('nav', { class: 'self-parts', 'aria-label': 'All of it' }, make('ol', {}, ...all))
    this.pieces = {
      title: make('header', {}, this.heading, this.lead),
      figure: make('div', { class: 'self-figure' }, figure.el),
      reads: this.reads,
      parts: make('footer', {}, this.parts, make('p', { class: 'self-sub' }, from)),
    }
    this.el.append(make('div', { class: 'self-in' }, ...Object.values(this.pieces)))
    this.puts(page)
  }

  /* ── As she leads through it ── */
  comes(...pieces: readonly Piece[]): void {
    for (const piece of pieces) this.pieces[piece].toggleAttribute('data-on', true)
  }
  /** Where a piece of it is, for her light. */
  piece(piece: Piece): HTMLElement {
    return this.pieces[piece]
  }
  /** What is read off it now. */
  says(name: string, is: string): void {
    const el = this.reads.querySelector(`[data-of="${CSS.escape(name)}"]`)
    if (el && el.textContent !== is) el.textContent = is
  }
  /** That part was gone through. */
  went(part: string): void {
    this.done.add(part)
    this.marks()
  }
  /** On to another part, on the same page: what it says is another, and what is drawn on it goes on. */
  turnsTo(page: ExplainsPage): void {
    this.went(this.page.part)
    this.puts(page)
  }
  get part(): string {
    return this.page.part
  }
  private marks(): void {
    for (const button of this.parts.querySelectorAll('button')) {
      const id = button.dataset['part'] ?? ''
      if (id === this.page.part) button.setAttribute('aria-current', 'step')
      else button.removeAttribute('aria-current')
      button.toggleAttribute('data-done', this.done.has(id))
    }
  }

  protected snapshot(): ExplainsPage {
    return this.page
  }
  protected puts(page: ExplainsPage): void {
    this.page = page
    this.heading.textContent = page.title
    this.lead.textContent = page.lead
    this.reads.replaceChildren(
      ...page.reads.map(({ name, is }) => make('div', {}, make('dt', {}, name), make('dd', { 'data-of': name }, is))),
    )
    this.marks()
  }
  draw(dt: number): void {
    this.figure.draw?.(dt)
  }
  protected override text(): string {
    const { title, lead, reads } = this.page
    return [title, lead, ...reads.map(({ name, is }) => `${name}: ${is}`)].join('\n')
  }
  override get how(): string | null {
    return 'Turn the small one by hand.'
  }
}
