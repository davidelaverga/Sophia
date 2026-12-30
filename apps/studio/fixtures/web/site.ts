// A page from out there, as this simulation has them (docs/plans/she-goes-out.md): each is a real page one can roll and press, in a tree of its own, so that it
// looks as whoever made it wanted and not as the app does. All of them are made up: no such place, address or price exists.
import type { PageOut } from '../../src/next/browser/driver.ts'

/** The mark of a page that has none of its own: its letter, in its colours. */
export const markOf = (letter: string, ground: string, ink = '#fff'): string =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${ground}"/><text x="16" y="22.5" font-family="system-ui,sans-serif" font-size="18" font-weight="700" text-anchor="middle" fill="${ink}">${letter}</text></svg>`)}`

/** Where a link goes: to whoever has the browser. */
export const links: { goes: (to: string) => void } = { goes: () => undefined }

export class Site implements PageOut {
  readonly id: string
  readonly title: string
  readonly address: string
  readonly icon: string
  readonly el = document.createElement('div')
  private readonly root: ShadowRoot
  constructor({ id, title, address, icon }: Omit<PageOut, 'el'>, css: string, html: string) {
    this.id = id
    this.title = title
    this.address = address
    this.icon = icon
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
  /** What of it is marked by the person's hand. */
  marked(): string {
    const own = this.root as ShadowRoot & { getSelection?: () => Selection | null }
    const text = (own.getSelection?.() ?? document.getSelection())?.toString().trim() ?? ''
    return text.length > 2 ? text : ''
  }
  /** As it is now, to be seen only. */
  still(): HTMLElement {
    const el = document.createElement('div')
    el.attachShadow({ mode: 'open' }).append(...[...this.root.childNodes].map((one) => one.cloneNode(true)))
    return el
  }
  get page(): HTMLElement {
    return this.at('.web')
  }
  /** Something of it is pressed, by whoever does. */
  on(what: string, does: (el: HTMLElement) => void): void {
    for (const el of this.all(what)) el.addEventListener('click', () => does(el))
  }
}
