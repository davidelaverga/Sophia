// What was pressed last, and where it stood: what opens next grows out of it (docs/plans/panels-grow.md). A row of a menu is gone by the
// time its panel is here, and what it was in with it, so it is the whole menu that is kept. Outside React.
import type { Box } from './place.ts'

/** A panel's own code may still be on its way: later than this, it wasn't that press. */
const LASTS = 2500
const WHOLE = '.menu, .palette'
const PRESSED = 'button, a[href], summary, label, [role="button"], [role="option"], [role="link"]'

let last: { box: Box; at: number } | null = null

/** Where it stands and how round it is; nothing where it isn't seen. */
export function boxOf(el: Element): Box | null {
  const { left, top, right, bottom, width, height } = el.getBoundingClientRect()
  if (width < 1 || height < 1) return null
  if (right < 0 || bottom < 0 || left > window.innerWidth || top > window.innerHeight) return null
  const round = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0
  return { x: left, y: top, w: width, h: height, r: Math.min(round, height / 2) }
}

if (typeof document !== 'undefined') {
  // A key of its own opens something from nowhere in particular; Enter and Space are a press, and come as one.
  document.addEventListener('keydown', ({ key }) => key !== 'Enter' && key !== ' ' && (last = null), true)
  document.addEventListener(
    'click',
    ({ target }) => {
      const el = target instanceof Element ? (target.closest(WHOLE) ?? target.closest(PRESSED)) : null
      const box = el && boxOf(el)
      if (box) last = { box, at: performance.now() }
    },
    true,
  )
}

export const pressed = (): Box | null => (last && performance.now() - last.at < LASTS ? last.box : null)
