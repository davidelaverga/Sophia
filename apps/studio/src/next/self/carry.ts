// A paper behind the field is taken by hand: let go on the letter, the picture goes on its other side; anywhere else it goes back.
import { busy, note, opens, thingOf } from './acts.ts'
import { directorNow } from './director.ts'
import type { Stage } from './stage.ts'
import { now } from './store.ts'

interface Taken {
  id: string
  stage: Stage
  el: HTMLElement
  tab: HTMLElement
  /** Everything has its place again. */
  lays: () => void
}
/** A picture let go on it, the two are one. */
const letterOpen = () => {
  const thing = thingOf(now().open)
  return thing?.side === 'letter' ? thing : undefined
}

function isOver(id: string, { clientX: x, clientY: y }: PointerEvent): boolean {
  const letter = letterOpen()
  if (thingOf(id)?.side !== 'picture' || !letter) return false
  const r = letter.el.getBoundingClientRect()
  return x > r.left && x < r.right && y > r.top && y < r.bottom
}

export function carries(e: PointerEvent, { id, stage, el, tab, lays }: Taken): void {
  const pos = stage.pos.get(id)
  if (e.button !== 0 || !pos || now().open === id) return
  // While she speaks, or is at something, it is opened all the same: only what is under her hand isn't taken.
  if (busy()) return opens(id, true)
  const from = { x: e.clientX, y: e.clientY, px: pos.get('x'), py: pos.get('y'), s: pos.get('s') }
  const letter = letterOpen()
  let far = false
  const move = (m: PointerEvent) => {
    const [dx, dy] = [m.clientX - from.x, m.clientY - from.y]
    if (!far && Math.hypot(dx, dy) < 6) return
    far = true
    stage.carried.add(id)
    el.toggleAttribute('data-carried', true)
    tab.toggleAttribute('data-carried', true)
    el.style.maxHeight = ''
    const over = isOver(id, m)
    const s = from.s * (over ? 1.9 : 1.25)
    tab.style.width = `${String(el.offsetWidth * s)}px`
    pos.to({ x: from.px + dx, y: from.py + dy, s })
    letter?.el.toggleAttribute('data-takes', over)
  }
  const up = (m: PointerEvent) => {
    window.removeEventListener('pointermove', move)
    letter?.el.removeAttribute('data-takes')
    for (const one of [el, tab]) one.removeAttribute('data-carried')
    stage.carried.delete(id)
    if (!far) return opens(id, true)
    if (isOver(id, m)) {
      note('You put the picture on the letter')
      directorNow()?.joins()
    }
    lays()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up, { once: true })
}
