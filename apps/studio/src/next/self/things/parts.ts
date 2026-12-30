// All there is of a subject, a part to each page (explains.ts, works-page.ts): in one line under it, with the one that is seen, those one has been through, and those still
// to come. Any of them is one press away.
import { make } from './thing.ts'

/** One part of the subject: behind, this one, or still to come. */
export interface SubjectPart {
  id: string
  name: string
}
export class Parts {
  private readonly list = make('ol')
  readonly el = make('nav', { class: 'self-parts', 'aria-label': 'All of it' }, this.list)
  private readonly onPart: (id: string) => void

  constructor(parts: readonly SubjectPart[], onPart: (id: string) => void) {
    this.onPart = onPart
    for (const part of parts) this.has(part)
  }
  /** The subject has that part too: what was asked about it makes it grow. */
  has({ id, name }: SubjectPart, isNew = false): void {
    if (this.list.querySelector(`[data-part="${CSS.escape(id)}"]`)) return
    const button = make('button', { type: 'button', 'data-part': id, 'data-new': isNew }, name)
    button.addEventListener('click', () => this.onPart(id))
    this.list.append(make('li', {}, button))
  }
  get all(): readonly string[] {
    return this.buttons.map((one) => one.dataset['part'] ?? '')
  }
  private get buttons(): readonly HTMLElement[] {
    return [...this.list.querySelectorAll('button')]
  }
  marks(at: string | null, done: ReadonlySet<string>): void {
    for (const button of this.buttons) {
      const id = button.dataset['part'] ?? ''
      if (id === at) button.setAttribute('aria-current', 'step')
      else button.removeAttribute('aria-current')
      button.toggleAttribute('data-done', done.has(id))
    }
  }
}
