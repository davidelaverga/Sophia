// All that is needed to make it (docs/plans/one-table.md): the sheets one cuts along, at their real size, what to get, and a folder a coding tool can
// go on from. It is taken with one; nothing of it is sent anywhere.
import type { Space } from '../types.ts'
import { make, saveFile, Sheet, type About } from './thing.ts'
import './table.css'

export interface ReadySheet {
  name: string
  size: string
  /** What is cut out of it, drawn at its real size. */
  svg: string
}
export interface ReadyContent extends About {
  title: string
  sheets: readonly ReadySheet[]
  gets: readonly string[]
  /** For a coding tool: what is in the folder, and what it is told. */
  files: readonly { name: string; says: string }[]
  brief: string
}

export class Ready extends Sheet<null> {
  private readonly content: ReadyContent

  constructor(space: Space, { title, sheets, gets, files, brief, ...about }: ReadyContent) {
    super(space, about, 'self-ready', 800)
    this.content = { title, sheets, gets, files, brief, ...about }
    const cuts = sheets.map(({ name, size, svg }) => {
      // As a picture: nothing in it can do anything.
      const picture = make('img', { class: 'self-cut', src: `data:image/svg+xml,${encodeURIComponent(svg)}`, alt: '' })
      const button = make('button', { type: 'button', 'aria-label': `Save ${name}, ${size}` }, picture)
      button.append(make('strong', {}, name), make('span', {}, size))
      button.addEventListener('click', () => this.saves(name, svg))
      return button
    })
    const hands = [make('h3', {}, 'For your hands'), make('div', { class: 'self-cuts' }, ...cuts)]
    const list = make('ul', {}, ...gets.map((one) => make('li', {}, one)))
    const tool = files.map(({ name, says }) => make('li', {}, make('strong', {}, name), make('span', {}, says)))
    this.el.append(
      make(
        'div',
        { class: 'self-in' },
        make('h2', {}, title),
        make('section', {}, ...hands, list),
        make('section', { class: 'self-folder' }, make('h3', {}, 'For Claude Code'), make('ul', {}, ...tool)),
      ),
    )
  }
  private saves(name: string, svg: string): void {
    saveFile(`${name}.svg`, new Blob([svg], { type: 'image/svg+xml' }))
  }
  /** Each piece of it comes by itself. */
  comes(): readonly HTMLElement[] {
    return [...this.el.querySelectorAll<HTMLElement>('.self-cuts button, li, .self-folder')]
  }
  protected snapshot(): null {
    return null
  }
  protected puts(): void {
    // It is made anew, and not changed.
  }
  protected override text(): string {
    return this.content.brief
  }
  override save(): void {
    for (const { name, svg } of this.content.sheets) this.saves(name, svg)
  }
  override get how(): string | null {
    return 'Copy takes what to tell Claude Code. Nothing was sent.'
  }
}
