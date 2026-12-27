// A panel's own surface as it moves (docs/plans/panels-grow.md): it grows out of what was pressed to where the panel stands, follows what
// the panel holds, and goes back into what was pressed. At rest it isn't there: the panel is on paper of its own, and nothing runs.
// Outside React.
import { Springs } from '../spring.ts'
import { beginsAt, isPhone, placeOf, type Box } from './place.ts'
import { boxOf, pressed } from './pressed.ts'

/** Stiff, and it settles without going back and forth. */
const [STIFF, DAMP] = [330, 29]
const STEP = 24
/** Nearer than this to where it goes, in pixels, it is there. */
const THERE = 0.35
/** What is on it as it goes is gone well before it is, and it lets what it came from be seen as it gets there. */
const [WORDS_GO, GONE] = [130, 460]
const SIDES = ['x', 'y', 'w', 'h', 'r'] as const

export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const room = () => ({ w: window.innerWidth, h: window.innerHeight })
const seen = (el: Element | null) => (el?.isConnected && el !== document.body ? boxOf(el) : null)
const springsAt = ({ x, y, w, h, r }: Box) => new Springs({ x, y, w, h, r }, STIFF, DAMP)
type Moving = ReturnType<typeof springsAt>
const isAt = (at: Moving) => SIDES.every((s) => Math.abs(at.one(s).t - at.get(s)) < THERE && Math.abs(at.one(s).v) < 12)

const boxAt = (at: Moving): Box => ({ x: at.get('x'), y: at.get('y'), w: at.get('w'), h: at.get('h'), r: at.get('r') })

function drawn(paper: HTMLElement, at: Moving, from = { x: 0, y: 0 }): Box {
  const is = boxAt(at)
  const box = { ...is, w: Math.max(1, is.w), h: Math.max(1, is.h), r: Math.max(0, is.r) }
  paper.style.translate = `${box.x - from.x}px ${box.y - from.y}px`
  paper.style.width = `${box.w}px`
  paper.style.height = `${box.h}px`
  paper.style.borderRadius = `${Math.min(box.r, box.h / 2, box.w / 2)}px`
  return box
}

/** What one that goes leaves behind until it is where it came from, or until another begins from it. */
interface Left {
  copy: HTMLElement
  at: Moving
  opener: Element | null
  frame: number
}
let left: Left | null = null

function away({ copy, frame }: Left) {
  cancelAnimationFrame(frame)
  copy.remove()
  left = null
}

/** One panel gives way to another: this goes on from where that is, and what was on it goes. */
function goesOn(): { box: Box; opener: Element | null } | null {
  if (!left) return null
  const { copy, at, opener, frame } = left
  cancelAnimationFrame(frame)
  left = null
  copy.querySelector('.panel-paper')?.remove()
  copy.dataset['on'] = ''
  setTimeout(() => copy.remove(), WORDS_GO)
  return { box: boxAt(at), opener }
}

/** By the time that went by, in steps it is steady at: a screen that draws few frames sees it take as long. */
function stepped(at: Moving, ms: number) {
  for (let rest = Math.min(120, Math.max(0, ms)); rest > 0; rest -= STEP) at.step(Math.min(STEP, rest) / 1000)
}

/** What it is drawn against: a panel in the page's own bar is where the bar says. */
const against = (panel: HTMLElement) => {
  const { left: x, top: y } = panel.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 }
  return { x, y }
}
const roundOf = (el: Element) => Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0

export class Surface {
  /** It took over from another panel, and didn't come out of what was pressed. */
  readonly continues: boolean
  private readonly panel: HTMLElement
  private readonly paper: HTMLElement
  /** Its place is told by its styles (a menu's, by what opens it), and only read here. */
  private readonly told: boolean
  private readonly opener: Element | null
  private readonly by: Box | null
  private readonly at: Moving
  private readonly watches: ResizeObserver
  private origin: { x: number; y: number }
  private to: Box
  private frame = 0
  private last = 0

  constructor(panel: HTMLElement, paper: HTMLElement, opener: Element | null, told = false) {
    this.panel = panel
    this.paper = paper
    this.told = told
    this.origin = against(panel)
    const before = goesOn()
    const from = before?.box ?? pressed() ?? seen(opener)
    this.continues = before !== null
    this.opener = before?.opener ?? opener
    // It stands by what is still there to go back to; else by what was pressed.
    this.by = seen(this.opener) ?? from
    this.to = this.place()
    this.at = springsAt(from && (before ?? told) ? from : beginsAt(this.to, from, room()))
    this.goes()
    this.watches = new ResizeObserver(() => this.again())
    this.watches.observe(panel)
    window.addEventListener('resize', this.again)
  }

  /** Where the panel stands for what it holds now, in the window; a phone's is told by its styles too. */
  private place(): Box {
    const { panel, origin } = this
    const [w, h] = [panel.offsetWidth, panel.offsetHeight]
    if (this.told || isPhone(room())) {
      panel.style.removeProperty('left')
      panel.style.removeProperty('top')
      return { x: origin.x + panel.offsetLeft, y: origin.y + panel.offsetTop, w, h, r: roundOf(panel) }
    }
    const to = placeOf({ w, h }, this.by, room())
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
    if (SIDES.some((s) => Math.abs(was[s] - to[s]) > THERE)) this.goes()
  }

  private goes() {
    this.at.to(this.to)
    if (calm()) {
      this.at.at(this.to)
      this.rests()
      return
    }
    this.panel.dataset['moves'] = ''
    this.paper.hidden = false
    this.draw()
    if (this.frame) return
    this.last = performance.now()
    this.frame = requestAnimationFrame(this.step)
  }

  private readonly step = (now: number) => {
    stepped(this.at, now - this.last)
    this.last = now
    if (isAt(this.at)) {
      this.rests()
      return
    }
    this.draw()
    this.frame = requestAnimationFrame(this.step)
  }

  /** What the panel holds goes with its paper, and is seen as far as the paper reaches. */
  private draw() {
    const { x, y, w, h, r } = drawn(this.paper, this.at, this.origin)
    this.panel.style.translate = `${x - this.to.x}px ${y - this.to.y}px`
    const [right, foot] = [Math.max(0, this.to.w - w), Math.max(0, this.to.h - h)]
    this.panel.style.clipPath = `inset(0 ${right}px ${foot}px 0 round ${Math.min(r, h / 2, w / 2)}px)`
  }

  private rests() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.paper.hidden = true
    delete this.panel.dataset['moves']
    this.panel.style.removeProperty('translate')
    this.panel.style.removeProperty('clip-path')
  }

  /** It closes: a copy goes back into what it came from, since the panel itself is no longer there. */
  leave(): void {
    cancelAnimationFrame(this.frame)
    this.watches.disconnect()
    window.removeEventListener('resize', this.again)
    if (calm() || this.panel.offsetWidth === 0) return
    if (left) away(left)
    const copy = document.createElement('div')
    copy.className = 'panel-goes'
    copy.inert = true
    copy.setAttribute('aria-hidden', 'true')
    const paper = document.createElement('div')
    paper.className = 'panel-paper'
    const words = wordsOf(this.panel, this.to)
    const { scrollTop } = this.panel
    copy.append(paper, ...(words ? [words] : []))
    document.body.append(copy)
    if (words) words.scrollTop = scrollTop
    drawn(paper, this.at)
    left = { copy, at: this.at, opener: this.opener, frame: 0 }
    // Another may take it from here at once, in the same breath.
    left.frame = requestAnimationFrame(() => left?.copy === copy && back(left, performance.now()))
  }
}

/** What was on it, as it was, for as long as it takes to go: under no name of its own, so nothing finds it. */
function wordsOf(panel: HTMLElement, { x, y, w, h }: Box): HTMLElement | null {
  const words = panel.cloneNode(true)
  if (!(words instanceof HTMLElement)) return null
  words.classList.remove('sheet')
  words.classList.add('panel-words')
  for (const name of ['role', 'aria-modal', 'aria-labelledby', 'aria-label', 'data-moves']) words.removeAttribute(name)
  for (const el of words.querySelectorAll('[id]')) el.removeAttribute('id')
  words.removeAttribute('style')
  Object.assign(words.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` })
  return words
}

/** Back into what was pressed, or out of sight where there is nothing to go back to. */
function back(gone: Left, since: number) {
  const { copy, at, opener } = gone
  const home = isPhone(room()) ? null : seen(opener)
  const was: Box = { x: at.one('x').t, y: at.one('y').t, w: at.one('w').t, h: at.one('h').t, r: at.one('r').t }
  at.to(home ?? beginsAt(was, null, room()))
  copy.dataset['goes'] = home ? 'home' : 'away'
  const paper = copy.querySelector<HTMLElement>('.panel-paper')
  let last = since
  const step = (now: number) => {
    stepped(at, now - last)
    last = now
    if (paper) drawn(paper, at)
    if (isAt(at) || now - since > GONE) {
      if (left?.copy === copy) away(left)
      return
    }
    gone.frame = requestAnimationFrame(step)
  }
  gone.frame = requestAnimationFrame(step)
}
