// What was pressed last, and where it stood: what opens next grows out of it (docs/plans/panels-grow.md), and its words become the title. A row
// of a menu is gone by the time its panel is here, and what it was in with it, so it is the whole menu that is kept. Outside React.
import type { Box } from './place.ts'
import { wordsAt, type Stood } from './travels.ts'

/** A panel's own code may still be on its way: later than this, it wasn't that press. */
const LASTS = 2500
const WHOLE = '.menu, .palette'
const PRESSED = 'button, a[href], summary, label, [role="button"], [role="option"], [role="link"]'
/** More than this are not a name: nothing of it becomes a title. */
const A_NAME = 42

export interface Pressed {
  box: Box
  /** What it said, and where, if that is what a page may be called by. */
  says: { text: string; at: Stood } | null
}
let last: (Pressed & { at: number }) | null = null

/** Where it stands and how round it is; nothing where it isn't seen. */
export function boxOf(el: Element): Box | null {
  const { left, top, right, bottom, width, height } = el.getBoundingClientRect()
  if (width < 1 || height < 1) return null
  if (right < 0 || bottom < 0 || left > window.innerWidth || top > window.innerHeight) return null
  const round = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0
  return { x: left, y: top, w: width, h: height, r: Math.min(round, height / 2) }
}

function saysOf(el: Element | null): Pressed['says'] {
  const at = el && wordsAt(el)
  if (!at) return null
  const text = el.textContent.trim()
  return text.length <= A_NAME ? { text, at } : null
}

if (typeof document !== 'undefined') {
  // A key of its own opens something from nowhere in particular; Enter and Space are a press, and come as one.
  document.addEventListener('keydown', ({ key }) => key !== 'Enter' && key !== ' ' && (last = null), true)
  document.addEventListener(
    'click',
    ({ target }) => {
      if (!(target instanceof Element)) return
      const row = target.closest(PRESSED)
      const el = target.closest(WHOLE) ?? row
      const box = el && boxOf(el)
      if (box) last = { box, says: saysOf(row), at: performance.now() }
    },
    true,
  )
}

export const pressed = (): Pressed | null => (last && performance.now() - last.at < LASTS ? last : null)
