// A picture of anything the painter draws (painter.ts), as large as there is room for it: what stands in it is its own, and it is only drawn
// again where something of it is another.
import { painterNow, placeIn, seenFrom, type Scene, type Solid } from './painter.ts'

const CLAMP = 2
const AWAY = 0.6
export function numbersOf({ x, y, turn, scale, tall, over, there, lit, made, teeth = 0 }: Solid): readonly number[] {
  const at = [x, y, turn, scale, tall, over, there, lit, teeth]
  return at.concat(
    made.flat,
    made.wood,
    made.clear,
    made.top.upTo,
    made.under.upTo,
    made.colour,
    made.top.colour,
    made.under.colour,
  )
}
export class Picture {
  readonly el = document.createElement('canvas')
  private see: readonly number[] = []
  private drawn = ''
  constructor(says: string) {
    this.el.role = 'img'
    this.el.ariaLabel = says
  }
  shows(sceneAt: (ratio: number) => Scene): void {
    const { clientWidth: wide, clientHeight: tall } = this.el
    const painter = painterNow()
    if (!painter || wide === 0) return
    const dpr = this.el.closest('[data-mini]') ? AWAY : Math.min(CLAMP, window.devicePixelRatio || 1)
    const [w, h] = [Math.round(wide * dpr), Math.round(tall * dpr)]
    const scene = sceneAt(w / h)
    this.see = seenFrom(scene.eye, w / h)
    if (this.isAsItWas(scene, w, h)) return
    if (this.el.width !== w) this.el.width = w
    if (this.el.height !== h) this.el.height = h
    const g = this.el.getContext('2d')
    if (!g) return
    painter.draws(scene, w, h)
    g.clearRect(0, 0, w, h)
    g.drawImage(painter.canvas, 0, painter.canvas.height - h, w, h, 0, 0, w, h)
  }
  private isAsItWas({ eye: { tilt, wide, x, y }, shadow, solids }: Scene, w: number, h: number): boolean {
    const key = [w, h, tilt, wide, x, y, shadow, ...solids.flatMap(numbersOf)].map((n) => n.toFixed(4)).join()
    const is = key === this.drawn
    this.drawn = key
    return is
  }
  /** Where that is in the picture, 0…1; and on the page. */
  place(x: number, y: number, z = 0): { x: number; y: number } {
    return this.see.length === 0 ? { x: 0.5, y: 0.5 } : placeIn(this.see, x, y, z)
  }
  at(x: number, y: number, z = 0): { x: number; y: number } | null {
    const r = this.el.getBoundingClientRect()
    if (r.width === 0 || this.see.length === 0) return null
    const on = this.place(x, y, z)
    return { x: r.left + on.x * r.width, y: r.top + on.y * r.height }
  }
}
