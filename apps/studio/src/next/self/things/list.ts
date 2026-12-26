// A list Sophia keeps with the person: ticked, and added to by either of them, and each time it is another version of it.
import type { Space, Who } from '../types.ts'
import { make, Sheet, type About } from './thing.ts'

export interface Item {
  t: string
  done: boolean
}
export interface ChecklistContent extends About {
  items: readonly Item[]
  /** Where its first version came from. */
  what: string
}

const WIDE = 440

export class Checklist extends Sheet<readonly Item[]> {
  private all: readonly Item[]
  private readonly list = make('ul')
  private readonly title: HTMLElement

  constructor(space: Space, content: ChecklistContent) {
    super(space, content, 'self-list', WIDE)
    this.all = content.items
    const field = make('input', { placeholder: 'Add something', 'aria-label': 'Add something to the list' })
    field.addEventListener('keydown', (e) => {
      const text = field.value.trim()
      if (e.key !== 'Enter' || text === '') return
      field.value = ''
      this.add(text, 'you')
    })
    this.title = make('h2', {}, content.name)
    this.el.append(make('div', { class: 'self-in' }, this.title, this.list, field))
    this.lays()
    // It was there before: nobody is told of its first version.
    this.versions.push({ by: 'sophia', what: content.what, is: this.all, when: this.made })
    this.at = 0
  }

  get items(): readonly Item[] {
    return this.all
  }
  add(text: string, by: Who): void {
    this.all = [...this.all, { t: text, done: false }]
    this.lays(this.all.length - 1)
    this.keep(by, `${by === 'you' ? 'You' : 'Sophia'} added “${text}”`)
    this.space.sized()
  }
  /** All of it as it is now, put so by her. */
  sets(items: readonly Item[], name: string, what: string): void {
    this.all = items
    this.name = name
    this.title.textContent = name
    this.lays()
    this.keep('sophia', what)
    this.space.sized()
  }
  private ticks(nth: number): void {
    this.all = this.all.map((item, i) => (i === nth ? { ...item, done: !item.done } : item))
    this.lays()
    const item = this.all[nth]
    if (item) this.keep('you', `${item.done ? 'You ticked' : 'You unticked'} “${item.t}”`)
  }
  /** All of it, each to be ticked; the one that was just added comes in. */
  private lays(fresh = -1): void {
    const pressed = [...this.list.querySelectorAll('button')].findIndex((one) => one === document.activeElement)
    const all = this.all.map(({ t, done }, nth) => {
      const tick = make('button', { type: 'button', role: 'checkbox', 'aria-checked': String(done) }, make('i'), t)
      tick.addEventListener('click', () => this.ticks(nth))
      return { tick, row: make('li', { 'data-done': done, 'data-fresh': nth === fresh }, tick) }
    })
    this.list.replaceChildren(...all.map(({ row }) => row))
    // With the keyboard one goes on from where one was.
    all[pressed]?.tick.focus({ preventScroll: true })
  }

  protected snapshot(): readonly Item[] {
    return this.all
  }
  protected puts(is: readonly Item[]): void {
    this.all = is
    this.lays()
  }
  protected override text(): string {
    return this.all.map(({ t, done }) => `${done ? '[x]' : '[ ]'} ${t}`).join('\n')
  }
}
