// What she found out (docs/plans/one-table.md): the answer first and large, why under it, and what she read, page by page. Each page is there as she
// opens it, and one that couldn't be opened is said too. Of a long one each part is a line, and opens in its place (docs/plans/real-results.md).
import type { News, Space } from '../types.ts'
import { blocksIn, wordsIn } from './blocks.ts'
import { fold } from './fold.ts'
import { plainOf, type ReportIs, type ReportSource } from './read-report.ts'
import { make, Sheet, type About } from './thing.ts'
import './table.css'

export type ReportContent = About & { is: ReportIs }
/** A longer answer than that isn’t written as large. */
const LONG = 64
/** So many pages stand under each other; more of them are two beside each other. */
const MANY = 6

const sourceIn = ({ name, of, url, n }: ReportSource): HTMLElement => {
  const words = make('strong', {}, name)
  const link = { href: url, target: '_blank', rel: 'noreferrer noopener' }
  const number = n === undefined ? null : make('sup', {}, String(n))
  return make('li', {}, number, url === undefined ? words : make('a', link, words), make('span', {}, of))
}
/** All of it, for wherever it is hung in. */
export function reportIn({ title, answer, lead, points, sources, file }: ReportIs): HTMLElement {
  const all = points.map(({ says, why, rest }) =>
    fold({ says: wordsIn(says), why: wordsIn(why), rest: blocksIn(rest) }),
  )
  const read = make('ol', { class: 'self-sources', 'data-many': sources.length > MANY }, ...sources.map(sourceIn))
  return make(
    'div',
    { class: 'self-in' },
    make('p', { class: 'self-asked' }, title),
    make('h2', { 'data-long': plainOf(answer).length > LONG }, ...wordsIn(answer)),
    lead.length > 0 ? make('div', { class: 'self-lead' }, ...blocksIn(lead)) : null,
    make('ul', { class: 'self-points' }, ...all),
    sources.length > 0 ? make('section', {}, make('h3', {}, 'What she read'), read) : null,
    file
      ? make('p', { class: 'self-file' }, make('a', { href: file.url, download: file.name }, `Download “${file.name}”`))
      : null,
  )
}
const wordsOf = (blocks: ReportIs['lead']): string =>
  blocksIn(blocks)
    .map((el) => el.textContent)
    .join('\n')
export function reportSays({ title, answer, lead, points, sources }: ReportIs): string {
  const all = points.map(({ says, why, rest }) =>
    [plainOf(says), plainOf(why), wordsOf(rest)].filter(Boolean).join('\n'),
  )
  const read = sources.map(({ name, of, url }) => `- ${[name, of, url].filter(Boolean).join(', ')}`)
  return [title, plainOf(answer), wordsOf(lead), ...all, sources.length > 0 ? ['Read:', ...read].join('\n') : '']
    .filter(Boolean)
    .join('\n\n')
}

export class Report extends Sheet<ReportIs> {
  /** What is said of it by its name, while it is put away. */
  news: News | null = null
  private is: ReportIs
  /** How many of them were read. */
  read = 0

  constructor(space: Space, { is, ...about }: ReportContent) {
    super(space, about, 'self-report', 640)
    this.is = is
    this.el.append(reportIn(is))
  }
  private get sources(): readonly HTMLElement[] {
    return [...this.el.querySelectorAll<HTMLElement>('.self-sources > li')]
  }
  /** One more of them was read, or could not be. */
  reads(opened = true): void {
    const { sources } = this
    const el = sources[this.read]
    this.read += 1
    el?.toggleAttribute('data-on', true)
    el?.toggleAttribute('data-shut', !opened)
    this.tells(`Page ${String(Math.min(this.read + 1, sources.length))} of ${String(sources.length)}`)
  }
  tells(says: string | null, isReady = false): void {
    this.news = says === null ? null : { says, isReady }
    this.told()
  }
  /** All of it is there. */
  ready(says: string | null): void {
    this.el.toggleAttribute('data-made', true)
    this.tells(says, true)
  }
  protected snapshot(): ReportIs {
    return this.is
  }
  protected puts(is: ReportIs): void {
    // What one opened of it stays open where nothing of it is another.
    if (JSON.stringify(is) === JSON.stringify(this.is)) return
    this.is = is
    this.el.replaceChildren(reportIn(is))
    this.space.sized()
  }
  protected override text(): string {
    return reportSays(this.is)
  }
  /** As it was laid out to be printed, where there is that; or else as it is written. */
  override save(): void {
    const file = this.el.querySelector<HTMLElement>('.self-file a')
    if (file) file.click()
    else super.save()
  }
}
