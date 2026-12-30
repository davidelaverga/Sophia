// The page sees the artifact that is open on it: a small picture of it is made from what is there (its paper, what is painted or shown on it, what is
// drawn), and its colours are found in that (hues.ts). Nobody who makes one has to say what colours it has. Only the artifact is looked at: not
// what it is used by, nor what Sophia marks on it, nor her light. What can’t be read, as a page in a frame, is said to be unseen.
import { huesOf, type Hues, type Seen } from './hues.ts'

/** So many each way are enough to tell its colours by. */
const SIZE = 36
/** Smaller than this, of all of it, nothing is seen from afar: a button, a letter. */
const LEAST = 0.012
/** How often it is looked at; and less often where that takes long, for the page goes first. Milliseconds. */
const AGAIN = 220
const RESTS = 40
/** On an artifact, and not of it: its controls, the marks for whose words those are, and the side that is behind. */
const NOT_ITS_OWN = 'input, select, textarea, .self-controls, .self-hours, .self-yours, .self-quotes, [inert]'
/** A mark is under words that are its own. */
const MARKED = '[data-idea]'
const SHAPES = 'path, rect, circle, ellipse, polygon'

type Pen = CanvasRenderingContext2D
const penOf = (size: number): Pen | null =>
  Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d', {
    willReadFrequently: true,
  })
interface Box {
  x: number
  y: number
  w: number
  h: number
}

/* ── What may be looked at ── */
type Shown = HTMLCanvasElement | HTMLImageElement | HTMLVideoElement
const isShown = (el: Element): el is Shown =>
  el instanceof HTMLCanvasElement || el instanceof HTMLImageElement || el instanceof HTMLVideoElement
const isThere = (el: Shown): boolean => {
  if (el instanceof HTMLImageElement) return el.complete && el.naturalWidth > 0
  return el instanceof HTMLVideoElement ? el.readyState > 1 : el.width > 0 && el.height > 0
}
/** Of another site, a picture is seen and can't be read: once one is drawn, nothing of all that is on the canvas can. */
const readable = new WeakMap<Shown, string | false>()
function canBeRead(el: Shown): boolean {
  const from = el instanceof HTMLCanvasElement ? '' : el.currentSrc
  const known = readable.get(el)
  if (known === from) return true
  if (known === false) return false
  const pen = penOf(1)
  try {
    pen?.drawImage(el, 0, 0, 1, 1)
    pen?.getImageData(0, 0, 1, 1)
    readable.set(el, from)
    return true
  } catch {
    readable.set(el, false)
    return false
  }
}

/* ── It is made small ── */
const COLOUR = /(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)|#[\da-f]{3,8}/giu
/** From its first colour to its last, down it: which way it goes isn't seen from so far. What is round is a light on it, and no colour of its own. */
function washOf(image: string, { y, h }: Box, pen: Pen): CanvasGradient | null {
  const from = image.indexOf('linear-gradient(')
  const colours = from < 0 ? null : image.slice(from).match(COLOUR)
  const [first, last] = [colours?.[0], colours?.at(-1)]
  if (!first || !last) return null
  const wash = pen.createLinearGradient(0, y, 0, y + h)
  wash.addColorStop(0, first)
  wash.addColorStop(1, last)
  return wash
}
/** Which way it is turned, with all it is on that turns; null where nothing of that turns. */
function turned({ transform }: CSSStyleDeclaration, on: DOMMatrix | null): DOMMatrix | null {
  return transform === 'none' ? on : (on ?? new DOMMatrix()).multiply(new DOMMatrix(transform))
}
/** What is on it turns with it only where it says so. */
const onwards = ({ transformStyle }: CSSStyleDeclaration, turns: DOMMatrix | null): DOMMatrix | null =>
  transformStyle === 'preserve-3d' ? turns : null
/** What only holds others may have no size of its own; what has one, and little, isn’t seen. */
const isLittle = (size: number): boolean => size > 0 && size < LEAST
/** The side of a card that is behind it: it is there, and isn’t what one sees. */
const isBehind = ({ backfaceVisibility }: CSSStyleDeclaration, turns: DOMMatrix | null): boolean =>
  backfaceVisibility === 'hidden' && turns !== null && turns.m33 < 0
/** A page has a tree of its own (things/browser.ts). */
const partsOf = (el: Element) => (el.shadowRoot ?? el).children
class Small {
  private readonly pen: Pen
  /** The paper things are on where nobody chose one: it is the page's own, and no colour of theirs. */
  private readonly plain: CanvasRenderingContext2D['fillStyle']
  private readonly of: DOMRect
  constructor(pen: Pen, el: HTMLElement) {
    this.pen = pen
    this.of = el.getBoundingClientRect()
    pen.fillStyle = getComputedStyle(el).getPropertyValue('--hb-paper').trim() || '#fff'
    this.plain = pen.fillStyle
  }
  /** Where it is in the small one. */
  private boxOf(el: Element): Box {
    const { of } = this
    const r = el.getBoundingClientRect()
    const [kx, ky] = [SIZE / of.width, SIZE / of.height]
    return { x: (r.left - of.left) * kx, y: (r.top - of.top) * ky, w: r.width * kx, h: r.height * ky }
  }
  private isPlain(colour: string): boolean {
    this.pen.fillStyle = colour
    return this.pen.fillStyle === this.plain
  }
  /** Its ground, itself where it is a picture, and all that is on it, one over the other. */
  draws(el: Element, seen = 1, on: DOMMatrix | null = null): void {
    if (el.matches(NOT_ITS_OWN)) return
    const box = this.boxOf(el)
    const size = (box.w * box.h) / SIZE ** 2
    if (isLittle(size)) return
    const style = getComputedStyle(el)
    const alpha = seen * Number(style.opacity)
    const turns = turned(style, on)
    if (style.display === 'none' || alpha < 0.05 || isBehind(style, turns)) return
    this.pen.globalAlpha = alpha
    if (size > 0 && style.visibility !== 'hidden') this.itself(el, box, style)
    if (!isShown(el)) for (const child of partsOf(el)) this.draws(child, alpha, onwards(style, turns))
  }
  private itself(el: Element, box: Box, { backgroundColor, backgroundImage, fill }: CSSStyleDeclaration): void {
    if (!el.matches(MARKED)) this.grounds(box, backgroundColor, backgroundImage)
    if (isShown(el)) {
      if (isThere(el) && canBeRead(el)) this.pen.drawImage(el, box.x, box.y, box.w, box.h)
    } else if (el.matches(SHAPES) && fill !== 'none') this.shapes(box, fill)
  }
  private grounds(box: Box, colour: string, image: string): void {
    const wash = washOf(image, box, this.pen)
    // It is as if it were grey: it is there, and has no colour.
    this.pen.fillStyle = wash ?? (this.isPlain(colour) ? '#808080' : colour)
    this.pen.fillRect(box.x, box.y, box.w, box.h)
  }
  /** Not as it is, but as much of it. */
  private shapes({ x, y, w, h }: Box, fill: string): void {
    this.pen.fillStyle = fill
    this.pen.beginPath()
    this.pen.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7)
    this.pen.fill()
  }
}

/** The colours of an artifact, as it is seen now. */
export function seenIn(el: HTMLElement, hadTwo = false): Seen {
  const pen = penOf(SIZE)
  if (!pen || el.getBoundingClientRect().width === 0) return 'unseen'
  new Small(pen, el).draws(el)
  return huesOf(pen.getImageData(0, 0, SIZE, SIZE).data, SIZE, hadTwo)
}

/** What was seen of each when it was last looked at: for where it is there by its name only, or on another page. */
const known = new WeakMap<HTMLElement, Hues | null>()
/** `copy`: the same as that, for what isn’t on this page and was never looked at: it is seen in that, put aside for a moment. */
export function lastSeenIn(el: HTMLElement, copy: HTMLElement, wide: number): Hues | null {
  if (!known.has(el)) {
    const aside = document.createElement('div')
    aside.style.cssText = `position:fixed;top:0;left:-9999px;width:${String(wide)}px`
    aside.append(copy)
    document.body.append(aside)
    const is = seenIn(el) === 'unseen' ? seenIn(copy) : seenIn(el)
    copy.remove()
    aside.remove()
    return is === 'unseen' ? null : is
  }
  return known.get(el) ?? null
}

/** It looks at what is open again and again, for that may change at any moment. */
export class Eye {
  private next = 0
  private of: readonly HTMLElement[] = []
  /** Of several that are open, the first that has any colour; null where it isn’t time to look yet. */
  looks(all: readonly HTMLElement[], now: number, hadTwo: boolean): { of: HTMLElement | null; seen: Seen } | null {
    const isSame = all.length === this.of.length && all.every((el, i) => el === this.of[i])
    if (isSame && now < this.next) return null
    const began = performance.now()
    this.of = all
    const each = all.map((el) => ({ of: el, seen: this.sees(el, hadTwo) }))
    this.next = now + Math.max(AGAIN, (performance.now() - began) * RESTS)
    return each.find(({ seen }) => seen !== null && seen !== 'unseen') ?? each[0] ?? { of: null, seen: null }
  }
  private sees(el: HTMLElement, hadTwo: boolean): Seen {
    const is = seenIn(el, hadTwo)
    if (is === 'unseen') return known.has(el) ? (known.get(el) ?? null) : is
    known.set(el, is)
    return is
  }
}
