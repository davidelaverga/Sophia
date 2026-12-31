// What the things Sophia makes have in common (docs/plans/personal-face-to-face.md): how one is built on the page, the versions it keeps
// with who left each like that, and how it is taken out of here. What one is used as is its own: a letter, a weekend, a picture, a list.
import type { Look } from '../taste.ts'
import { checkedSays, mendsOf, type Mends } from './check.ts'
import type { CheckIs } from './record.ts'
import type { News, Rests, Space, Thing, Version, Who } from '../types.ts'
import '../../theme/self.css'
import './things.css'

type Attribute = string | number | boolean | null | undefined
/** An element with what it has: an attribute that is `true` is only there, and one that is `false` or nothing isn't. */
export function make<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  attributes: Readonly<Record<string, Attribute>> = {},
  ...within: readonly (Node | string | null)[]
): HTMLElementTagNameMap[Tag] {
  const el = document.createElement(tag)
  for (const [name, is] of Object.entries(attributes)) {
    if (is === true) el.setAttribute(name, '')
    else if (is !== false && is !== null && is !== undefined) el.setAttribute(name, String(is))
  }
  el.append(...within.filter((one) => one !== null))
  return el
}

/** Long enough for the browser to have taken it. */
const TAKEN = 4000
export function saveFile(name: string, blob: Blob): void {
  const href = URL.createObjectURL(blob)
  make('a', { href, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(href), TAKEN)
}

/** What is said of any of them where it is made. */
export interface About {
  id: string
  name: string
  /** What it is called as a file. */
  file: string
  made?: Date | undefined
}

/** Whether what is seen was checked, and what can be done where it wasn't: said under it, for as long as that version is seen. */
class CheckLine {
  private readonly el = make('footer', { class: 'self-checked self-check-line' })
  private of: readonly (CheckIs | null)[] = []
  private mends: ((what: Mends) => void) | null = null

  has(of: readonly (CheckIs | null)[], mends: ((what: Mends) => void) | null): void {
    this.of = of
    this.mends = mends
  }
  draws(at: number, on: HTMLElement): void {
    const check = this.of[at] ?? null
    if (check === null) return this.el.remove()
    const mend = this.mends ? mendsOf(check) : null
    const button = mend && make('button', { type: 'button' }, mend.label)
    button?.addEventListener('click', () => mend && this.mends?.(mend.does))
    this.el.replaceChildren(make('p', { role: 'status' }, checkedSays(check)), ...(button ? [button] : []))
    if (on.lastElementChild !== this.el) on.append(this.el)
  }
}

export abstract class Sheet<Is> implements Thing {
  readonly id: string
  name: string
  readonly el: HTMLElement
  /** How wide it is laid out; more of it can need more. */
  wide: number
  readonly made: Date
  readonly versions: Version<Is>[] = []
  at = -1
  compares = false
  rests: Rests | null = null
  look: Look | null = null
  /** What is said of it by its name, while it is put away. */
  news: News | null = null
  protected readonly space: Space
  protected file: string

  constructor(space: Space, { id, name, file, made }: About, look: string, wide: number) {
    this.space = space
    this.id = id
    this.name = name
    this.file = file
    this.wide = wide
    this.made = made ?? new Date()
    this.el = make('article', { class: `self-thing self-made ${look}`, 'data-id': id, 'aria-label': name })
  }

  /** How it is now, to be kept. */
  protected abstract snapshot(): Is
  /** It is seen as it was then. */
  protected abstract puts(is: Is): void
  /** What it says, in plain words. */
  protected text(): string {
    return this.name
  }

  protected get now(): Is | undefined {
    return this.versions[this.at]?.is
  }
  protected get isLast(): boolean {
    return this.versions.length > 0 && this.at === this.versions.length - 1
  }
  get comparable(): boolean {
    return false
  }
  get how(): string | null {
    return null
  }

  wears(look: Look): void {
    this.look = look
    this.el.dataset['paper'] = look.paper
    this.el.dataset['letters'] = look.letters
    this.told()
  }
  isNews(news: News | null): void {
    if (this.news === news) return
    this.news = news
    this.told()
  }
  stays(rests: Rests | null): void {
    this.rests = rests
    if (rests) this.el.dataset['rests'] = rests
    else delete this.el.dataset['rests']
    this.told()
  }
  keep(by: Who, what: string): void {
    this.adds({ by, what, is: this.snapshot(), when: new Date() })
  }
  /** The last one there is, and the one that is seen. */
  protected adds(version: Version<Is>): void {
    this.versions.push(version)
    this.at = this.versions.length - 1
    this.el.removeAttribute('data-old')
    this.told()
  }
  protected told(): void {
    this.space.kept(this)
  }

  show(at: number): void {
    const version = this.versions[at]
    if (!version) return
    this.at = at
    this.compares = false
    this.el.toggleAttribute('data-old', !this.isLast)
    this.puts(version.is)
    this.line.draws(at, this.el)
  }
  private readonly line = new CheckLine()
  /** Whether each of its versions was checked, where somebody does that. */
  isChecked(checks: readonly (CheckIs | null)[], mends: ((what: Mends) => void) | null): void {
    this.line.has(checks, mends)
    this.line.draws(this.at, this.el)
  }
  /** Where it is kept elsewhere that is told as well: which of them is to be the last one again. */
  wentBack: ((to: number) => void) | null = null
  /** It is kept elsewhere, and is as it is there: whoever looks at an earlier one goes on looking at it. */
  hasVersions(all: readonly Version<Is>[]): void {
    const wasLast = this.at === this.versions.length - 1
    this.versions.splice(0, this.versions.length, ...all)
    this.at = wasLast ? all.length - 1 : Math.min(this.at, all.length - 1)
    this.el.toggleAttribute('data-old', !this.isLast)
    if (this.now !== undefined) this.puts(this.now)
    this.told()
  }
  goBack(): void {
    const version = this.versions[this.at]
    if (!version || this.isLast) return
    const to = this.at
    const what = `You went back to version ${String(this.at + 1)}`
    this.adds({ by: 'you', what, is: structuredClone(version.is), when: new Date() })
    this.show(this.versions.length - 1)
    this.wentBack?.(to)
  }
  undo(): void {
    // The first is what there is of it: without that there would be nothing to see.
    if (this.versions.length < 2) return
    this.versions.pop()
    this.show(this.versions.length - 1)
  }

  compare(_on: boolean): void {
    this.compares = false
  }
  open(_on: boolean): void {
    // Only what is written in has to be opened for it: what is moved or pressed asks the space as it is taken.
  }
  async copy(): Promise<void> {
    await navigator.clipboard.writeText(this.text())
  }
  save(): void {
    saveFile(this.file, new Blob([this.text()], { type: 'text/plain' }))
  }
}
