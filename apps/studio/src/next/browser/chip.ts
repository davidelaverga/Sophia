// A page in the bar: its mark and its name; for the one that is seen, where its address is, which one writes over. Pressed again, its mark says what can be done with it.
import type { Tab } from './browser.ts'
import { glyph, make, press } from './el.ts'

interface Does {
  shows: (id: string) => void
  shuts: (id: string) => void
  /** What can be done with the one that is seen. */
  pages: () => void
  goes: (address: string) => void
  hushes: (id: string, on: boolean) => void
  writes: (text: string) => void
  leaves: () => void
}
/** Long enough to be read. */
const TELLS = 3200

export class Chip {
  readonly el: HTMLElement
  readonly field = make('input', {
    'aria-label': 'Address',
    placeholder: 'Where to?',
    autocomplete: 'off',
    spellcheck: 'false',
  })
  private readonly title = make('strong')
  private readonly icon = make('img', { alt: '' })
  private readonly note = make('span', { class: 'br-note' })
  private readonly name = make('button', { type: 'button', class: 'br-chip-name' })
  private readonly sound: HTMLButtonElement
  private readonly shut: HTMLButtonElement
  private is: Tab
  private isHere = false
  constructor(tab: Tab, does: Does) {
    this.is = tab
    const { id } = tab.page
    this.name.append(this.icon, make('span', { class: 'br-words' }, this.title, this.note))
    this.name.addEventListener('click', () => (this.isHere ? does.pages() : does.shows(id)))
    const form = make('form', {}, this.field)
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      if (this.field.value.trim() !== '') does.goes(this.field.value.trim())
    })
    this.field.addEventListener('focus', () => {
      this.field.select()
      does.writes('')
    })
    this.field.addEventListener('input', () => does.writes(this.field.value))
    this.field.addEventListener('blur', does.leaves)
    this.sound = make('button', { type: 'button', class: 'br-sound' }, ...[1, 2, 3].map(() => make('i')))
    this.sound.addEventListener('click', () => does.hushes(id, this.is.is.sound === 'on'))
    this.shut = press('Close', 'close', () => does.shuts(id))
    this.shut.classList.add('br-shut')
    this.el = make('div', { class: 'br-chip', 'data-page': id }, this.name, form, this.sound, this.shut)
  }
  tells(tab: Tab, isHere: boolean): void {
    const { page, is } = tab
    this.is = tab
    this.isHere = isHere
    if (this.title.textContent !== page.title) {
      this.title.textContent = page.title
      this.shut.ariaLabel = `Close ${page.title}`
      this.shut.title = `Close ${page.title}`
    }
    if (this.icon.src !== page.icon) this.icon.src = page.icon
    this.name.title = isHere ? 'What can be done with this page' : is.asleep ? `${page.title}, asleep` : page.title
    this.name.ariaLabel = this.name.title
    this.name.setAttribute('aria-current', isHere ? 'page' : 'false')
    this.name.disabled = page.id === 'start' && isHere
    this.el.toggleAttribute('data-on', isHere)
    this.el.toggleAttribute('data-loads', is.loads)
    this.el.toggleAttribute('data-asleep', is.asleep)
    this.sound.hidden = is.sound === 'none'
    this.sound.ariaLabel = is.sound === 'hushed' ? `Let ${page.title} be heard` : `Hush ${page.title}`
    this.sound.toggleAttribute('data-hushed', is.sound === 'hushed')
    if (document.activeElement !== this.field) this.field.value = page.address
    if (this.note.textContent !== is.note) this.learns(is.note)
  }
  /** What she learned of it is told there, for as long as it takes to read: it makes room for that, and is as it was. */
  private learns(says: string): void {
    this.note.replaceChildren(...(says ? [make('span', {}, says)] : []))
    if (says === '') return
    this.el.toggleAttribute('data-tells', true)
    setTimeout(() => this.note.textContent === says && this.el.removeAttribute('data-tells'), TELLS)
  }
}
/** What came down, and how much of it is here: a ring that closes. */
export function ring(does: () => void): HTMLButtonElement {
  const el = make(
    'button',
    { type: 'button', class: 'br-press br-down', 'aria-label': 'What came down' },
    glyph('down'),
  )
  el.addEventListener('click', does)
  return el
}
