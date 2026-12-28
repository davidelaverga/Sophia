// A panel's own surface (docs/plans/panels-grow.md): one drop that comes out of what was pressed, goes to where the panel stands, follows what the
// panel holds, and goes back into what it came from. Each of its sides is on a spring of its own, so what goes first pulls the rest; whatever
// interrupts it goes on from where it is and as fast as it was going. At rest nothing runs. Outside React.
import { fills } from '../one-take.ts'
import { Drop } from './drop.ts'
import { beginsAt, isPhone, placeOf, type Box } from './place.ts'
import { boxOf, pressed } from './pressed.ts'
import { takes, type Taken } from './takes.ts'
import { comes, goneBy, placesOf, rides, wordsAt, type Rides, type Stood } from './travels.ts'
import { isReturn } from './way-back.ts'

/** What was on it is gone in this long; and it is back in what it came from in no more than that. */
const [WORDS_GO, GONE] = [90, 620]
/** With nothing to go back into, as from another place, it is out in this. */
const OUT = 220
/** Less than this at once is a hand that draws it, in pixels. */
const BY_HAND = 90

export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const room = () => ({ w: window.innerWidth, h: window.innerHeight })
/** Another page has a control of the same name in its place. */
const twinOf = (el: Element): Element | null => {
  if (el.isConnected) return el
  const name = el.getAttribute('aria-label')
  return name ? document.querySelector(`${el.localName}[aria-label="${CSS.escape(name)}"]`) : null
}
const seen = (el: Element | null) => {
  const is = el && twinOf(el)
  return is && is !== document.body ? boxOf(is) : null
}
const roundness = (el: Element) => Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0
const SVG = 'http://www.w3.org/2000/svg'
export function paperIn(): SVGSVGElement {
  const paper = document.createElementNS(SVG, 'svg')
  paper.classList.add('panel-paper')
  paper.setAttribute('aria-hidden', 'true')
  paper.append(document.createElementNS(SVG, 'path'))
  return paper
}
const drawOn = (paper: Element, d: string) => paper.querySelector('path')?.setAttribute('d', d)

/** What one that goes leaves behind until it is where it came from, or until another begins from it. */
interface Left {
  copy: HTMLElement
  kind: Taken['kind']
  drop: Drop
  opener: Element | null
  /** Whoever is lent by what opened it: it is in the panel meanwhile, and not in two places. */
  lent: HTMLElement | null
  was: ReadonlyMap<string, Stood>
  title: Stood | null
  frame: number
}
let left: Left | null = null

const show = (lent: HTMLElement | null) => lent?.style.removeProperty('opacity')

function away({ copy, frame, lent }: Left) {
  cancelAnimationFrame(frame)
  copy.remove()
  show(lent)
  left = null
}

/** What it is drawn against: a panel in the page's own bar is where the bar says. */
const against = (panel: HTMLElement) => {
  const { left: x, top: y } = panel.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 }
  return { x, y }
}

const staysOpen = (kind: Taken['kind']) => kind === 'beside' || kind === 'full'
/** The page it takes over from, if there is one: that one's copy is not seen from now on. */
function tookOver(kind: Taken['kind']): Left | null {
  const before = left
  // What stands beside the page, or is all of a section, is no page of a panel: neither goes on from the other.
  if (!before || staysOpen(kind) || staysOpen(before.kind)) return null
  left = null
  cancelAnimationFrame(before.frame)
  before.copy.style.visibility = 'hidden'
  return before
}
const wayBy = (before: Left | null) => (before ? (isReturn() ? 'back' : 'on') : 'out')
const lentBy = (opener: Element | null) => opener?.querySelector<HTMLElement>('[data-travels]') ?? null
/** Where whoever was lent is on a page, or in what is left of it. */
const travellerIn = (page: Element, lent: HTMLElement) =>
  page.querySelector<HTMLElement>(`[data-travels="${lent.dataset['travels'] ?? ''}"]`)

export class Surface {
  /** It came out of what was pressed, took over from another page, or is come back to. */
  readonly way: 'out' | 'on' | 'back'
  private readonly panel: HTMLElement
  private readonly paper: Element
  private readonly kind: Taken['kind']
  /** Its place is told by its styles (a menu's, by what opens it), and only read here. */
  private readonly told: boolean
  private readonly middle: boolean
  private readonly opener: Element | null
  private readonly lent: HTMLElement | null
  private readonly before: Left | null
  private readonly by: Box | null
  private readonly drop: Drop
  private readonly watches: ResizeObserver
  private origin: { x: number; y: number }
  private to: Box
  private frame = 0
  private last = 0
  /** What goes on it. */
  private riding: readonly Rides[] = []
  /** Until it was on a frame nobody saw it: what is mounted twice, as while it is built, is mounted once. */
  private drawn = false
  private arrived = false

  /** `still`: it is there as the page is, and nobody opened it. `middle`: it stands in the middle of the window, wherever it comes from. */
  constructor(
    panel: HTMLElement,
    paper: Element,
    opener: Element | null,
    kind: Taken['kind'] = 'page',
    { still = false, middle = false }: { still?: boolean; middle?: boolean } = {},
  ) {
    this.middle = middle
    this.panel = panel
    this.paper = paper
    this.kind = kind
    this.told = kind !== 'page'
    this.origin = against(panel)
    const press = pressed()
    this.before = tookOver(kind)
    this.way = wayBy(this.before)
    const { opener: by, lent } = this.before ?? { opener, lent: lentBy(opener) }
    this.opener = by
    this.lent = lent
    // It stands by what is still there to go back to; else by what was pressed.
    const [says, box] = press ? [press.says, press.box] : [null, null]
    this.by = seen(by) ?? box
    this.to = this.place()
    const from = this.before ? this.before.drop.box : (box ?? this.by)
    this.drop = new Drop(beginsAt(this.to, from, room()), this.to)
    this.takes()
    if (still) this.isThere()
    else this.sets(says, from ?? this.to)
    this.watches = new ResizeObserver(() => this.again())
    this.watches.observe(panel)
    window.addEventListener('resize', this.again)
  }

  private takes() {
    takes({ to: this.to, from: this.by, kind: this.kind, middle: this.middle })
  }

  private isThere() {
    this.drop.is(this.to)
    this.drawn = true
    this.rests()
  }
  private sets(says: { text: string; at: Stood } | null, from: Box) {
    if (!calm()) this.arrives(says, from)
    this.goes()
  }

  private arrives(says: { text: string; at: Stood } | null, from: Box) {
    const { panel, before, way, lent, to } = this
    this.riding = comes({
      panel,
      was: before ? before.was : placesOf(this.opener),
      pressed: says && says.at,
      title: before && before.title,
      way,
      from: { x: from.x + from.w / 2, y: from.y + from.h / 2 },
      to,
    })
    goneBy(way, says && says.text)
    if (lent && travellerIn(panel, lent)) lent.style.opacity = '0'
  }

  /** Where the panel stands for what it holds now, in the window; a phone's is told by its styles too. */
  private place(): Box {
    const { panel, origin } = this
    const [w, h] = [panel.offsetWidth, panel.offsetHeight]
    if (this.told || isPhone(room())) {
      if (!this.told) for (const side of ['left', 'top']) panel.style.removeProperty(side)
      return { x: origin.x + panel.offsetLeft, y: origin.y + panel.offsetTop, w, h, r: roundness(panel) }
    }
    const to = placeOf({ w, h }, this.middle ? null : this.by, room())
    panel.style.left = `${to.x - origin.x}px`
    panel.style.top = `${to.y - origin.y}px`
    return to
  }

  private readonly again = () => {
    // Out of sight with what it belongs to, it has no size: it is where it was as that is back.
    if (this.panel.offsetWidth === 0) return
    this.origin = against(this.panel)
    const [was, to] = [this.to, this.place()]
    this.to = to
    const by = Math.abs(was.x - to.x) + Math.abs(was.y - to.y) + Math.abs(was.w - to.w) + Math.abs(was.h - to.h)
    if (by < 0.35) return
    this.takes()
    // Drawn by its edge, it is where the hand has it.
    if (this.kind === 'beside' && this.arrived) {
      if (by < BY_HAND) {
        this.drop.is(to)
        this.rests()
        return
      }
      setsAgain(this.panel)
    }
    this.goes()
  }

  private goes() {
    if (calm()) {
      this.drop.is(this.to)
      this.rests()
      return
    }
    this.drop.goes(this.to)
    // Until it is there the first time, what goes on the drop may be out of the panel's own box.
    this.panel.dataset['moves'] = this.arrived ? '' : 'comes'
    this.draw()
    if (this.frame) return
    this.last = performance.now()
    this.frame = requestAnimationFrame(this.step)
  }

  private readonly step = (now: number) => {
    if (!this.drawn) {
      this.drawn = true
      this.before?.copy.remove()
    }
    this.drop.step(now - this.last)
    this.last = now
    if (this.drop.there) {
      this.drop.is(this.to)
      this.rests()
      return
    }
    this.draw()
    this.frame = requestAnimationFrame(this.step)
  }

  /** What the panel holds stands where it will be read, and is seen as far as its paper reaches. */
  private draw() {
    for (const ride of this.riding) ride(this.drop.box, this.drop.gone())
    drawOn(this.paper, this.drop.edge(this.origin) + this.drop.held(this.way === 'out' ? this.by : null, this.origin))
    this.panel.style.clipPath = `path("${this.drop.edge(this.to)}")`
  }

  private rests() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    drawOn(this.paper, this.drop.edge(this.origin))
    for (const ride of this.riding) ride(this.to, 1)
    this.riding = []
    this.arrived = true
    delete this.panel.dataset['moves']
    this.panel.style.removeProperty('clip-path')
  }

  /** It closes: a copy goes back into what it came from, since the panel itself is no longer there. */
  leave(): void {
    cancelAnimationFrame(this.frame)
    this.watches.disconnect()
    window.removeEventListener('resize', this.again)
    if (calm() || this.panel.offsetWidth === 0) {
      show(this.lent)
      takes(null, this.kind)
      return
    }
    if (!this.drawn) {
      this.undone()
      return
    }
    if (left) {
      // Closed in the same breath, that one had no time to say that it is gone.
      if (left.copy.dataset['goes'] === undefined) takes(null, left.kind)
      away(left)
    }
    const paper = paperIn()
    const words = wordsOf(this.panel, this.to)
    const { scrollTop } = this.panel
    const title = this.panel.querySelector('.sheet-head h2')
    const copy = document.createElement('div')
    copy.className = this.told ? 'panel-goes' : 'panel-goes sheet-backdrop'
    copy.dataset['of'] = this.kind
    copy.dataset['grows'] = ''
    copy.inert = true
    copy.setAttribute('aria-hidden', 'true')
    copy.append(paper, ...(words ? [words] : []))
    const was = placesOf(this.panel)
    document.body.append(copy)
    if (words) {
      fills(this.panel, words)
      words.scrollTop = scrollTop
    }
    drawOn(paper, this.drop.edge({ x: 0, y: 0 }))
    left = {
      copy,
      kind: this.kind,
      drop: this.drop,
      opener: this.opener,
      lent: this.lent,
      was,
      title: title && wordsAt(title),
      frame: 0,
    }
    // Another may take it from here at once, in the same breath.
    left.frame = requestAnimationFrame((now) => left?.copy === copy && back(left, now))
  }

  /** Nobody saw it: all is as before it. */
  private undone() {
    for (const a of this.panel.getAnimations({ subtree: true })) a.cancel()
    for (const ride of this.riding) ride(this.to, 1)
    this.panel.style.removeProperty('clip-path')
    show(this.lent)
    if (this.before) {
      this.before.copy.style.removeProperty('visibility')
      if (this.lent) this.lent.style.opacity = '0'
    }
    left = this.before
  }
}

/** What was on it, as it was, for as long as it takes to go: under no name of its own, so nothing finds it. */
function wordsOf(panel: HTMLElement, { x, y, w, h }: Box): HTMLElement | null {
  const words = panel.cloneNode(true)
  if (!(words instanceof HTMLElement)) return null
  words.classList.add('panel-words')
  words.hidden = false
  for (const name of ['role', 'aria-modal', 'aria-labelledby', 'aria-label', 'data-moves']) words.removeAttribute(name)
  for (const el of words.querySelectorAll('[id]')) el.removeAttribute('id')
  words.removeAttribute('style')
  // Another page in it would be read again only to go.
  for (const frame of words.querySelectorAll('iframe')) frame.replaceWith(document.createElement('span'))
  Object.assign(words.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` })
  return words
}

/** Its words go at once, all but whoever was lent, who goes home on it. */
function quiets(words: HTMLElement | null, lent: HTMLElement | null, home: Box | null, panel: Box): Rides | null {
  if (!words) return null
  const me = lent && home ? travellerIn(words, lent) : null
  const timing = { duration: WORDS_GO, easing: 'linear', fill: 'forwards' as const }
  // Whole parts at a time, down to whoever goes home.
  const parts = (el: Element): Element[] =>
    [...el.children].flatMap((one) => (me && one !== me && one.contains(me) ? parts(one) : [one]))
  for (const el of parts(words)) if (el !== me) el.animate([{ opacity: 1 }, { opacity: 0 }], timing)
  const to = lent && placesOf(lent.parentElement ?? lent).get(lent.dataset['travels'] ?? '')
  return me && to ? rides(me, to, false, panel, true) : null
}

/** As it is another size, what it holds is laid out for that at once: it is seen again once the paper has it. */
function setsAgain(panel: HTMLElement): void {
  if (calm()) return
  for (const el of panel.children)
    el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: 460, easing: 'ease-out' })
}

/** What it went back into takes it in. */
const plops = (el: Element | null) =>
  el?.animate([{ scale: 1 }, { scale: 1.12 }, { scale: 0.97 }, { scale: 1 }], { duration: 360, easing: 'ease-out' })

/** Back into what was pressed, or out of sight where there is nothing to go back to. */
function back(gone: Left, since: number) {
  const { copy, opener, lent } = gone
  const home = seen(opener)
  const { x: left0, y: top0 } = gone.drop.to
  const panel = gone.drop.to
  const drop = gone.drop.back(home ?? beginsAt(panel, null, room()))
  gone.drop = drop
  takes(null, gone.kind)
  copy.dataset['goes'] = home ? 'home' : 'away'
  if (!home) copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT, easing: 'ease-out', fill: 'forwards' })
  const ends = home ? GONE : OUT
  const words = copy.querySelector<HTMLElement>('.panel-words')
  const ride = quiets(words, lent, home, panel)
  // On a page they weren't on, whoever was lent is home already, under what comes back to it.
  if (!ride) show(lent)
  const paper = copy.querySelector<SVGSVGElement>('.panel-paper')
  const small = home ? home.w * home.h : 0
  let last = since
  const step = (now: number) => {
    drop.step(now - last)
    last = now
    ride?.(drop.box, drop.gone())
    if (paper) {
      drawOn(paper, drop.edge({ x: 0, y: 0 }) + drop.held(home, { x: 0, y: 0 }))
      if (words) words.style.clipPath = `path("${drop.edge({ x: left0, y: top0 })}")`
      // The last of it goes into what it came from, and that is seen through it.
      const { w, h } = drop.box
      if (small > 0) paper.style.opacity = String(Math.max(0, Math.min(1, ((w * h) / small - 1.2) / 3)))
    }
    if (drop.there || now - since > ends) {
      if (left?.copy === copy) away(left)
      if (home) plops(opener)
      return
    }
    gone.frame = requestAnimationFrame(step)
  }
  gone.frame = requestAnimationFrame(step)
}
