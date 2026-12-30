// Where the browser stands on the page: kept in the middle of the bar, wherever that is on the page one is at, and with the page under it. And how all of the pages are
// set out at once, each as large as lets all of them be seen. It reads how large things are, and moves nothing.
const isThere = (el: Element) =>
  el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().width > 0
const firstOf = (what: string): DOMRect | undefined =>
  [...document.querySelectorAll(what)].find(isThere)?.getBoundingClientRect()
const lastOf = (what: string): DOMRect | undefined =>
  [...document.querySelectorAll(what)].filter(isThere).at(-1)?.getBoundingClientRect()

/** Between what is at both sides of the bar; and no wider than an address needs. */
const WIDE = 860
const NARROW = 760
export function placeOf(el: HTMLElement): void {
  const places = lastOf('.bar-places')
  const middle = places ? places.top + places.height / 2 : 32
  const isNarrow = window.innerWidth < NARROW
  const side = places ? places.left - window.innerWidth / 2 - 22 : 340
  const wide = isNarrow ? window.innerWidth - 12 : Math.min(WIDE, Math.max(420, side * 2))
  el.style.setProperty('--br-y', `${middle.toFixed(1)}px`)
  // Between the mark of the app and the places there is only room for one thing on a phone.
  const first = isNarrow ? firstOf('.bar-places :is(a, button)') : undefined
  el.style.setProperty('--br-x', first ? `${(first.left - 28).toFixed(1)}px` : '50%')
  el.style.setProperty('--br-wide', `${wide.toFixed(1)}px`)
  // On a phone the address has a line of its own under the bar.
  el.style.setProperty('--br-top', `${(middle + (isNarrow ? 76 : 32)).toFixed(1)}px`)
}

export interface Point {
  x: number
  y: number
}
export interface Tile extends Point {
  s: number
  w: number
  h: number
}
const [GAP, PAD, LABEL] = [30, 26, 54]
/** With a few of them, the one that was seen is large, and the others are by it, one under the other. Pure. */
function besideOne(many: number, { w, h }: { w: number; h: number }, first: number): readonly Tile[] {
  const others = many - 1
  const between = ((others - 1) * (LABEL + GAP / 2)) / h
  const across = (w - 2 * PAD - GAP) / w
  const s = (across - between) / (others + 1)
  const large = Math.min(across - s, 1 - (2 * PAD + LABEL) / h)
  const [left, top] = [(w - w * (large + s) - GAP) / 2, (h - h * large - LABEL) / 2]
  return Array.from({ length: many }, (_, i) => {
    if (i === first) return { x: left, y: top, s: large, w: w * large, h: h * large }
    const nth = i < first ? i : i - 1
    return { x: left + w * large + GAP, y: top + nth * (h * s + LABEL + GAP / 2), s, w: w * s, h: h * s }
  })
}
/** Pure. */
export function tilesOf(many: number, room: { w: number; h: number }, first = 0): readonly Tile[] {
  const { w, h } = room
  if (many === 0 || w <= 0 || h <= 0) return []
  if (w >= 900 && (many === 3 || many === 4)) return besideOne(many, room, first)
  const cols = w < 620 ? Math.min(2, many) : many <= 3 ? many : Math.ceil(many / 2)
  const rows = Math.ceil(many / cols)
  const wide = (w - 2 * PAD - (cols - 1) * GAP) / cols / w
  const tall = (h - 2 * PAD - (rows - 1) * GAP - rows * LABEL) / rows / h
  const s = Math.max(0.05, Math.min(wide, tall, 0.6))
  const top = (h - rows * (h * s + LABEL) - (rows - 1) * GAP) / 2
  return Array.from({ length: many }, (_, i) => {
    const [row, col] = [Math.floor(i / cols), i % cols]
    // The last line may have fewer of them: they are in the middle of it too.
    const inIt = Math.min(cols, many - row * cols)
    const left = (w - inIt * w * s - (inIt - 1) * GAP) / 2
    return { x: left + col * (w * s + GAP), y: top + row * (h * s + LABEL + GAP), s, w: w * s, h: h * s }
  })
}

/* ── Many of them, by what they are for ── */
/** What each group is for is written over it; and between two of them there is more room than between two pages. */
const [HEAD, BETWEEN, APART] = [40, 22, 46]
export interface Bands {
  tiles: readonly Tile[]
  heads: readonly Point[]
}
interface Page {
  w: number
  h: number
}
/** Each group after the one before, in its line while there is room for all of it, and else in the next; so large each page is. */
function setsOut(counts: readonly number[], { w, h }: Page, across: number): Bands & { high: number } {
  const [tiles, heads]: [Tile[], Point[]] = [[], []]
  const step = w + BETWEEN
  const most = Math.max(1, Math.floor((across + BETWEEN) / step))
  let [x, y, high] = [0, 0, 0]
  for (const n of counts) {
    const cols = Math.min(n, most)
    const wide = cols * step - BETWEEN
    if (x > 0 && x + wide > across) [x, y, high] = [0, y + high + BETWEEN, 0]
    heads.push({ x, y })
    for (let i = 0; i < n; i += 1)
      tiles.push({ x: x + (i % cols) * step, y: y + HEAD + Math.floor(i / cols) * (h + LABEL), s: 0, w, h })
    high = Math.max(high, HEAD + Math.ceil(n / cols) * (h + LABEL))
    x += wide + APART
  }
  return { tiles, heads, high: y + high }
}
/** All of the pages, as large as lets every one be seen. Pure. */
export function bandsOf(counts: readonly number[], { w, h }: { w: number; h: number }): Bands {
  const pad = w < 620 ? 8 : PAD
  let s = 0.5
  let set = setsOut(counts, { w: w * s, h: h * s }, w - 2 * pad)
  while (s > 0.05 && (set.high > h || w * s > w - 2 * pad)) {
    s -= 0.005
    set = setsOut(counts, { w: w * s, h: h * s }, w - 2 * pad)
  }
  const [left, top] = [pad, Math.min(26, Math.max(0, (h - set.high) / 2))]
  return {
    tiles: set.tiles.map((one) => ({ ...one, s, x: one.x + left, y: one.y + top })),
    heads: set.heads.map((one) => ({ x: one.x + left, y: one.y + top })),
  }
}
