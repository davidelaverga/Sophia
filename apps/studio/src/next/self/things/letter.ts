// A letter Sophia writes with the person's own words: it is written word by word by whoever tells it, and then it is written in. What the
// person said is marked, and so is what was only her idea. One paragraph is changed and the rest is as it was. It never goes anywhere.
import type { Hour, Space, Version } from '../types.ts'
import { bothSides, Card, type Picture, type Side } from './card.ts'
import { changed } from './changed.ts'
import { Sea } from './sea.ts'
import { make, saveFile, Sheet, type About } from './thing.ts'

export interface Part {
  t: string
  /** The person said it themselves: in which of their lines. */
  from?: string
}
export interface Paragraph {
  id: string
  parts: readonly Part[]
  /** She thought of it: nobody said it. */
  idea?: boolean
}
/** Other ways to say a paragraph. */
export type Way = 'shorter' | 'warmer'
export type ParagraphContent = Paragraph & Partial<Readonly<Record<Way, readonly Part[]>>>
export interface LetterContent extends About {
  paragraphs: readonly ParagraphContent[]
  /** What the card is called as a file, once it is one. */
  card: string
}
export interface Quote {
  id: string
  text: string
}
/** The next word there is to write. */
export interface Next {
  word: HTMLElement
  /** The person's own line it comes from, while that is still loose over the letter. */
  quote: HTMLElement | null
  paragraph: string
}

const WIDE = 600
/** So long a paragraph is on its way to another place. */
export const GOES = 520
/** The class of a word that is seen: the others are there, and have their place. */
const SEEN = 'on'
export const textOf = (parts: readonly Part[]): string => parts.map((part) => part.t).join(' ')
const read = (el: HTMLElement) => el.innerText.replace(/\s+/g, ' ').trim()

/** The words of a paragraph, each by itself; the person's own within their mark. */
function fill(el: HTMLElement, parts: readonly Part[], seen: boolean): void {
  el.replaceChildren()
  for (const [i, { t, from }] of parts.entries()) {
    const box = from === undefined ? make('span') : make('span', { class: 'self-yours', 'data-from': from })
    for (const [k, word] of t.split(' ').entries())
      box.append(k > 0 ? ' ' : '', make('span', { class: seen ? `self-w ${SEEN}` : 'self-w' }, word))
    el.append(i > 0 ? ' ' : '', box)
  }
}
const wordsIn = (el: HTMLElement | null) => [...(el?.querySelectorAll<HTMLElement>('.self-w') ?? [])]
const isSeen = (word: HTMLElement) => word.classList.contains(SEEN)

export class Letter extends Sheet<readonly Paragraph[]> {
  readonly side = 'letter'
  private readonly content: LetterContent
  private readonly page = make('div', { class: 'self-in' })
  private readonly loose = make('div', { class: 'self-quotes', 'aria-hidden': 'true' })
  private paras: readonly Paragraph[]
  private card: Card | null = null
  /** Told that a paragraph was emptied by hand; without it, that is refused. */
  emptied: ((id: string) => void) | null = null
  /** It can go out from here, by the person's own press. */
  sends = false
  /** What the paragraph one is in said before. */
  private was = ''

  constructor(space: Space, content: LetterContent) {
    super(space, content, 'self-letter', WIDE)
    this.content = content
    this.paras = this.first()
    this.page.append(...this.paras.map((p) => this.paragraph(p, false)))
    this.el.append(this.page, this.loose)
  }
  /** What it is called, once that is known. */
  named(name: string): void {
    this.name = name
    this.file = `${name}.txt`
    this.el.setAttribute('aria-label', name)
  }
  private first(): Paragraph[] {
    return this.content.paragraphs.map(({ id, parts, idea = false }) => ({ id, parts, idea }))
  }
  private paragraph({ id, parts, idea = false }: Paragraph, seen: boolean): HTMLElement {
    const el = make('p', { 'data-p': id, 'data-idea': idea, spellcheck: 'false' })
    el.addEventListener('focus', () => {
      this.was = read(el)
      this.space.part(this, id)
    })
    el.addEventListener('blur', () => this.byHand(id, el))
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey) return
      e.preventDefault()
      el.blur()
    })
    fill(el, parts, seen)
    return el
  }

  /* ── Written, word by word ── */
  /** The person's lines it is written from, loose at the top of it; none is seen until it is `on`. */
  quotes(list: readonly Quote[]): readonly HTMLElement[] {
    const all = list.map(({ id, text }) => make('span', { 'data-q': id }, `“${text}”`))
    this.loose.replaceChildren(...all)
    return all
  }
  /** The first word that isn't seen yet, whoever stopped on the way: it is given again until it is `on`. */
  next(): Next | null {
    const word = this.wordsOf().find((one) => !isSeen(one))
    if (!word) return null
    const from = word.closest<HTMLElement>('.self-yours')?.dataset['from']
    const quote = this.loose.querySelector<HTMLElement>(`[data-q="${CSS.escape(from ?? '')}"].${SEEN}`)
    return { word, quote, paragraph: word.closest<HTMLElement>('[data-p]')?.dataset['p'] ?? '' }
  }
  /** One of their lines goes to where its words are in the letter. */
  goes(quote: HTMLElement, word: HTMLElement): void {
    const [from, to] = [quote, word.closest('.self-yours') ?? word].map((el) => el.getBoundingClientRect())
    if (from && to)
      quote.style.transform = `translate(${String(to.left - from.left)}px, ${String(to.top - from.top)}px)`
  }
  /** A word is seen, and the page of it rolls with what is written. */
  writes(word: HTMLElement): void {
    word.classList.add(SEEN)
    this.el.scrollTop = Math.max(this.el.scrollTop, word.offsetTop - this.el.clientHeight + 60)
  }
  /** All of it was written once. */
  get written(): boolean {
    return this.versions.length > 0 || this.next() === null
  }
  /** It is begun again from its first word: nothing of it was kept yet. */
  restart(): void {
    this.paras = this.first()
    this.page.replaceChildren(...this.paras.map((p) => this.paragraph(p, false)))
    this.loose.replaceChildren()
    this.marksYours(false)
    this.marksIdea(false)
  }

  /* ── What is in it ── */
  elOf(id: string): HTMLElement | null {
    return this.page.querySelector<HTMLElement>(`[data-p="${CSS.escape(id)}"]`)
  }
  /** Its words as they are on the page, of one paragraph or of all of it. */
  wordsOf(id?: string): readonly HTMLElement[] {
    return wordsIn(id === undefined ? this.page : this.elOf(id))
  }
  private has(id: string): Paragraph | undefined {
    return this.paras.find((p) => p.id === id)
  }
  /** What a paragraph says now. */
  says(id: string): string | null {
    const p = this.has(id)
    return p ? textOf(p.parts) : null
  }
  /** Which of the person's lines a paragraph comes from. */
  from(id: string): string | null {
    return this.has(id)?.parts.find((part) => part.from !== undefined)?.from ?? null
  }
  isIdea(id: string): boolean {
    return this.has(id)?.idea ?? false
  }
  /** Something the person said is marked in what is seen of it. */
  get marked(): boolean {
    return this.page.querySelector('.self-yours') !== null
  }
  marksYours(on: boolean): void {
    this.el.toggleAttribute('data-made', on)
  }
  marksIdea(on: boolean): void {
    this.el.toggleAttribute('data-idea', on)
  }

  /* ── One paragraph, changed there and nowhere else ── */
  /** Another way to say it; null where there is none, as for a name. */
  variant(id: string, how: Way): readonly Part[] | null {
    return this.content.paragraphs.find((p) => p.id === id)?.[how] ?? null
  }
  /** She is at that paragraph: what is marked in it isn't, until she has done. */
  changing(id: string, on: boolean): void {
    this.elOf(id)?.classList.toggle('self-changing', on)
  }
  /** It says this now, and none of its words is seen yet. Until a version is kept, `show(at)` has it as it was. */
  replace(id: string, parts: readonly Part[], idea = this.isIdea(id)): readonly HTMLElement[] {
    const el = this.elOf(id)
    if (!el) return []
    this.paras = this.paras.map((p) => (p.id === id ? { ...p, parts, idea } : p))
    el.toggleAttribute('data-idea', idea)
    fill(el, parts, false)
    return wordsIn(el)
  }
  /** Something it says is made more exact, by one word before another: that one is new, and isn't seen yet. */
  tells(id: string, before: string, insert: string): HTMLElement | null {
    const at = this.wordsOf(id).find((word) => word.textContent.startsWith(before))
    if (!at) return null
    const word = make('span', { class: 'self-w self-new' }, insert)
    at.before(word, ' ')
    const told = (part: Part): Part => ({ ...part, t: part.t.replace(before, () => `${insert} ${before}`) })
    this.paras = this.paras.map((p) => (p.id === id ? { ...p, parts: p.parts.map(told) } : p))
    return word
  }
  /** A paragraph more, after another or first of all; none of its words is seen yet. */
  takesIn(paragraph: Paragraph, after: string | null): readonly HTMLElement[] {
    const el = this.paragraph(paragraph, false)
    const before = after === null ? null : this.elOf(after)
    if (before) before.after(el)
    else this.page.prepend(el)
    const at = this.paras.findIndex((p) => p.id === after) + 1
    this.paras = this.paras.toSpliced(at, 0, paragraph)
    return wordsIn(el)
  }
  /** They stand in this order now, and each goes there from where it was. */
  arrange(ids: readonly string[]): void {
    const place = (id: string) => ids.indexOf(id)
    const from = new Map(this.paras.map((p) => [p.id, this.elOf(p.id)?.getBoundingClientRect().top ?? 0]))
    this.paras = this.paras.toSorted((a, b) => place(a.id) - place(b.id))
    const all = this.paras.flatMap((p) => this.elOf(p.id) ?? [])
    this.page.append(...all)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const el of all) {
      const by = (from.get(el.dataset['p'] ?? '') ?? 0) - el.getBoundingClientRect().top
      if (by !== 0)
        el.animate([{ transform: `translateY(${String(by)}px)` }, { transform: 'none' }], {
          duration: GOES,
          easing: 'cubic-bezier(0.3, 0, 0.1, 1)',
        })
    }
  }
  takeOut(id: string): void {
    this.paras = this.paras.filter((p) => p.id !== id)
    this.elOf(id)?.remove()
  }
  /** Her idea is the person's too: it isn't told apart any more, in no version of it. */
  acceptIdea(id: string): void {
    const accepted = (all: readonly Paragraph[]) => all.map((p) => (p.id === id ? { ...p, idea: false } : p))
    this.paras = accepted(this.paras)
    for (const version of this.versions) version.is = accepted(version.is)
    this.elOf(id)?.removeAttribute('data-idea')
  }

  /* ── Written in by hand ── */
  override open(on: boolean): void {
    for (const el of this.page.children)
      if (el instanceof HTMLElement) el.contentEditable = on ? 'plaintext-only' : 'false'
  }
  private byHand(id: string, el: HTMLElement): void {
    const text = read(el)
    if (this.compares || !el.isContentEditable || text === this.was) return
    if (text === '') {
      fill(el, this.has(id)?.parts ?? [], true)
      if (this.emptied) return this.emptied(id)
      this.space.cant('That part would be empty', 'To take it out, press Take it out beside it.')
      return
    }
    this.paras = this.paras.map((p) => (p.id === id ? { ...p, parts: [{ t: text }] } : p))
    this.keep('you', 'You wrote it yourself')
    this.space.part(this, null)
    this.space.changed(this, 'You changed the letter yourself', 'It’s your version now. The one before is kept.')
  }

  /* ── Its versions ── */
  protected snapshot(): readonly Paragraph[] {
    return this.paras
  }
  protected puts(is: readonly Paragraph[]): void {
    if (this.isLast) this.paras = is
    this.page.replaceChildren(...is.map((p) => this.paragraph(p, true)))
    this.open(this.isLast)
  }
  protected override adds(version: Version<readonly Paragraph[]>): void {
    super.adds(version)
    this.picture?.stands?.(version, true)
  }
  override show(at: number): void {
    super.show(at)
    const version = this.versions[at]
    if (version) this.picture?.stands?.(version, false)
  }
  override get comparable(): boolean {
    return this.at > 0 && !this.faces
  }
  override compare(on: boolean): void {
    const [was, is] = [this.versions[this.at - 1]?.is, this.now]
    if (!on || !was || !is) {
      this.show(this.at)
      return
    }
    this.compares = true
    this.open(false)
    // In the order they are in now, and one that went where it was.
    const ids = is.map((p) => p.id)
    for (const [at, { id }] of was.entries())
      if (!ids.includes(id)) ids.splice(ids.indexOf(was[at - 1]?.id ?? '') + 1, 0, id)
    const both = ids.map((id) => ({ id, was: was.find((q) => q.id === id), is: is.find((q) => q.id === id) }))
    this.page.replaceChildren(
      ...both.flatMap((p) => (p.was || p.is ? [between(p.id, p.was?.parts ?? [], p.is?.parts ?? [])] : [])),
    )
  }
  override get how(): string | null {
    if (!this.isLast || this.compares) return null
    return this.faces
      ? 'Drag it to turn it, too.'
      : `Press a line to change it. The letter is only here: Sophia ${this.sends ? 'never sends it by herself' : 'doesn’t send it'}.`
  }

  /* ── A card, with the picture on its other side ── */
  join(picture: Picture): void {
    const turned = () => this.space.part(this, null)
    this.card = new Card(this.page, picture, { busy: () => this.space.busy(), turned })
    this.el.classList.add('self-two')
    this.el.replaceChildren(this.card.el)
  }
  /** It is only a letter again; gives what was on its other side. */
  apart(): Picture | null {
    const picture = this.picture
    this.card = null
    this.el.classList.remove('self-two')
    this.page.inert = false
    this.el.replaceChildren(this.page, this.loose)
    return picture
  }
  get two(): boolean {
    return this.card !== null
  }
  /** The picture on it; null while it is only a letter. */
  get picture(): Picture | null {
    return this.card?.shows ?? null
  }
  get sea(): Sea | null {
    return this.picture instanceof Sea ? this.picture : null
  }
  /** The picture's side is the one that is seen. */
  get faces(): boolean {
    return this.card?.faces === 'picture'
  }
  turnTo(side: Side): void {
    this.card?.turnTo(side)
  }
  peeks(): void {
    this.card?.peeks()
  }
  /** The hour of the picture, for the page it is on, while that side is seen; and of the other, its paper. */
  override tint(): Hour | null {
    return this.faces ? (this.picture?.tones() ?? null) : super.tint()
  }
  draw(dt: number): void {
    this.card?.draw(dt)
  }

  protected override text(): string {
    return (this.now ?? []).map((p) => textOf(p.parts)).join('\n\n')
  }
  override save(): void {
    if (!this.card) {
      super.save()
      return
    }
    const letters = getComputedStyle(this.page).fontFamily
    const paragraphs = (this.now ?? []).map((p) => textOf(p.parts))
    bothSides(this.card.shows.picture, paragraphs, letters).toBlob((blob) => {
      if (blob) saveFile(this.content.card, blob)
    })
  }
}

/** A paragraph with what went from it and what is new in it. */
function between(id: string, was: readonly Part[], is: readonly Part[]): HTMLElement {
  const el = make('p', { 'data-p': id })
  for (const [how, word] of changed(textOf(was), textOf(is)))
    el.append(how === 'same' ? word : make(how === 'gone' ? 'del' : 'ins', {}, word), ' ')
  return el
}
