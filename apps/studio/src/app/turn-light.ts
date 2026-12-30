// From day to night, or back (docs/plans/night.md): the other one is ink, that runs from what was pressed, or from Sophia where it was said to her, until it has all of
// the page, and dries into it (ink.ts). Where nobody asked, as at seven in the evening, one goes into the other, slowly. How it is seen is in
// next/theme/night.css.
import { flushSync } from 'react-dom'
import { frontAt, ink, LASTS, paperAt, type Ink } from './ink.ts'
import { grows } from './panel/worn.ts'
import { pressed } from './panel/pressed.ts'
import { lightChosen, nightNow, nightOf, onClock, type Light } from './night.ts'
import { setTheme } from './theme.ts'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
interface Point {
  x: number
  y: number
}
const middleOf = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }): Point => ({
  x: x + w / 2,
  y: y + h / 2,
})
/** Where Sophia's light is, the largest where there are two of it. */
function herLight(): Point | null {
  const all = [...document.querySelectorAll('[data-her-light]')].filter((el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
  )
  const boxes = all.map((el) => el.getBoundingClientRect()).filter(({ width }) => width > 0)
  const box = boxes.toSorted((a, b) => b.width - a.width)[0]
  return box ? middleOf({ x: box.x, y: box.y, w: box.width, h: box.height }) : null
}
/** From what was pressed; from her; and by a key where she isn't, from the middle of the bar. */
function from(): Point {
  const box = pressed()?.box
  return box ? middleOf(box) : (herLight() ?? { x: window.innerWidth / 2, y: 0 })
}

/** How many of them there have been: what is over takes nothing from the one that came after it. */
let turned = 0
/** As far as the ink has run the page that comes is there: both go by the same clock. */
function runs(well: Ink, at: Point): void {
  const far = Math.hypot(Math.max(at.x, window.innerWidth - at.x), Math.max(at.y, window.innerHeight - at.y))
  const steps = Array.from({ length: 61 }, (_, i) => paperAt(frontAt(i / 60, far)))
  const clipPath = steps.map((r) => `circle(${r.toFixed(1)}px at ${String(at.x)}px ${String(at.y)}px)`)
  const goes = document.documentElement.animate(
    { clipPath },
    { duration: LASTS, fill: 'both', pseudoElement: '::view-transition-new(root)' },
  )
  const step = () => {
    const k = Math.min(1, Number(goes.currentTime ?? LASTS) / LASTS)
    well.runs(frontAt(k, far))
    if (k < 1 && goes.playState === 'running') requestAnimationFrame(step)
  }
  step()
}

/** `at`: where it runs from; null: from nowhere. */
function turns(change: () => void, at: Point | null): void {
  const root = document.documentElement
  const seen = grows() && document.visibilityState === 'visible' && !calm()
  if (!seen || typeof document.startViewTransition !== 'function') {
    change()
    return
  }
  const well = at && ink(at, !nightNow())
  root.dataset['turns'] = well ? 'ink' : 'slowly'
  turned += 1
  const nth = turned
  const turn = document.startViewTransition(() => {
    flushSync(change)
    if (well) document.body.append(well.el)
  })
  turn.ready.then(() => well && runs(well, at)).catch(() => undefined)
  void turn.finished.finally(() => {
    well?.ends()
    if (nth === turned) delete root.dataset['turns']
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
