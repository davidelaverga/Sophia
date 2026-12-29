// From day to night, or back (docs/plans/night.md): the other light goes out from what was pressed until it has all of the page; and where nobody
// pressed anything, as at seven in the evening, one goes into the other, slowly. How it is seen is in next/theme/night.css.
import { flushSync } from 'react-dom'
import { grows } from './panel/worn.ts'
import { pressed } from './panel/pressed.ts'
import { lightChosen, nightNow, nightOf, onClock, type Light } from './night.ts'
import { setTheme } from './theme.ts'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function from(): { x: number; y: number } | null {
  const box = pressed()?.box
  return box ? { x: box.x + box.w / 2, y: box.y + box.h / 2 } : null
}

/** `at`: where it goes out from; null: from nowhere. */
function turns(change: () => void, at: { x: number; y: number } | null): void {
  const root = document.documentElement
  const seen = grows() && document.visibilityState === 'visible' && !calm()
  if (!seen || typeof document.startViewTransition !== 'function') {
    change()
    return
  }
  root.dataset['turns'] = at ? 'out' : 'slowly'
  if (at) {
    const far = Math.hypot(Math.max(at.x, window.innerWidth - at.x), Math.max(at.y, window.innerHeight - at.y))
    for (const [name, px] of Object.entries({ x: at.x, y: at.y, far }))
      root.style.setProperty(`--turn-${name}`, `${px}px`)
  }
  const turn = document.startViewTransition(() => flushSync(change))
  turn.ready.catch(() => undefined)
  void turn.finished.finally(() => {
    delete root.dataset['turns']
    for (const name of ['x', 'y', 'far']) root.style.removeProperty(`--turn-${name}`)
  })
}

/** Whether the page is on its way from one to the other: what draws itself is then the other at once. */
export const isTurning = (): boolean => document.documentElement.dataset['turns'] !== undefined

/** Keeps a choice for this browser and shows it; `hour`: none. */
export function chooseLight(light: Light): void {
  if (light === lightChosen()) return
  const change = () => setTheme(light === 'hour' ? null : light)
  if (nightOf(light, new Date()) === nightNow()) change()
  else turns(change, from())
}

onClock((change) => turns(change, null))
