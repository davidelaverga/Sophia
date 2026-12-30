// The element map of one render (VP-08): each element a comment can be pinned to, with where it sits in the frame as
// fractions of the frame's fixed page. No generator stamps element ids yet, so the map is SIMULATED: it comes with the
// recorded version, and the page says so. The map is drawn by the host above the frame; nothing is asked of the frame.
// Pure.

export interface ElementBox {
  readonly id: string
  /** What the element is, in words: the marker's and the picker's name. */
  readonly label: string
  /** Left, top, width and height, each 0..1 of the frame. */
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export const ELEMENTS_MOST = 60
const fraction = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1
const named = (value: unknown, most: number): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= most

const inFrame = (start: unknown, size: unknown): boolean =>
  fraction(start) && fraction(size) && size !== 0 && start + size <= 1.0001

function readBox(value: unknown): ElementBox | null {
  if (typeof value !== 'object' || value === null) return null
  const get = (key: string): unknown => Reflect.get(value, key)
  const [id, label, x, y, w, h] = [get('id'), get('label'), get('x'), get('y'), get('w'), get('h')]
  if (!named(id, 80) || !named(label, 80) || !inFrame(x, w) || !inFrame(y, h)) return null
  return fraction(x) && fraction(y) && fraction(w) && fraction(h) ? { id, label, x, y, w, h } : null
}

/** A map as read: boxes that are not boxes are left out, and a second box of one id is not a box. */
export function readElements(value: unknown): ElementBox[] {
  const list: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'elements') : null
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const out: ElementBox[] = []
  for (const item of list.slice(0, ELEMENTS_MOST)) {
    const box = readBox(item)
    if (!box || seen.has(box.id)) continue
    seen.add(box.id)
    out.push(box)
  }
  return out
}

const percent = (n: number): string => `${String(Math.round(n * 10000) / 100)}%`

/** Where a box sits over the frame, as the four CSS lengths. */
export const boxStyle = (box: ElementBox) => ({
  left: percent(box.x),
  top: percent(box.y),
  width: percent(box.w),
  height: percent(box.h),
})

/** Where a pin's marker sits: on the element's top right corner. */
export const markerStyle = (box: ElementBox) => ({ left: percent(box.x + box.w), top: percent(box.y) })

/** The element's name, or what is said of an element this render does not have. */
export const elementName = (boxes: readonly ElementBox[], id: string): string =>
  boxes.find((b) => b.id === id)?.label ?? 'an element this render does not have'
