// Her light in a talk on Home: the one she has in the person's own space (self/presence.ts), in the piece the talk is in. She comes there from
// where she was on the board, and goes back from there.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { leftAt } from '../../../app/passage.ts'
import { calm, SPRING } from '../../../features/home/moves.ts'
import { leavesFace } from '../../../features/personal/face/from-home.ts'
import { directorNow } from '../../self/director.ts'
import { BALL } from '../../self/orb.ts'
import { Presence, type Lives } from '../../self/presence.ts'

/** As large as she is there; and how far she is let be seen, for what of her goes out of her. */
const ROUND = 46
export const loud = (): number => directorNow()?.loud() ?? 0

const BOARD = '.hb'
/** Where it stands on the board, and not where it is on its way there. */
function standsAt(one: HTMLElement, board: HTMLElement): { x: number; y: number } {
  let [x, y] = [one.offsetWidth / 2, one.offsetHeight / 2]
  for (let up: Element | null = one; up instanceof HTMLElement && up !== board; up = up.offsetParent)
    [x, y] = [x + up.offsetLeft, y + up.offsetTop]
  return { x, y }
}
/** From where her light was, to here. */
function comesFrom(her: HTMLElement, zoom: number): void {
  const was = document.querySelector('.hb-her')?.getBoundingClientRect()
  if (!was || was.width === 0 || calm()) return
  const is = her.getBoundingClientRect()
  // Her light there is as wide as it is high; its box is longer.
  const half = was.width / 2
  const [x, y] = [(was.x + half - is.x) / zoom, (was.y + half - is.y) / zoom]
  const by = `translate(${String(x)}px, ${String(y)}px) scale(${String(half / (ROUND * zoom))})`
  her.animate([{ transform: by }, { transform: 'none' }], { duration: 760, easing: SPRING })
}

/**
 * She is drawn over the board, and not in the piece: as that comes to the front, and grows, she only goes to her place in it. `place`: where
 * that is in the piece.
 */
export function useHer(live: Omit<Lives, 'loud'>, evening: boolean): RefObject<HTMLDivElement | null> {
  const place = useRef<HTMLDivElement>(null)
  const her = useRef<Presence | null>(null)
  const now = useRef(live)
  now.current = live
  useLayoutEffect(() => {
    const el = place.current
    const board = el?.closest<HTMLElement>(BOARD)
    if (!el || !board) return undefined
    const [box, canvas] = [document.createElement('div'), document.createElement('canvas')]
    box.className = 'ht-her'
    box.ariaHidden = 'true'
    box.append(canvas)
    board.append(box)
    const is = new Presence(canvas, { ...now.current, loud })
    her.current = is
    const lit = el.closest<HTMLElement>('.ht')
    const puts = () => {
      const { x, y } = standsAt(el, board)
      box.style.left = `${String(x)}px`
      box.style.top = `${String(y)}px`
    }
    puts()
    comesFrom(box, board.currentCSSZoom)
    let [frame, last] = [0, performance.now()]
    const step = (at: number) => {
      const dt = Math.min(0.05, (at - last) / 1000)
      last = at
      puts()
      is.goes(at)
      is.light.draw(dt)
      const { x, y, r } = is.standsAt({ x: 0, y: 0, r: ROUND * is.seenAs(at) }, dt, at)
      canvas.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${(r / BALL).toFixed(4)})`
      lit?.style.setProperty('--feels', is.light.color())
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      is.light.stop()
      her.current = null
      // Whatever comes next has her from here: the board, or their own space.
      const { x, y } = box.getBoundingClientRect()
      box.remove()
      leavesFace(new DOMRect(x - ROUND, y - ROUND, ROUND * 2, ROUND * 2), () => undefined)
      leftAt({ x, y, size: ROUND * 2 })
    }
  }, [])
  useLayoutEffect(() => her.current?.tells({ ...now.current, loud }))
  useEffect(() => {
    if (her.current) her.current.light.wants.night = evening ? 1 : 0
  }, [evening])
  return place
}
