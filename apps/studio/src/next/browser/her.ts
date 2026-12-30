// Sophia's light in the browser: one, that goes from beside the page to what she reads or presses on it, to the bar while the person goes about alone, and to where the
// browser is kept while it is put away and she is still at it. It is hers wherever she is (features/light/her).
import { lapse, Springs } from '../../app/spring.ts'
import { BALL, CANVAS } from '../../features/light/her/orb.ts'
import { Presence } from '../../features/light/her/presence.ts'
import { now, workOf } from '../self/store.ts'
import { directorNow } from '../self/director.ts'

export interface Stands {
  x: number
  y: number
  r: number
}
/** Her own colour all through: on somebody else's page she is told by that. */
const lives = () => {
  const { her, muted, glad } = now()
  const is = her?.is
  const mode = is === 'speak' ? is : ('rest' as const)
  const works = Math.max(workOf(now()), is === 'check' || is === 'write' || is === 'think' ? 0.8 : 0)
  return {
    mode,
    near: 'here' as const,
    loud: () => directorNow()?.loud() ?? 0,
    tried: 0,
    muted,
    glad,
    works,
    runs: null,
  }
}

export class HerLight {
  readonly el = document.createElement('canvas')
  private readonly at = new Springs({ x: 0, y: 0, r: 0 }, 120, 19)
  private presence: Presence | null = null
  private frame = 0
  private last = 0
  private readonly where: () => Stands | null
  constructor(where: () => Stands | null) {
    this.where = where
    this.el.className = 'br-her'
    this.el.ariaHidden = 'true'
    this.el.dataset['herLight'] = ''
  }
  begins(): void {
    if (this.frame !== 0) return
    this.presence ??= new Presence(this.el, lives())
    this.last = performance.now()
    const step = (at: number) => {
      this.draws(at)
      this.frame = requestAnimationFrame(step)
    }
    this.frame = requestAnimationFrame(step)
  }
  ends(): void {
    cancelAnimationFrame(this.frame)
    this.frame = 0
  }
  /** It is there at once: it comes from nowhere else. */
  stands(at: Stands): void {
    this.at.at(at)
  }
  private draws(at: number): void {
    const dt = lapse(at, this.last) / 1000
    this.last = at
    const [is, { presence }] = [this.where(), this]
    if (!presence) return
    if (is) this.at.to(is)
    else this.at.to({ r: 0 })
    this.at.step(dt)
    presence.tells(lives())
    presence.goes(at)
    const { x, y, r } = presence.standsAt({ x: this.at.get('x'), y: this.at.get('y'), r: this.at.get('r') }, dt, at)
    const isSeen = r > 0.6
    this.el.style.visibility = isSeen ? 'visible' : 'hidden'
    if (!isSeen) return
    this.el.style.transform = `translate(${(x - CANVAS / 2).toFixed(2)}px, ${(y - CANVAS / 2).toFixed(2)}px) scale(${(r / BALL).toFixed(4)})`
    presence.light.draw(dt)
  }
}
