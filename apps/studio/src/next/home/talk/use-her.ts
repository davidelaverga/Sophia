// Her light in a talk on Home: the one she has in the person's own space (self/presence.ts), over the page. She has no place of her own there: she is by
// what is said, at the foot of it; at what she speaks of, and of that at the very line; and at what she makes, where she is at it. She goes from one to the
// other as she does there, on springs; and comes from where she was on the board, and goes back.
import { lapse } from '../../../app/spring.ts'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { leftAt } from '../../../app/passage.ts'
import { leavesFace } from '../../../features/personal/face/from-home.ts'
import { calm } from '../../../features/home/moves.ts'
import { directorNow } from '../../self/director.ts'
import { isAt, looksNow } from '../../self/elsewhere.ts'
import { BALL } from '../../../features/light/her/orb.ts'
import { Presence, type Lives, type Stands } from '../../../features/light/her/presence.ts'
import { Springs } from '../../self/spring.ts'
import { now as selfNow } from '../../self/store.ts'
import type { Point } from '../../self/types.ts'

/** How large she is by what is said; at a piece of the board; at what she tells of what she made; and at her work. */
const ROUND = { here: 38, piece: 21, tells: 16, work: 13 }
export const loud = (): number => directorNow()?.loud() ?? 0

const PAGE = '.vh-home'
const PIECES = { today: '.hb-today', notes: '.hb-notes', projects: '.hb-projects', waits: '.hb-lead' }
/** By the edge of the window there is room for her too. */
const inside = (x: number) => Math.max(ROUND.piece + 5, x)
const middle = ({ x, y, width, height }: DOMRect) => ({ x: x + width / 2, y: y + height / 2 })

interface Now extends Omit<Lives, 'loud'> {
  /** Where she works, on the page. */
  at: (() => Point | null) | null
}

/** At the edge of the piece, by the line she is at; or at its corner, before she is at any. */
function atPiece(mode: Now['mode']): Stands | null {
  const looks = looksNow()
  const piece =
    looks && isAt(looks, mode) && document.querySelector(`.hb ${PIECES[looks.piece]}`)?.getBoundingClientRect()
  if (!piece || piece.width === 0) return null
  const line = document.querySelector('.hb [data-spoken]')?.getBoundingClientRect()
  // A button is stood by, and not on.
  if (line && looks.piece === 'waits') return { x: inside(line.x - 4), y: line.y + 4, r: ROUND.piece }
  return { x: inside(piece.x), y: line ? middle(line).y : piece.y + 6, r: ROUND.piece }
}
/** At something, wherever that is; null by what is said. */
function goesTo({ at, mode }: Now): Stands | null {
  const works = at?.()
  if (works) return { ...works, r: ROUND.work }
  const piece = atPiece(mode)
  if (piece) return piece
  const hand = selfNow().hand?.()
  return hand ? { ...hand, r: mode === 'speak' ? ROUND.tells : ROUND.work } : null
}
/** From one thing she tells of to the next she doesn't go back to her place, nor does that open and close under what is said. */
const STAYS = 700
class Goes {
  private last: { is: Stands; at: number } | null = null
  to(now: Now, at: number): Stands | null {
    const is = goesTo(now)
    if (is) this.last = { is, at }
    else if (this.last && at - this.last.at > STAYS) this.last = null
    return this.last?.is ?? null
  }
}
/** Where her light was on the board. */
function comesFrom(place: HTMLElement): Stands {
  const was = document.querySelector('.hb-her')?.getBoundingClientRect()
  const r = (was?.width ?? 0) / 2
  return was && r > 0 ? { x: was.x + r, y: was.y + r, r } : { ...middle(place.getBoundingClientRect()), r: ROUND.here }
}
const px = (n: number) => `${n.toFixed(2)}px`

/** `place`: where she is by what is said. */
export function useHer(live: Now, evening: boolean): RefObject<HTMLDivElement | null> {
  const place = useRef<HTMLDivElement>(null)
  const her = useRef<Presence | null>(null)
  const now = useRef(live)
  now.current = live
  useLayoutEffect(() => {
    const el = place.current
    const page = el?.closest<HTMLElement>(PAGE)
    if (!el || !page) return undefined
    const [box, canvas] = [document.createElement('div'), document.createElement('canvas')]
    box.className = 'ht-her'
    box.ariaHidden = 'true'
    box.append(canvas)
    page.append(box)
    const is = new Presence(canvas, { ...now.current, loud })
    her.current = is
    const stands = new Springs({ ...comesFrom(el) }, 54, 13.8)
    const [goes, talk] = [new Goes(), el.closest('.ht')]
    let [frame, last] = [0, performance.now()]
    const step = (at: number) => {
      const dt = lapse(at, last) / 1000
      last = at
      const away = goes.to(now.current, at)
      if (talk?.hasAttribute('data-out') !== (away !== null)) talk?.toggleAttribute('data-out', away !== null)
      stands.to({ ...(away ?? { ...middle(el.getBoundingClientRect()), r: ROUND.here }) })
      stands.step(dt)
      is.goes(at)
      is.light.draw(dt, calm())
      const { x, y, r } = is.standsAt({ x: 0, y: 0, r: stands.get('r') * is.seenAs(at) }, dt, at)
      box.style.transform = `translate(${px(stands.get('x'))}, ${px(stands.get('y'))})`
      canvas.style.transform = `translate(${px(x)}, ${px(y)}) scale(${(r / BALL).toFixed(4)})`
      page.style.setProperty('--feels', is.light.color())
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      is.light.stop()
      her.current = null
      box.remove()
      page.style.removeProperty('--feels')
      // Whatever comes next has her from here: the board, or their own space.
      const [x, y, r] = [stands.get('x'), stands.get('y'), stands.get('r')]
      leavesFace(new DOMRect(x - r, y - r, r * 2, r * 2), () => undefined)
      leftAt({ x, y, size: r * 2 })
    }
  }, [])
  useLayoutEffect(() => her.current?.tells({ ...now.current, loud }))
  useEffect(() => {
    if (her.current) her.current.light.wants.night = evening ? 1 : 0
  }, [evening])
  return place
}
