// What is on two pages of a panel is one thing (docs/plans/panels-grow.md): it goes from where it was to where it is, and nothing of it is seen
// twice. What was pressed becomes the title, and goes back to its row; whoever it is about goes from the bar to the menu to Settings. The rest
// comes as the paper gets to it. Outside React.
import type { Box } from './place.ts'

/** Said on what goes from one page to another. */
const TRAVELS = 'travels'

export interface Stood {
  x: number
  y: number
  w: number
  h: number
  size: number
  weight: string
}
type Places = ReadonlyMap<string, Stood>

const EASE = 'cubic-bezier(0.3, 0.75, 0.12, 1)'
/** Goes a little past, and comes back: for a light, not for words. */
const LANDS = 'cubic-bezier(0.3, 1.32, 0.5, 1)'

/** The words of it as they are written, not the box they are in. */
export function wordsAt(el: Element): Stood | null {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (node) =>
    node.nodeValue?.trim() && node.parentElement?.checkVisibility() && !node.parentElement.closest('.tip, .sr-only')
      ? NodeFilter.FILTER_ACCEPT
      : NodeFilter.FILTER_SKIP,
  )
  const node = walk.nextNode()
  if (!node?.parentElement) return null
  const range = document.createRange()
  range.selectNodeContents(node)
  return stood(node.parentElement, range.getBoundingClientRect())
}

function stood(el: Element, { x, y, width, height } = el.getBoundingClientRect()): Stood | null {
  if (width < 1 || height < 1) return null
  const { fontSize, fontWeight } = getComputedStyle(el)
  return { x, y, w: width, h: height, size: Number.parseFloat(fontSize), weight: fontWeight }
}

/** Where each thing that travels is on this page. */
export function placesOf(panel: ParentNode | null): Places {
  const all = new Map<string, Stood>()
  if (!panel) return all
  for (const el of panel.querySelectorAll<HTMLElement>(`[data-${TRAVELS}]`)) {
    const at = stood(el)
    if (at) all.set(el.dataset[TRAVELS] ?? '', at)
  }
  return all
}

/** What is on a drop goes with it: where the drop is now, and how much of its way it has gone, 0…1. */
export type Rides = (drop: Box, gone: number) => void

interface Way {
  x: number
  y: number
  by: number
  is: Stood
}
function wayOf(el: HTMLElement, was: Stood, words: boolean): Way | null {
  const is = words ? wordsAt(el) : stood(el)
  if (!is) return null
  const by = words ? was.size / is.size : was.w / is.w
  const box = el.getBoundingClientRect()
  // Words go by where they begin on their line; the rest by its corner.
  return words
    ? { x: was.x - (is.x - box.x) * by - box.x, y: was.y + was.h / 2 - (is.y + is.h / 2 - box.y) * by - box.y, by, is }
    : { x: was.x - box.x, y: was.y - box.y, by, is }
}

const smooth = (t: number) => {
  const is = Math.max(0, Math.min(1, t))
  return is * is * (3 - 2 * is)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** In the middle of the drop while that is small, and from there to its own place in the panel; or, going `home`, the other way round. */
export function rides(el: HTMLElement, was: Stood, words: boolean, panel: Box, home = false): Rides | null {
  const way = wayOf(el, was, words)
  if (!way) return null
  const box = el.getBoundingClientRect()
  const { is } = way
  // Its own middle, from the panel's corner.
  const [ox, oy] = [is.x + is.w / 2 - panel.x, is.y + is.h / 2 - panel.y]
  el.style.transformOrigin = `${is.x + is.w / 2 - box.x}px ${is.y + is.h / 2 - box.y}px`
  return (drop, gone) => {
    if (!home && gone >= 1 && Math.abs(drop.w - panel.w) < 0.5) {
      for (const name of ['transform', 'transform-origin']) el.style.removeProperty(name)
      return
    }
    const there = smooth(home ? 1 - gone : gone)
    const x = mix(drop.x + drop.w / 2, drop.x + ox, there)
    const y = mix(drop.y + Math.min(drop.h / 2, was.h / 2 + 8), drop.y + oy, there)
    const by = mix(way.by, 1, there)
    el.style.transform = `translate(${x - is.x - is.w / 2}px, ${y - is.y - is.h / 2}px) scale(${by})`
  }
}

/** By itself, from where it was to where it is: as large on the way as it is then. */
function goes(el: HTMLElement, was: Stood, words: boolean, beside = 0): void {
  const way = wayOf(el, was, words)
  if (!way) return
  el.style.transformOrigin = '0 0'
  const goesBy = el.animate(
    [
      { transform: `translate(${way.x}px, ${way.y}px) scale(${way.by})`, ...(words && { fontWeight: was.weight }) },
      { transform: 'none', ...(words && { fontWeight: way.is.weight }) },
    ],
    { duration: words ? 460 : 560, easing: words ? EASE : LANDS, fill: 'backwards' },
  )
  goesBy.onfinish = () => el.style.removeProperty('transform-origin')
  // A word goes round what is on its way, and not over it.
  if (words && beside > 0)
    el.animate([{ translate: '0 0' }, { translate: `${beside}px 0`, offset: 0.36 }, { translate: '0 0' }], {
      duration: 460,
      easing: 'ease-in-out',
    })
}

/** So far to the side as someone's light is wide. */
const ROUND = 62

/** What each page of a panel is made of, as deep as something is one thing to look at. */
const LARGE = 96
function rowsOf(el: Element, deep = 0): HTMLElement[] {
  return [...el.children].flatMap((one) => {
    if (!(one instanceof HTMLElement) || one.offsetHeight < 1) return []
    const parts = [...one.children].filter((c) => c instanceof HTMLElement && c.offsetHeight > 0)
    const whole =
      deep > 3 ||
      parts.length < 2 ||
      one.offsetHeight < LARGE ||
      one.matches('[data-whole], figure, button, label, .field, .panel-you')
    return whole ? [one] : rowsOf(one, deep + 1)
  })
}

interface Comes {
  panel: HTMLElement
  /** The page it took over from, if any: where its things were, its title, and what was pressed there. */
  was: Places
  pressed: Stood | null
  /** The title there was, as one goes back to the row it came from. */
  title: Stood | null
  way: 'out' | 'on' | 'back'
  /** Where the paper comes from, and where the panel is. */
  from: { x: number; y: number }
  to: Box
}

/** What is on this page and was on the last, each from where it was. What is on the drop as it sets out is given back, to go with it. */
function setsOut({ panel, was, pressed, title, way, to }: Comes): {
  travels: readonly Element[]
  riding: readonly Rides[]
} {
  const travels: Element[] = []
  const riding: Rides[] = []
  const sets = (el: HTMLElement | null, at: Stood | null | undefined, words: boolean) => {
    if (!el || !at) return
    const beside = words && way === 'on' && travels.length > 0 ? ROUND : 0
    travels.push(el)
    const ride = way === 'out' ? rides(el, at, words, to) : null
    if (ride) riding.push(ride)
    else goes(el, at, words, beside)
  }
  for (const el of panel.querySelectorAll<HTMLElement>(`[data-${TRAVELS}]`))
    sets(el, was.get(el.dataset[TRAVELS] ?? ''), false)
  if (way === 'back') sets(title && rowPressed(panel), title, true)
  else sets(panel.querySelector<HTMLElement>('.sheet-head h2'), pressed, true)
  return { travels, riding }
}

/** One page gives way to another: what was on it is gone before the next is there. */
const AFTER = { out: 70, on: 110, back: 110 }
/** The last of it comes so much after the first. */
const LATEST = 210

/** Every row comes from the side the paper does, and as that gets to it; what travels goes by itself. */
export function comes(all: Comes): readonly Rides[] {
  const { panel, way, from } = all
  const { travels, riding } = setsOut(all)
  const box = panel.getBoundingClientRect()
  const far = Math.hypot(box.width, box.height)
  for (const one of rowsOf(panel)) {
    if (travels.some((t) => t.contains(one))) continue
    const at = one.getBoundingClientRect()
    const [dx, dy] = [at.x + at.width / 2 - from.x, at.y + at.height / 2 - from.y]
    // What is pressed in a page of its own is pressed where that is: it only comes to be seen.
    const still = one.matches('iframe') || one.querySelector('iframe') !== null
    const by = still ? '0 0' : `${-dx * 0.06}px ${Math.max(-26, Math.min(26, -dy * 0.1))}px`
    const frames = [
      { opacity: 0, translate: by },
      { opacity: 1, translate: '0 0' },
    ]
    const delay = AFTER[way] + Math.min(1, Math.hypot(dx, dy) / far) * LATEST
    for (const part of apartFrom(one, travels))
      part.animate(frames, { duration: 420, delay, easing: EASE, fill: 'backwards' })
  }
  return riding
}
/** What holds something that travels is there from the beginning: the rest of it comes. */
const apartFrom = (one: HTMLElement, travels: readonly Element[]): readonly HTMLElement[] =>
  travels.some((t) => one.contains(t))
    ? [...one.querySelectorAll<HTMLElement>('*')].filter(
        (part) => part.children.length === 0 && !travels.some((t) => t.contains(part)),
      )
    : [one]

/** ── The way one has gone, row by row, to give each its words back ── */
const gone: string[] = []
export function goneBy(way: Comes['way'], text: string | null): void {
  if (way === 'out') gone.length = 0
  if (way === 'back') gone.pop()
  else gone.push(text ?? '')
}
/** The row one had gone on by, on the page one is back at; asked before that is forgotten. */
function rowPressed(panel: HTMLElement): HTMLElement | null {
  const by = gone.at(-1)
  if (!by) return null
  const all = [
    ...panel.querySelectorAll<HTMLElement>('.panel-row > span:first-child, [role="menuitem"] > span:first-child'),
  ]
  return all.find((el) => el.textContent.trim() === by) ?? null
}
