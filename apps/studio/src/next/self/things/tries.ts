// Something to be tried (docs/plans/one-table.md): it stands on the page itself, with no paper under it, and is as large as there is room for. One says
// first what one thinks will happen, does it, and sees; what is read off it is counted as it goes.
import type { Space } from '../types.ts'
import type { Figure, Reading } from './figure.ts'
import { make, Sheet, type About } from './thing.ts'
import './table.css'

export interface TriesContent extends About {
  figure: Figure
  reads: readonly Reading[]
  how: string
}
const WIDE = 860

export class Tries extends Sheet<readonly Reading[]> {
  /** It has no paper: it is on the page, and may go over the edge of its place. */
  readonly bare = true
  readonly figure: Figure
  private readonly reads = make('dl', { class: 'self-reads' })
  private readonly byHand: string

  constructor(space: Space, { figure, reads, how, ...about }: TriesContent) {
    super(space, about, 'self-tries', WIDE)
    this.figure = figure
    this.byHand = how
    this.el.append(make('div', { class: 'self-figure' }, figure.el), this.reads)
    this.puts(reads)
  }
  says(name: string, is: string): void {
    const el = this.reads.querySelector(`[data-of="${CSS.escape(name)}"]`)
    if (el && el.textContent !== is) el.textContent = is
  }
  /** It isn't known yet, and is what is asked. */
  asks(name: string, on: boolean): void {
    this.reads.querySelector(`[data-of="${CSS.escape(name)}"]`)?.toggleAttribute('data-asked', on)
  }
  readingOf(name: string): HTMLElement | null {
    return this.reads.querySelector<HTMLElement>(`[data-of="${CSS.escape(name)}"]`)
  }
  protected snapshot(): readonly Reading[] {
    return [...this.reads.querySelectorAll<HTMLElement>('dd')].map((el) => ({
      name: el.dataset['of'] ?? '',
      is: el.textContent,
    }))
  }
  protected puts(reads: readonly Reading[]): void {
    this.reads.replaceChildren(
      ...reads.map(({ name, is }) => make('div', {}, make('dt', {}, name), make('dd', { 'data-of': name }, is))),
    )
  }
  draw(dt: number): void {
    this.figure.draw?.(dt)
  }
  protected override text(): string {
    return this.snapshot()
      .map(({ name, is }) => `${name}: ${is}`)
      .join('\n')
  }
  override get how(): string | null {
    return this.byHand
  }
}
