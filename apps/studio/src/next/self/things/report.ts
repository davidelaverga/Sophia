// What she found out while one was at something else (docs/plans/one-table.md): it grows behind the field, with what she is reading by its name, and
// when it is there it waits to be asked for. The answer is first, then what follows from it, and what was read, each with its page.
import type { News, Space } from '../types.ts'
import { make, Sheet, type About } from './thing.ts'
import './table.css'

export interface ReportSource {
  name: string
  of: string
}
export interface ReportContent extends About {
  title: string
  answer: string
  points: readonly { says: string; why: string }[]
  sources: readonly ReportSource[]
}

export class Report extends Sheet<number> {
  /** What is said of it by its name, while it is put away. */
  news: News | null = null
  private readonly content: ReportContent
  private readonly sources: readonly HTMLElement[]
  /** How many of them were read. */
  read = 0

  constructor(space: Space, { title, answer, points, sources, ...about }: ReportContent) {
    super(space, about, 'self-report', 640)
    this.content = { title, answer, points, sources, ...about }
    this.sources = sources.map(({ name, of }) => make('li', {}, make('strong', {}, name), make('span', {}, of)))
    const all = points.map(({ says, why }) => make('li', {}, make('strong', {}, says), make('span', {}, why)))
    this.el.append(
      make(
        'div',
        { class: 'self-in' },
        make('p', { class: 'self-asked' }, title),
        make('h2', {}, answer),
        make('ul', { class: 'self-points' }, ...all),
        make('section', {}, make('h3', {}, 'What she read'), make('ol', { class: 'self-sources' }, ...this.sources)),
      ),
    )
  }
  /** One more of them was read, or could not be. */
  reads(opened = true): void {
    const el = this.sources[this.read]
    this.read += 1
    el?.toggleAttribute('data-on', true)
    el?.toggleAttribute('data-shut', !opened)
    this.tells(`Page ${String(Math.min(this.read + 1, this.sources.length))} of ${String(this.sources.length)}`)
  }
  tells(says: string | null, isReady = false): void {
    this.news = says === null ? null : { says, isReady }
    this.told()
  }
  /** All of it is there. */
  ready(says: string): void {
    this.el.toggleAttribute('data-made', true)
    this.tells(says, true)
  }
  protected snapshot(): number {
    return this.read
  }
  protected puts(): void {
    // There is one version of what was found.
  }
  protected override text(): string {
    const { title, answer, points, sources } = this.content
    const all = points.map(({ says, why }) => `- ${says} ${why}`)
    return [title, answer, ...all, '', 'Read:', ...sources.map(({ name, of }) => `- ${name}, ${of}`)].join('\n')
  }
}
