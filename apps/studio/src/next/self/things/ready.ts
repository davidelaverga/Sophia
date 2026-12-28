// All that is needed to make it (docs/plans/one-table.md): the sheets one cuts along, at their real size, what to get, and a folder a coding tool can
// go on from. It is made from what was built, so where that changes it is drawn again, and the one before is kept. It is taken with one; nothing
// of it is sent anywhere.
import type { News, Space, Who } from '../types.ts'
import { make, saveFile, Sheet, type About } from './thing.ts'
import './table.css'

export interface ReadySheet {
  id: string
  name: string
  size: string
  /** What is cut out of it, drawn at its real size. */
  svg: string
  /** The same as it is seen here, small: its lines are as thick as they have to be for that. */
  picture: string
}
export interface ReadyIs {
  sheets: readonly ReadySheet[]
  gets: readonly string[]
  /** For a coding tool: what is in the folder, and what it is told. */
  files: readonly { name: string; says: string }[]
  brief: string
}
export type ReadyContent = About & ReadyIs & { title: string }
// As a picture: nothing in it can do anything.
const drawn = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`
/** So long what was drawn again is told from the rest. */
const SEEN = 3200

export class Ready extends Sheet<ReadyIs> {
  /** What is said of it by its name, while it is put away. */
  news: News | null = null
  private is: ReadyIs
  private readonly cuts = make('div', { class: 'self-cuts' })
  private readonly list = make('ul')
  private readonly tool = make('ul')
  /** All of it was seen to come. */
  private there = false

  constructor(space: Space, { title, sheets, gets, files, brief, ...about }: ReadyContent) {
    super(space, about, 'self-ready', 820)
    this.is = { sheets, gets, files, brief }
    const folder = make('section', { class: 'self-folder' }, make('h3', {}, 'For Claude Code'), this.tool)
    const hands = make('section', {}, make('h3', {}, 'For your hands'), this.cuts)
    const shops = make('section', {}, make('h3', {}, 'What to get'), this.list)
    this.el.append(make('div', { class: 'self-in' }, make('h2', {}, title), hands, shops, folder))
    this.draws(this.is)
  }
  private cut({ id, name, size, svg, picture: seen }: ReadySheet): HTMLElement {
    const picture = make('img', { class: 'self-cut', src: drawn(seen), alt: '' })
    const button = make('button', { type: 'button', 'data-cut': id, 'aria-label': `Save ${name}, ${size}` }, picture)
    button.append(make('strong', {}, name), make('span', {}, size))
    button.addEventListener('click', () => this.saves(name, svg))
    return button
  }
  private draws({ sheets, gets, files }: ReadyIs): void {
    this.cuts.replaceChildren(...sheets.map((one) => this.cut(one)))
    this.list.replaceChildren(...gets.map((one) => make('li', {}, one)))
    this.tool.replaceChildren(
      ...files.map(({ name, says }) => make('li', {}, make('strong', {}, name), make('span', {}, says))),
    )
    if (this.there) this.allThere()
  }
  private saves(name: string, svg: string): void {
    saveFile(`${name}.svg`, new Blob([svg], { type: 'image/svg+xml' }))
  }

  /* ── As it comes ── */
  sheet(id: string): HTMLElement | null {
    return this.cuts.querySelector<HTMLElement>(`[data-cut="${CSS.escape(id)}"]`)
  }
  picture(id: string): HTMLImageElement | null {
    return this.sheet(id)?.querySelector('img') ?? null
  }
  /** Each piece of it comes by itself. */
  pieces(what: 'sheets' | 'list' | 'folder'): readonly HTMLElement[] {
    const of = { sheets: this.cuts, list: this.list, folder: this.tool }[what]
    const all = [...of.querySelectorAll<HTMLElement>(':scope > *')]
    const folder = this.el.querySelector<HTMLElement>('.self-folder')
    return what === 'folder' && folder ? [folder, ...all] : all
  }
  allThere(): void {
    this.there = true
    for (const what of ['sheets', 'list', 'folder'] as const)
      for (const el of this.pieces(what)) el.toggleAttribute('data-on', true)
  }

  get brief(): string {
    return this.is.brief
  }

  /* ── What it is made from is another ── */
  /** Drawn again: what is not as it was is told from the rest for a while, and the one before is kept. */
  becomes(next: ReadyIs, by: Who, what: string): void {
    const was = new Map(this.is.sheets.map((one) => [one.id, one.svg]))
    this.is = next
    this.there = true
    this.draws(next)
    this.keep(by, what)
    for (const { id, svg } of next.sheets) {
      const el = this.sheet(id)
      if (!el || was.get(id) === svg) continue
      el.toggleAttribute('data-new', true)
      setTimeout(() => el.removeAttribute('data-new'), SEEN)
    }
  }
  tells(says: string | null): void {
    this.news = says === null ? null : { says, isReady: true }
    this.told()
  }
  protected snapshot(): ReadyIs {
    return this.is
  }
  protected puts(is: ReadyIs): void {
    this.is = is
    this.draws(is)
  }
  protected override text(): string {
    return this.is.brief
  }
  override save(): void {
    for (const { name, svg } of this.is.sheets) this.saves(name, svg)
  }
  override get how(): string | null {
    return this.isLast ? 'Print them as they are: each fits a page. Nothing was sent.' : null
  }
}
