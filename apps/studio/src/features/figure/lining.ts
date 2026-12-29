// Moves the line of who one could be (lineup.ts) and draws it: the one in the middle is alive, finely, and those at its sides
// sit still and are drawn one after another, so a slow card has them a little later and never a page that waits. Nothing here
// is React's: it is told who stands there, and which of them it is.
import { lapse } from '../../app/spring.ts'
import { AT_REST, born, live, samePose, type Living, type Pose } from './alive.ts'
import { moved, posed, type Gesture } from './gestures.ts'
import { goesRound, heldAt, letGo, offOf, oneAt, placeOf, sprung, standsAt, type Moving } from './lineup.ts'
import type { Look } from './look.ts'
import type { Studio } from './studio.ts'

/** The most dots across the one in the middle, on a slow card, and across the others. */
const DOTS = { middle: 900, slow: 480, beside: 400 }
/** Those beside them look to the middle. */
const LOOKS_IN = 0.34
/** Between one drawing of the one in the middle and the next. */
const PACE = 32
const FOLLOWS = { yaw: 0.6, pitch: 0.26 }
/** A hand that moved less than this pressed; and how far it goes for one place, in parts of the one in the middle. */
const PRESS = 6
const STEP = 0.6
/** How large the picture of the one in the middle is, with the air there is around them in it: of the line's height and of
 * its width, and in pixels at the most. */
const LARGE = { tall: 1.24, wide: 1.06, most: 660 }
/** So near the edge of the page the middle of the one beside them is, at the least. */
const EDGE = 26
/** So far of a wheel is one place. */
const TURN = 64

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const within = (n: number) => Math.min(1, Math.max(-1, n))

export interface Line {
  /** Who stands there now, and which of them the person is. */
  be: (looks: readonly Look[], at: number) => void
  does: (gesture: Gesture) => void
  stop: () => void
}

interface Asks {
  studio: Studio
  /** Another came to the middle by hand. */
  onNear: (at: number) => void
}

interface One {
  el: HTMLElement
  canvas: HTMLCanvasElement
  /** What is drawn on it: who, how many dots across, and which way they look. */
  has: { look: Look; dots: number; side: number } | null
}

const onesOf = (box: HTMLElement): One[] =>
  [...box.querySelectorAll<HTMLElement>('[data-one]')].flatMap((el) => {
    const canvas = el.querySelector('canvas')
    return canvas ? [{ el, canvas, has: null }] : []
  })

interface Held {
  id: number
  x: number
  from: number
  far: boolean
  when: number
}

class Lining implements Line {
  private readonly ones: readonly One[]
  private looks: readonly Look[]
  /** Where the line goes to, which goes on past the last. */
  private to: number
  private line: Moving
  private out: Moving = { at: calm() ? 1 : 0, speed: 0 }
  private large = 0
  /** On a narrow page they stand closer, so that who is beside them is seen to be there. */
  private close = 1
  private is: Living = born(performance.now(), Math.random)
  private pose: Pose = AT_REST
  private doing: { gesture: Gesture; since: number } | null = null
  private readonly attends = { yaw: 0, pitch: 0, loud: null, hand: false }
  private held: Held | null = null
  private dragged = false
  private turned = 0
  private frame = 0
  private last = performance.now()
  private drew = 0
  private readonly ends = new AbortController()

  private readonly box: HTMLElement
  private readonly asks: Asks

  constructor(box: HTMLElement, first: { looks: readonly Look[]; at: number }, asks: Asks) {
    this.box = box
    this.asks = asks
    this.ones = onesOf(box)
    this.looks = first.looks
    this.to = first.at
    this.line = { at: first.at, speed: 0 }
    this.measure()
    this.listen()
    this.paint(this.own(), AT_REST)
    this.place(performance.now())
    this.frame = requestAnimationFrame(this.step)
  }

  be(looks: readonly Look[], at: number): void {
    this.looks = looks
    this.to = placeOf(at, this.to, this.ones.length)
  }
  does(gesture: Gesture): void {
    this.doing = { gesture, since: performance.now() }
  }
  stop(): void {
    cancelAnimationFrame(this.frame)
    this.ends.abort()
  }

  /** Which of them the person is. */
  private own(): number {
    return oneAt(this.to, this.ones.length)
  }

  private measure(): void {
    const { clientWidth: w, clientHeight: h } = this.box
    this.large = Math.min(h * LARGE.tall, w * LARGE.wide, LARGE.most)
    this.close = Math.min(1, (w / 2 - EDGE) / (standsAt(1).x * this.large))
    this.box.style.setProperty('--large', `${this.large.toFixed(0)}px`)
  }

  private listen(): void {
    const { box } = this
    const { signal } = this.ends
    const sizes = new ResizeObserver(() => this.measure())
    sizes.observe(box)
    signal.addEventListener('abort', () => sizes.disconnect())
    box.addEventListener('pointerdown', (e) => this.down(e), { signal })
    window.addEventListener('pointermove', (e) => this.move(e), { signal })
    window.addEventListener('pointerup', (e) => this.up(e), { signal })
    window.addEventListener('pointercancel', (e) => this.up(e), { signal })
    box.addEventListener('click', (e) => this.press(e), { signal, capture: true })
    box.addEventListener('wheel', (e) => this.wheel(e), { signal, passive: false })
  }

  // ── Drawing ─────────────────────────────────────────────────────────────────────────────────────────────────────

  private dotsOf(i: number): number {
    const each = Math.min(2, window.devicePixelRatio || 1)
    const most = this.asks.studio.slow() ? DOTS.slow : DOTS.middle
    if (i === this.own()) return Math.round(Math.min(most, this.large * each))
    return Math.round(Math.min(DOTS.beside, this.large * standsAt(1).size * each))
  }
  private sideOf(i: number): number {
    return Math.sign(Math.round(offOf(i, this.to, this.ones.length).off))
  }

  private paint(i: number, how: Pose): void {
    const [one, look] = [this.ones[i], this.looks[i]]
    if (!one || !look) return
    const dots = this.dotsOf(i)
    if (one.canvas.width !== dots) Object.assign(one.canvas, { width: dots, height: dots })
    this.asks.studio.draw(one.canvas, look, how)
    one.has = { look, dots, side: this.sideOf(i) }
  }
  private stale(i: number): boolean {
    const has = this.ones[i]?.has
    return has?.look !== this.looks[i] || has?.dots !== this.dotsOf(i) || has.side !== this.sideOf(i)
  }

  private place(now: number): void {
    const does = this.doing ? moved(this.doing.gesture, now - this.doing.since) : null
    this.ones.forEach(({ el, canvas }, i) => {
      const { off, there: here } = offOf(i, this.line.at, this.ones.length)
      const { x, size, there } = standsAt(off, this.out.at)
      const across = (x * this.large * this.close).toFixed(1)
      el.style.transform = `translate(-50%, 0) translateX(${across}px) scale(${size.toFixed(4)})`
      el.style.opacity = (there * here).toFixed(3)
      el.style.visibility = there * here < 0.02 ? 'hidden' : ''
      el.style.zIndex = String(20 - Math.round(Math.abs(off) * 2))
      const mine = i === this.own() && does
      canvas.style.transform = mine
        ? `translateY(${(-does.hop * 100).toFixed(2)}%) scale(${(1 - does.stretch * 0.6).toFixed(4)}, ${(1 + does.stretch).toFixed(4)})`
        : ''
    })
  }

  /** The one in the middle, as it is by now. */
  private lives(now: number): void {
    const own = this.own()
    if (calm() || this.asks.studio.slow()) {
      if (this.stale(own)) this.paint(own, AT_REST)
      return
    }
    if (now - this.drew < PACE && !this.stale(own)) return
    this.is = live(this.is, this.attends, now, now - this.drew, Math.random)
    this.drew = now
    const { doing } = this
    const next = doing ? posed(this.is.pose, moved(doing.gesture, now - doing.since)) : this.is.pose
    if (samePose(next, this.pose) && !this.stale(own)) return
    this.pose = next
    this.paint(own, next)
  }

  /** From the middle outwards, one each time. */
  private nextBeside(): void {
    const far = (i: number) => Math.abs(offOf(i, this.to, this.ones.length).off)
    const waits = this.ones.map((_, i) => i).filter((i) => i !== this.own() && this.stale(i))
    const near = waits.toSorted((a, b) => far(a) - far(b))[0]
    if (near !== undefined) this.paint(near, { ...AT_REST, yaw: -this.sideOf(near) * LOOKS_IN })
  }

  private readonly step = (now: number): void => {
    this.frame = requestAnimationFrame(this.step)
    const dt = lapse(now, this.last, 200)
    this.last = now
    if (!this.held?.far) this.line = calm() ? { at: this.to, speed: 0 } : sprung(this.line, this.to, dt)
    this.out = sprung(this.out, 1, dt)
    this.lives(now)
    this.nextBeside()
    this.place(now)
  }

  // ── By hand ─────────────────────────────────────────────────────────────────────────────────────────────────────

  private goes(next: number): void {
    const many = this.ones.length
    const at = goesRound(many) ? next : Math.min(many - 1, Math.max(0, next))
    if (at === this.to) return
    this.to = at
    this.asks.onNear(oneAt(at, many))
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0) return
    this.held = { id: e.pointerId, x: e.clientX, from: this.line.at, far: false, when: performance.now() }
  }

  private move(e: PointerEvent): void {
    const { left, top } = this.box.getBoundingClientRect()
    const size = this.large || 1
    this.attends.yaw = within((e.clientX - left - this.box.clientWidth / 2) / size) * FOLLOWS.yaw
    this.attends.pitch = within((e.clientY - top - size * 0.45) / size) * FOLLOWS.pitch
    if (this.held?.id === e.pointerId) this.drag(this.held, e)
  }

  private drag(held: Held, e: PointerEvent): void {
    const dx = e.clientX - held.x
    if (!held.far && Math.abs(dx) < PRESS) return
    if (!held.far) {
      held.far = true
      this.box.setPointerCapture(e.pointerId)
      this.box.toggleAttribute('data-held', true)
    }
    const now = performance.now()
    const at = heldAt(held.from - dx / (this.large * STEP), this.ones.length)
    const since = Math.max(1, now - held.when)
    this.line = { at, speed: (((at - this.line.at) / since) * 1000 + this.line.speed) / 2 }
    held.when = now
    this.goes(Math.round(at))
  }

  private up(e: PointerEvent): void {
    if (this.held?.id !== e.pointerId) return
    this.dragged = this.held.far
    if (this.held.far) this.goes(letGo(this.line, this.ones.length))
    this.held = null
    this.box.toggleAttribute('data-held', false)
  }

  /** What a drag ends on wasn't pressed. */
  private press(e: MouseEvent): void {
    if (!this.dragged) return
    this.dragged = false
    e.stopPropagation()
    e.preventDefault()
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault()
    this.turned += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    if (Math.abs(this.turned) < TURN) return
    this.goes(this.to + Math.sign(this.turned))
    this.turned = 0
  }
}

export const lining = (box: HTMLElement, first: { looks: readonly Look[]; at: number }, asks: Asks): Line =>
  new Lining(box, first, asks)
