// A page from out there, as this simulation has them (docs/plans/she-goes-out.md): each is a real page one can roll and press, in a tree of its own, so that it
// looks as whoever made it wanted and not as the app does. All of them are made up: no such place, address or price exists.
import type { PageOut } from '../../src/next/self/things/browser.ts'

/** Where a link goes: to whoever has the browser. */
export const links: { goes: (to: string) => void } = { goes: () => undefined }

export class Site implements PageOut {
  readonly id: string
  readonly title: string
  readonly address: string
  readonly el = document.createElement('div')
  private readonly root: ShadowRoot
  constructor({ id, title, address }: Pick<PageOut, 'id' | 'title' | 'address'>, css: string, html: string) {
    this.id = id
    this.title = title
    this.address = address
    this.root = this.el.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = css
    const page = document.createElement('div')
    page.className = 'web'
    page.tabIndex = 0
    page.innerHTML = html
    this.root.append(style, page)
    page.addEventListener('click', (e) => {
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a') : null
      if (!link) return
      e.preventDefault()
      if (link.dataset['to']) links.goes(link.dataset['to'])
    })
    page.addEventListener('submit', (e) => e.preventDefault())
  }
  /** What of it is meant, by its selector. */
  at(what: string): HTMLElement {
    const el = this.root.querySelector<HTMLElement>(what)
    if (!el) throw new Error(`There is no ${what} on ${this.address}`)
    return el
  }
  all(what: string): readonly HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>(what)]
  }
  get page(): HTMLElement {
    return this.at('.web')
  }
  /** Something of it is pressed, by whoever does. */
  on(what: string, does: (el: HTMLElement) => void): void {
    for (const el of this.all(what)) el.addEventListener('click', () => does(el))
  }
}
