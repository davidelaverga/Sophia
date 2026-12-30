// All that is needed to make it (docs/plans/one-table.md): pictures of it, or sheets one cuts along at their real size; what has to be got, done or checked; and a folder
// a coding tool can go on from. It is made from what was built, so where that changes it is drawn again, and the one before is kept. It is taken with one; nothing
// of it is sent anywhere.
import type { News, Space, Who } from '../types.ts'
import { fold } from './fold.ts'
import { make, saveFile, Sheet, type About } from './thing.ts'
import './table.css'

export interface ReadySheet {
  id: string
  name: string
  size: string
  /** What is cut out of it, drawn at its real size: it is saved by a press. Left out of what is only looked at. */
  svg?: string
  /** What is seen of it here, small. */
  picture: string
}
export interface ReadyList {
  name: string
  items: readonly string[]
}
export interface ReadyIs {
  title: string
  /** What it is for. */
  goal: string | null
  /** What is over the pictures; null where they say it themselves. */
  sheetsAre: string | null
  sheets: readonly ReadySheet[]
  lists: readonly ReadyList[]
  /** For a coding tool: what is in the folder, and where it is taken from. */
  folder: { name: string; files: readonly { name: string; says: string }[]; url: string | null }
  /** What such a tool is told. */
  brief: string
}
export type ReadyContent = About & { is: ReadyIs; how?: string }
/** So long what was drawn again is told from the rest. */
const SEEN = 3200
/** A list with as few and as short things as that is seen whole. */
const [FEW, SHORT] = [4, 60]
const isShort = ({ items }: ReadyList): boolean => items.length <= FEW && items.every((one) => one.length <= SHORT)

const listIn = ({ name, items }: ReadyList): HTMLElement =>
  make(
    'section',
    { class: 'self-list' },
    make('h3', {}, name),
    make('ul', {}, ...items.map((one) => make('li', {}, one))),
  )
/** A long one is a line: its name, how many there are, and the first of them. */
function longIn({ name, items }: ReadyList): HTMLElement {
  const [first = '', ...rest] = items
  const says = rest.length > 0 ? [`${name} `, make('i', {}, String(items.length))] : [name]
  return fold({
    says,
    why: [first],
    rest: rest.length > 0 ? [make('ul', {}, ...rest.map((one) => make('li', {}, one)))] : [],
  })
}
function folderIn({ name, files, url }: ReadyIs['folder']): HTMLElement {
  const all = files.map((one) => make('li', {}, make('strong', {}, one.name), make('span', {}, one.says)))
  const takes = url === null ? null : make('a', { href: url, download: '' }, 'Download the folder')
  return make('section', { class: 'self-folder' }, make('h3', {}, name), takes, make('ul', {}, ...all))
}
const cutIn = ({ id, name, size, svg, picture: seen }: ReadySheet, saves: () => void): HTMLElement => {
  const within = [
    make('img', { class: 'self-cut', src: seen, alt: '' }),
    make('strong', {}, name),
    make('span', {}, size),
  ]
  if (svg === undefined) return make('div', { 'data-cut': id }, ...within)
  const button = make('button', { type: 'button', 'data-cut': id, 'aria-label': `Save ${name}, ${size}` }, ...within)
  button.addEventListener('click', saves)
  return button
}
const savesCut = ({ name, svg }: ReadySheet): void => {
  if (svg !== undefined) saveFile(`${name}.svg`, new Blob([svg], { type: 'image/svg+xml' }))
}
/** All of it, for wherever it is hung in. */
export function readyIn({ title, goal, sheetsAre, sheets, lists, folder }: ReadyIs): HTMLElement {
  const [short, long] = [lists.filter(isShort), lists.filter((one) => !isShort(one))]
  const cuts = make('div', { class: 'self-cuts' }, ...sheets.map((one) => cutIn(one, () => savesCut(one))))
  cuts.toggleAttribute('data-many', sheets.length > FEW)
  // One or two of them are no larger than three.
  cuts.style.setProperty('--many', String(Math.max(3, sheets.length)))
  return make(
    'div',
    { class: 'self-in', 'data-long': long.length > 0 },
    make('header', {}, make('h2', {}, title), make('p', { class: 'self-lead' }, goal)),
    sheets.length > 0
      ? make('section', { class: 'self-hands' }, sheetsAre === null ? null : make('h3', {}, sheetsAre), cuts)
      : null,
    make(
      'div',
      { class: 'self-lists' },
      long.length > 0 ? make('ul', { class: 'self-points' }, ...long.map(longIn)) : null,
      ...short.map(listIn),
    ),
    folderIn(folder),
  )
}
export const readySays = ({ title, goal, lists, brief }: ReadyIs): string =>
  brief ||
  [title, goal, ...lists.map(({ name, items }) => [name, ...items.map((one) => `- ${one}`)].join('\n'))]
    .filter(Boolean)
    .join('\n\n')

export class Ready extends Sheet<ReadyIs> {
  /** What is said of it by its name, while it is put away. */
  news: News | null = null
  private is: ReadyIs
  private readonly says: string
  /** All of it was seen to come. */
  private there = false

  constructor(space: Space, { is, how = 'Nothing was sent. You take it along yourself.', ...about }: ReadyContent) {
    super(space, about, 'self-ready', 820)
    this.is = is
    this.says = how
    this.el.append(readyIn(is))
  }
  private draws(is: ReadyIs): void {
    this.is = is
    this.el.replaceChildren(readyIn(is))
    if (this.there) this.allThere()
  }

  /* ── As it comes ── */
  sheet(id: string): HTMLElement | null {
    return this.el.querySelector<HTMLElement>(`[data-cut="${CSS.escape(id)}"]`)
  }
  picture(id: string): HTMLImageElement | null {
    return this.sheet(id)?.querySelector('img') ?? null
  }
  /** Each piece of it comes by itself. */
  pieces(what: 'sheets' | 'list' | 'folder'): readonly HTMLElement[] {
    const of = {
      sheets: '.self-cuts > *',
      list: '.self-lists > ul > li, .self-list li',
      folder: '.self-folder, .self-folder li',
    }
    return [...this.el.querySelectorAll<HTMLElement>(of[what])]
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
    if (JSON.stringify(is) !== JSON.stringify(this.is)) this.draws(is)
  }
  protected override text(): string {
    return readySays(this.is)
  }
  override save(): void {
    const { url } = this.is.folder
    if (url === null) for (const one of this.is.sheets) savesCut(one)
    else this.el.querySelector<HTMLElement>('.self-folder a')?.click()
  }
  override get how(): string | null {
    return this.isLast ? this.says : null
  }
}
