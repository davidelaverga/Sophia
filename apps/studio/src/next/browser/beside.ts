// Beside the page, while Sophia is with one in the browser: what she is doing, what was said last by either, what can be answered, and where one writes or talks. It is
// the same talk as everywhere (next/self/store.ts): nothing is said here that isn't there.
import { directorNow } from '../self/director.ts'
import { follows, now, type Act, type Live } from '../self/store.ts'
import type { Driver } from './driver.ts'
import type { Tab } from './browser.ts'
import { make } from './el.ts'

const pressed = ({ label, run, quiet }: Act): HTMLButtonElement => {
  const button = make('button', { type: 'button', 'data-quiet': quiet }, label)
  button.addEventListener('click', run)
  return button
}
/** So many bars, and how often there is another. */
const [BARS, EVERY] = [15, 40]
/** Whoever speaks is seen in it as they do, in their own colour. */
class Heard {
  readonly el = make('canvas', { class: 'br-heard', width: BARS * 10, height: 52, 'aria-hidden': 'true' })
  private readonly bars = Array.from({ length: BARS }, () => 0)
  private timer: ReturnType<typeof setInterval> | undefined
  goes(on: boolean): void {
    if (on === (this.timer !== undefined)) return
    clearInterval(this.timer)
    this.timer = on ? setInterval(() => this.draws(), EVERY) : undefined
  }
  private draws(): void {
    const pen = this.el.getContext('2d')
    if (!pen) return
    this.el.dataset['who'] = now().her?.is === 'speak' ? 'sophia' : 'you'
    this.bars.shift()
    this.bars.push(directorNow()?.loud() ?? 0)
    pen.clearRect(0, 0, this.el.width, this.el.height)
    pen.fillStyle = getComputedStyle(this.el).color
    for (const [i, bar] of this.bars.entries()) {
      const h = 6 + bar * 42
      pen.beginPath()
      pen.roundRect(i * 10 + 2, 26 - h / 2, 5, h, 2.5)
      pen.fill()
    }
  }
}
const lastOf = (who: Live['who']): Live | undefined => now().live.findLast((one) => one.who === who)

export class Beside {
  readonly el: HTMLElement
  private readonly name = make('p', { class: 'br-does', role: 'status' })
  private readonly more = make('p', { class: 'br-short' })
  private readonly acts = make('div', { class: 'br-acts' })
  private readonly yours = make('p', { class: 'br-yours' })
  private readonly hers = make('p', { class: 'br-says' })
  private readonly talk = make('button', { type: 'button', class: 'br-talk' }, 'Talk')
  private readonly field = make('input', {
    'aria-label': 'Write to Sophia',
    placeholder: 'Ask Sophia',
    autocomplete: 'off',
  })
  /** What she learned of each page, for as long as it is open. */
  private readonly learned = make('div', { class: 'br-learned' })
  private readonly by = new Map<string, HTMLButtonElement>()
  private readonly goes: (id: string) => void
  /** What the person marked on the page: what is asked is asked of that. */
  private readonly marked = make('p', { class: 'br-marked', hidden: true })
  private readonly heard = new Heard()
  private readonly form: HTMLFormElement
  private was = { key: '', acts: '', yours: '' }
  private stops: (() => void) | null = null
  private own: readonly Act[] = []

  constructor(driver: Driver, goes: (id: string) => void) {
    this.goes = goes
    const form = make('form', { class: 'br-field' }, this.talk, this.heard.el, this.field)
    this.form = form
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const text = this.field.value.trim()
      if (text === '') return
      this.field.value = ''
      driver.asks(text)
    })
    this.talk.addEventListener('click', () => (now().talks ? driver.ends() : driver.talks()))
    const said = make('div', { class: 'br-said' }, this.yours, this.hers)
    this.el = make('aside', { class: 'br-beside', 'aria-label': 'Sophia' })
    this.el.append(
      make('div', { class: 'br-at' }, this.name, this.more),
      said,
      this.acts,
      this.learned,
      this.marked,
      form,
    )
  }
  begins(): void {
    this.stops ??= follows(() => this.tells())
    this.tells()
  }
  ends(): void {
    this.heard.goes(false)
    this.stops?.()
    this.stops = null
  }
  /** Something that can be done about what was just done to the pages; null: it is over. */
  offers(label: string | null, run: () => void = () => undefined): void {
    this.own = label === null ? [] : [{ label, run, quiet: true }]
    this.tells()
  }
  marks(text: string): void {
    this.marked.hidden = text === ''
    this.marked.textContent = text
    this.tells()
  }
  /** A line each, by its mark: pressed, one is at that page, where she read it. */
  keeps(tabs: readonly Tab[], here: string | null): void {
    for (const [id, el] of this.by) {
      if (tabs.some(({ page, is }) => page.id === id && is.note !== '')) continue
      this.by.delete(id)
      el.remove()
    }
    for (const { page, is } of tabs) {
      const { note } = is
      if (note === '') continue
      const el = this.by.get(page.id) ?? this.comes(page.id, page.icon)
      if (el.title !== page.title) el.title = page.title
      el.setAttribute('aria-current', String(page.id === here))
      if (el.lastChild?.textContent !== note) el.lastChild?.replaceWith(make('span', {}, note))
    }
  }
  private comes(id: string, icon: string): HTMLButtonElement {
    const el = make('button', { type: 'button' }, make('img', { src: icon, alt: '' }), make('span'))
    el.addEventListener('click', () => this.goes(id))
    this.learned.append(el)
    this.by.set(id, el)
    return el
  }
  private tells(): void {
    const { her, choices, talks } = now()
    this.name.replaceChildren(make('strong', {}, her?.name ?? 'Sophia'), her ? ` ${her.says}` : ' is here')
    this.more.textContent = her?.short ?? ''
    // Her light is out on the page: her name is where it was.
    this.el.toggleAttribute('data-out', Boolean(her?.at))
    this.talk.textContent = talks ? 'Hang up' : 'Talk'
    this.field.placeholder = this.marked.hidden ? (talks ? 'Or write' : 'Ask Sophia') : 'Ask about that'
    this.form.toggleAttribute('data-talks', talks)
    this.heard.goes(talks)
    this.answers([...(her?.acts ?? []).filter(({ label }) => label !== 'Cut in'), ...choices, ...this.own])
    this.says()
  }
  /** They are the same ones as long as they say the same: one that is under a finger isn't put there anew. */
  private answers(acts: readonly Act[]): void {
    const is = acts.map(({ label }) => label).join('|')
    if (is === this.was.acts) return
    this.was.acts = is
    this.acts.replaceChildren(...acts.map(pressed))
  }
  private says(): void {
    const [you, she] = [lastOf('you'), lastOf('sophia')]
    const yours = you?.words.slice(0, you.shown).join(' ') ?? ''
    if (yours !== this.was.yours) this.yours.textContent = yours
    this.was.yours = yours
    // What she said to something before that is over.
    this.tellsHers(she && (!you || she.at >= you.at) ? she : null)
  }
  /** A word at a time, as they are said. */
  private tellsHers(says: Live | null): void {
    const key = says?.key ?? ''
    if (key !== this.was.key) this.hers.replaceChildren()
    this.was.key = key
    for (let nth = this.hers.childElementCount; nth < (says?.shown ?? 0); nth += 1)
      this.hers.append(make('span', {}, `${says?.words[nth] ?? ''} `))
  }
}
