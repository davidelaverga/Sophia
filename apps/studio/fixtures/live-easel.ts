// Where she draws, on a page she explains (live-board-card.ts): each shape is uncovered as it comes, and she goes over it as it is (live-drawing.ts); what one
// uses the drawing by comes once there is something to use; and as she speaks of a thing on it, she is at that thing. Nothing of it goes by a clock but how it moves.
import { calm } from '../src/features/home/moves.ts'
import type { Named, Point } from '../src/next/self/types.ts'
import { drawingsOf, type Drawn } from './live-drawing.ts'

/** Smaller than this it is a sign on the page, and no drawing. */
const LEAST = 220
/** So long she is at one shape; with more of them waiting, less. */
const [EACH, FAST, MANY] = [520, 260, 3]
const SMALL = 64
const COMES = 480
const SETTLES = 'cubic-bezier(0.3, 0.7, 0.1, 1)'
/** The drawing on its way down, by this name. */
const GOES = 'goes'
const USES = '[role="radiogroup"], [role="slider"], input, select, button'
/** The parts of a page are under one another in a column, and each is one itself. */
const LAST_PART = '.shown .openui-intelligent-col > .openui-intelligent-col:last-child'
const now = () => performance.now()

interface Step {
  el: Element
  at: number
  takes: number
}
/** «smallWheel» is a small wheel; «sunLabel» is only the name of the sun, and stands there itself. */
export function saidOf(name: string): string | null {
  if (!/^[A-Za-z]\w{2,}$/u.test(name) || /(?:label|labels|text|names?|title|bg|ground|background)$/iu.test(name))
    return null
  return name
    .replaceAll(/([a-z])([A-Z\d])/gu, '$1 $2')
    .replaceAll('_', ' ')
    .toLowerCase()
}
const isSeen = (el: Element): boolean =>
  el.checkVisibility({ opacityProperty: true }) && el.getBoundingClientRect().width > 0

export class Easel {
  private readonly host: HTMLElement
  /** What was seen of it already: gathered anew, a shape is the same one; and one that has more to it by now has only that anew. */
  private readonly known = new Set<string>()
  private readonly nodes = new WeakSet<Element>()
  private steps: readonly Step[] = []
  private drawn: Drawn | null = null
  private touched = -Infinity
  /** What she uses it by, as she moves it herself. */
  private presses: { el: Element; until: number } | null = null
  private readonly values = new Map<Element, string>()

  constructor(host: HTMLElement) {
    this.host = host
    new MutationObserver(() => this.looks()).observe(host, { childList: true, subtree: true })
    for (const kind of ['pointerdown', 'keydown'])
      host.addEventListener(kind, () => (this.touched = now()), { capture: true })
    this.looks()
  }
  /** How far the drawing is; null while none is drawn. */
  goes(drawn: Drawn | null): void {
    const was = this.isDrawing
    this.drawn = drawn
    if (was !== this.isDrawing) this.looks()
  }
  get isDrawing(): boolean {
    return this.drawn !== null && !this.drawn.isWhole && (this.drawn.isAwaited || this.drawn.has.length > 0)
  }
  private get drawings(): readonly SVGSVGElement[] {
    return [...this.host.querySelectorAll<SVGSVGElement>('.shown svg')].filter(
      (svg) => svg.closest('button') === null && svg.getBoundingClientRect().width >= LEAST * this.larger,
    )
  }
  /** On Home a page is smaller than it is laid out. */
  private get larger(): number {
    return this.host.getBoundingClientRect().width / Math.max(1, this.host.offsetWidth)
  }

  /* ── It has its place ── */
  /** Where the drawing was at the last frame, on its page. */
  private stood: number | null = null
  /** What comes over it moves it down: it goes there. And all of it is seen, where whoever reads leaves that to her. */
  settles(leads: boolean): void {
    const [svg, pages] = [this.drawings.at(-1), this.host.querySelector<HTMLElement>('.pages')]
    if (!svg || !pages) return
    this.goesDown(svg, pages)
    // Only of the first: from then on there is one to be used, and the page stays with that until she goes on.
    if (this.drawn?.before === 0 && leads) this.isInSight(svg, pages)
  }
  private goesDown(svg: SVGSVGElement, pages: HTMLElement): void {
    // On its way there it is asked nothing.
    if (svg.getAnimations().some(({ id }) => id === GOES)) return
    const y = (svg.getBoundingClientRect().top - pages.getBoundingClientRect().top) / this.larger + pages.scrollTop
    const by = (this.stood ?? y) - y
    this.stood = y
    if (Math.abs(by) < 6 || this.drawn === null || calm()) return
    const timing = { duration: COMES, easing: SETTLES, id: GOES }
    svg.animate([{ translate: `0 ${String(by)}px` }, { translate: '0 0' }], timing)
  }
  private isInSight(svg: SVGSVGElement, pages: HTMLElement): void {
    const [r, all] = [svg.getBoundingClientRect(), pages.getBoundingClientRect()]
    const under = r.bottom + 14 * this.larger - all.bottom
    if (under < 4 || now() - this.scrolled < 900) return
    this.scrolled = now()
    const top = Math.min(under, Math.max(0, r.top - all.top - 14)) / this.larger
    pages.scrollBy({ top, behavior: calm() ? 'auto' : 'smooth' })
  }
  private scrolled = -Infinity

  /* ── It comes ── */
  private looks(): void {
    const { drawings } = this
    const fresh = drawings.flatMap((svg) => [...svg.children]).flatMap((el) => this.freshOf(el))
    this.waits(drawings.at(-1))
    if (this.drawn === null || calm()) return
    const left = this.steps.filter(({ at }) => at > now()).length
    const takes = fresh.length + left > MANY ? FAST : EACH
    let at = Math.max(now(), ...this.steps.map((one) => one.at + one.takes * 0.7))
    const coming = fresh.filter(isSeen).map((el) => ({ el, at: (at += takes * 0.7), takes }))
    this.steps = [...this.steps.filter(({ el }) => el.isConnected), ...coming]
    for (const step of coming) this.uncovers(step)
  }
  private freshOf(el: Element): readonly Element[] {
    const isKnown = this.known.has(el.outerHTML)
    const isNew = !isKnown && !this.nodes.has(el)
    for (const one of isNew ? [el, ...el.querySelectorAll('*')] : [el]) {
      this.nodes.add(one)
      this.known.add(one.outerHTML)
    }
    if (isNew) return [el]
    return isKnown ? [] : [...el.children].flatMap((one) => this.freshOf(one))
  }
  private uncovers({ el, at, takes }: Step): void {
    el.animate([{ clipPath: 'inset(-6% 106% -6% -6%)' }, { clipPath: 'inset(-6%)' }], {
      duration: takes,
      delay: at - now(),
      easing: 'cubic-bezier(0.4, 0.1, 0.3, 1)',
      fill: 'backwards',
    })
  }
  /** What says how it is used, and what it is used by, stands over it: neither is there before the drawing is. */
  private waits(svg: SVGSVGElement | undefined): void {
    if (!this.isDrawing) {
      for (const one of this.host.querySelectorAll('[data-waits]')) this.comes(one)
      return
    }
    // Before there is any of it, it is the last part of the page that waits for it.
    const column = this.drawn?.isAwaited ? this.host.querySelector(LAST_PART) : svg?.parentElement
    if (!column) return
    const all = [...column.children]
    const nth = all.findIndex((one) => one === svg)
    const before = nth === -1 ? all : all.slice(0, nth)
    for (const one of all.slice(before.length)) this.comes(one)
    for (const one of before.filter((is) => !is.matches('[role="heading"]'))) one.toggleAttribute('data-waits', true)
  }
  private comes(one: Element): void {
    if (!(one instanceof HTMLElement) || !one.hasAttribute('data-waits')) return
    one.removeAttribute('data-waits')
    if (calm()) return
    const h = one.offsetHeight
    one.animate(
      [
        { height: '0px', opacity: 0, overflow: 'clip', marginBottom: '-12px' },
        { height: `${String(h)}px`, opacity: 1, overflow: 'clip', marginBottom: '0px' },
      ],
      { duration: COMES, easing: SETTLES },
    )
  }

  /* ── Where she is ── */
  /** At what she uncovers; and while the next is being written, by what she did last. */
  get herAt(): Point | null {
    return this.inSight(this.atWork())
  }
  private atWork(): Point | null {
    const t = now()
    const step = this.steps.findLast(({ at }) => t >= at) ?? this.steps[0]
    if (step && t < step.at + step.takes && step.el.isConnected)
      return this.over(step, Math.max(0, (t - step.at) / step.takes))
    if (this.isDrawing && step?.el.isConnected) return this.over(step, 1)
    this.follows()
    if (this.presses && t < this.presses.until) {
      const r = this.presses.el.getBoundingClientRect()
      return { x: r.left + Math.min(16, r.width * 0.2), y: r.top + r.height / 2 }
    }
    return null
  }
  private over({ el }: Step, k: number): Point {
    const [r, all] = [el.getBoundingClientRect(), (el.closest('svg') ?? el).getBoundingClientRect()]
    const eased = k * k * (3 - 2 * k)
    // What is no larger than she is is drawn from beside it.
    const beside = r.width < SMALL ? SMALL / 3 : 0
    return {
      x: Math.min(all.right - 26, r.left + r.width * eased + beside),
      y: r.top + r.height * (0.5 - Math.sin(eased * Math.PI * 2) * 0.2),
    }
  }
  /** While it is looked over once more she goes from one thing on it to the next. */
  looksOver(): Point | null {
    const all = this.canName()
    const at = all[Math.floor(now() / 1300) % Math.max(1, all.length)]
    return at?.at() ?? null
  }
  /** She has moved it herself: she is seen to. */
  private follows(): void {
    for (const el of this.host.querySelectorAll('[role="radio"], [role="slider"], input[type="range"]')) {
      const is = el instanceof HTMLInputElement ? el.value : (el.ariaChecked ?? el.ariaValueNow ?? '')
      const was = this.values.get(el)
      this.values.set(el, is)
      if (was === undefined || was === is || is === 'false' || now() - this.touched < 1500) continue
      this.presses = { el, until: now() + 1100 }
    }
  }

  /* ── What is on it ── */
  /** `code`: the page as it is written, which says what each shape of it is. */
  code = ''
  canName(): readonly Named[] {
    return this.things().map(({ says, at }) => ({ says, at: () => this.inSight(at()) }))
  }
  /** A page is longer than what is seen of it: she doesn't leave it for what isn't. */
  private inSight(at: Point | null): Point | null {
    const all = this.host.querySelector('.pages')?.getBoundingClientRect()
    return at && all && at.y > all.top + 6 && at.y < all.bottom - 6 ? at : null
  }
  private things(): readonly Named[] {
    const pages = drawingsOf(this.code)
    return this.drawings.flatMap((svg) => {
      const shapes = [...svg.children]
      const names = pages.find((all) => all.length === shapes.length) ?? []
      const things = shapes.flatMap((el, i) => {
        const says = saidOf(names[i] ?? '')
        return says === null || !isSeen(el) ? [] : [{ says, at: () => besides(el, svg) }]
      })
      const labels = [...svg.querySelectorAll('text')].filter(isSeen).map((label) => {
        const thing = shapes.find((one) => one !== label && one.contains(label))
        return { says: label.textContent, at: () => besides(thing ?? label, svg) }
      })
      return [...labels, ...things]
    })
  }
  /** It is used by something. */
  get isUsed(): boolean {
    return this.host.querySelector(`.shown :is(${USES})`) !== null
  }
}
/** By it; and on what is as wide as the drawing itself, somewhere on that. */
function besides(el: Element, svg: Element): Point | null {
  const [r, all] = [el.getBoundingClientRect(), svg.getBoundingClientRect()]
  if (r.width === 0) return null
  if (r.width > all.width * 0.45) return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.32 }
  return { x: Math.max(all.left + 14, r.left - 12), y: r.top + r.height * 0.36 }
}
