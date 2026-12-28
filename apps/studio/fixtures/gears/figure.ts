// The two gears as one picture that lives (docs/plans/one-table.md): the same pair is a drawing, lies there as something solid, is made of wood
// and turns on its board, and is a drawing again to be cut out. Between any two of those it goes there, and is never another one. What it is
// made of is finish.ts’s, and how it turns turning.ts’s; here is how it is seen, and where on the page each of the two is.
import { Spring } from '../../src/next/self/spring.ts'
import { FINISHES, lookFrom, mixed, NO_COATS, Paint, type Finish, type PartId, type Piece } from './finish.ts'
import { painterNow, placeIn, seenFrom, type Scene } from './painter.ts'
import { numbersOf } from './picture.ts'
import { BIG, cutOf, pathOf } from './shape.ts'
import { standing, TALL } from './stands.ts'
import { Turning } from './turning.ts'

/** As high as the two are, with a little round them. */
const HIGH = 5.3
const BOARDED = 5.42
/** What it can go to, each by itself. */
export interface Pose {
  /** 0 a drawing, flat on its page; 1 as high as it is. */
  lift: number
  /** How far from straight above it is looked at. */
  tilt: number
  /** How much of its board is there, and how much of its shadow the page takes. */
  board: number
  shadow: number
  /** How much of the table is seen across, and what of it is in the middle. */
  wide: number
  x: number
  y: number
  /** All of it is seen, however low its picture is; 0 where it is as large as that, whatever is seen of it. */
  fits: number
}
export const DRAWN: Pose = { lift: 0, tilt: 0, board: 0, shadow: 0, wide: 8.4, x: 0, y: 0, fits: 1 }
export const LYING: Pose = { lift: 1, tilt: 0.86, board: 0, shadow: 1, wide: 8.4, x: 0, y: -0.1, fits: 1 }
export const ONBOARD: Pose = { lift: 0.72, tilt: 0, board: 1, shadow: 0, wide: 8.9, x: 0, y: -0.02, fits: 1 }

const CLAMP = 2
const AWAY = 0.6
const KEYS = ['lift', 'tilt', 'board', 'shadow', 'wide', 'x', 'y', 'fits'] as const
/** Not the toy yet, or not any more: it is a drawing, or clay. */
type Before = 'drawn' | 'clay'
const isBefore = (line: string): line is Before => line === 'drawn' || line === 'clay'
const PIECES = ['small', 'big', 'board', 'peg'] as const

export class Gears {
  readonly el: HTMLCanvasElement
  readonly turning: Turning
  /** How much of it is painted, over its lines, 0…1. */
  painted = 1
  /** What of it is there yet, as it is put together, 0…1. */
  built = 1
  /** Which of the two is pointed at. */
  points: PartId | null = null
  private finish: Finish
  private from: Finish
  private readonly dye = new Spring(1, 26, 10.5)
  private readonly pose: Readonly<Record<keyof Pose, Spring>>
  private readonly paint = { small: new Paint('small'), big: new Paint('big') }
  private readonly up = { small: new Spring(0, 190, 19), big: new Spring(0, 190, 19) }
  /** A third one after them, and the handle the small one has. */
  readonly third = new Spring(0, 44, 11)
  private readonly holds = new Spring(0, 60, 12)
  /** Paint is seen on the toy, and not on a drawing of it. */
  private coated = true
  /** How long the picture is put together or painted, and to where. */
  private goesTo: { what: 'painted' | 'built'; from: number; to: number; k: number; s: number } | null = null
  private see: readonly number[] = []
  private drawn = ''

  constructor(line: string, pose: Pose, { teeth = 10, says }: { teeth?: number; says: string }) {
    this.el = document.createElement('canvas')
    this.el.role = 'img'
    this.el.ariaLabel = says
    this.turning = new Turning(teeth)
    this.finish = FINISHES[isBefore(line) ? line : lookFrom(line).base]
    this.from = this.finish
    const spring = (key: keyof Pose) => new Spring(pose[key], 34, 11.6)
    this.pose = {
      lift: spring('lift'),
      tilt: spring('tilt'),
      board: spring('board'),
      shadow: spring('shadow'),
      wide: spring('wide'),
      x: spring('x'),
      y: spring('y'),
      fits: spring('fits'),
    }
    this.isMadeOf(line, true)
  }

  /* ── What it is, and goes to ── */
  goes(pose: Pose, still = false): void {
    for (const key of KEYS) this.pose[key][still ? 'at' : 'to'](pose[key])
  }
  /**
   * Seen exactly where another one is on the page, as large and turned as far, and drawn so there and then: what goes on from here goes on
   * from that one.
   */
  matches(other: Gears): void {
    const [mine, small, big] = [this.el.getBoundingClientRect(), other.at('small'), other.at('big')]
    if (!small || !big || mine.width === 0) return
    this.turning.like(other.turning)
    const { pair } = this.turning
    const wide = (mine.width * (pair.big.x - pair.small.x)) / Math.hypot(big.x - small.x, big.y - small.y)
    const unit = mine.width / wide
    const from = (at: number, middle: number) => (at - middle) / unit
    const x = pair.small.x - from(small.x, mine.left + mine.width / 2)
    const y = from(small.y, mine.top + mine.height / 2)
    this.goes({ ...DRAWN, wide, x, y, fits: 0 }, true)
    this.draw(0)
  }
  /** A drawing, clay, or a look of the toy (finish.ts), with the paint there is on each. */
  isMadeOf(line: string, still = false): void {
    const look = isBefore(line) ? null : lookFrom(line)
    this.coated = look !== null
    this.holds[still ? 'at' : 'to'](look?.handle ? 1 : 0)
    if (look) for (const which of ['small', 'big'] as const) this.paint[which].is(look[which], look.bare, still)
    this.dyes(FINISHES[isBefore(line) ? line : lookFrom(line).base], still)
  }
  /** From what it is made of by now, however far that had come. */
  private dyes(next: Finish, still: boolean): void {
    if (next === this.finish) return
    const k = Math.min(1, this.dye.x)
    const [from, to] = [this.from, this.finish]
    const [small, big, board, peg] = PIECES.map((is) => mixed(from[is], to[is], k))
    if (small && big && board && peg) this.from = { small, big, board, peg }
    this.finish = next
    this.dye.at(still ? 1 : 0).to(1)
  }

  /** Painted, or put together, as far as that and in so long. */
  comes(what: 'painted' | 'built', to: number, seconds: number): void {
    this.goesTo = { what, from: this[what], to, k: 0, s: seconds }
  }
  private comesOn(dt: number): void {
    if (!this.goesTo) return
    const { what, from, to, s } = this.goesTo
    const k = Math.min(1, this.goesTo.k + dt / s)
    this[what] = from + (to - from) * k
    this.goesTo = k < 1 ? { ...this.goesTo, k } : null
  }

  /* ── Drawn ── */
  draw(dt: number): void {
    this.lives(dt)
    const { clientWidth: wide, clientHeight: tall } = this.el
    const painter = painterNow()
    if (!painter || wide === 0) return
    // Put away it is small, and drawn as small.
    const dpr = this.el.closest('[data-mini]') ? AWAY : Math.min(CLAMP, window.devicePixelRatio || 1)
    const [w, h] = [Math.round(wide * dpr), Math.round(tall * dpr)]
    const scene = this.scene(w / h)
    this.see = seenFrom(scene.eye, w / h)
    if (this.isAsItWas(scene, w, h)) return
    if (this.el.width !== w) this.el.width = w
    if (this.el.height !== h) this.el.height = h
    const g = this.el.getContext('2d')
    if (!g) return
    painter.draws(scene, w, h)
    g.clearRect(0, 0, w, h)
    if (this.painted < 1) this.lines(g, w, h)
    g.save()
    if (this.painted < 1) g.clip(this.swept(w, h))
    g.drawImage(painter.canvas, 0, painter.canvas.height - h, w, h, 0, 0, w, h)
    g.restore()
  }
  private lives(dt: number): void {
    this.turning.step(dt)
    this.comesOn(dt)
    for (const one of [...Object.values(this.pose), this.dye, this.third, this.holds]) one.step(dt)
    for (const which of ['small', 'big'] as const) {
      this.paint[which].step(dt, this.turning.teeth)
      this.up[which].to(this.points === which ? 1 : 0).step(dt)
    }
  }
  /** Nothing has to be drawn again. */
  private isAsItWas({ eye: { tilt, wide, x, y }, shadow, solids }: Scene, w: number, h: number): boolean {
    const key = [w, h, this.painted, tilt, wide, x, y, shadow, ...solids.flatMap(numbersOf)]
      .map((n) => n.toFixed(4))
      .join()
    const is = key === this.drawn
    this.drawn = key
    return is
  }
  private scene(ratio: number): Scene {
    const { lift, tilt, board, shadow, wide, x, y, fits } = this.pose
    // On its board, the board is all there is to see.
    const most = board.x > 0.02 ? BOARDED * ratio + (1 - Math.min(1, board.x)) * 9 : Infinity
    const least = fits.x * HIGH * (0.24 + 0.76 * Math.cos(tilt.x)) * ratio
    const k = Math.min(1, Math.max(0, this.dye.x))
    const is = (what: Piece) => mixed(this.from[what], this.finish[what], k)
    const { teeth, angles, pair, size } = this.turning
    const { small, big } = this.paint
    return {
      eye: { tilt: tilt.x, wide: Math.max(Math.min(wide.x, most), least), x: x.x, y: y.x },
      solids: standing({
        teeth,
        angles,
        pair,
        built: this.built,
        grown: size,
        is,
        lift: Math.max(0, lift.x),
        board: Math.max(0, board.x),
        third: this.third.x,
        handle: this.holds.x,
        up: { small: this.up.small.x, big: this.up.big.x },
        coats: this.coated ? { small: small.coats, big: big.coats } : { small: NO_COATS, big: NO_COATS },
        dot: { ...FINISHES.clear.peg, flat: is('big').flat, ...NO_COATS },
      }),
      shadow: Math.max(0, shadow.x),
    }
  }

  /* ── Its lines, and how far it is painted over them ── */
  private lines(g: CanvasRenderingContext2D, w: number, h: number): void {
    const { pair, angles, teeth, size } = this.turning
    const [o, x] = [this.place(0, 0, 0), this.place(1, 0, 0)]
    const k = (x.x - o.x) * w
    g.save()
    g.translate(o.x * w, o.y * h)
    g.scale(1, -1)
    g.lineWidth = Math.max(1, k * 0.022)
    g.strokeStyle = LINE
    g.stroke(new Path2D(pathOf(cutOf(BIG), k, angles.big, { x: pair.big.x * k, y: 0 })))
    g.stroke(new Path2D(pathOf(cutOf(teeth), k * size, angles.small, { x: pair.small.x * k, y: 0 })))
    g.restore()
  }
  private edgeAt(y: number): number {
    return this.painted * (1 + SLANT) - y * SLANT
  }
  private swept(w: number, h: number): Path2D {
    const path = new Path2D()
    path.moveTo(0, 0)
    path.lineTo(this.edgeAt(0) * w, 0)
    path.lineTo(this.edgeAt(1) * w, h)
    path.lineTo(0, h)
    path.closePath()
    return path
  }

  /* ── Where something of it is ── */
  /** In the picture, 0…1. */
  place(x: number, y: number, z: number): { x: number; y: number } {
    return placeIn(this.see, x, y, z)
  }
  /** On the page: where the two touch, the middle of one of them, or where it is being painted. */
  at(what: 'meets' | PartId | 'third' | 'brush' | 'board'): { x: number; y: number } | null {
    const r = this.el.getBoundingClientRect()
    if (r.width === 0 || this.see.length === 0) return null
    if (what === 'brush') {
      const y = 0.5 + 0.32 * Math.sin(this.painted * 19)
      return { x: r.left + Math.min(0.98, Math.max(0.02, this.edgeAt(y))) * r.width, y: r.top + y * r.height }
    }
    if (what === 'board') return { x: r.left + r.width * 0.1, y: r.top + r.height * 0.86 }
    const { pair, teeth } = this.turning
    const mid = { ...pair, third: { x: 2 * pair.big.x - pair.small.x } }
    const x = what === 'meets' ? pair.small.x + cutOf(teeth).pitch : mid[what].x
    const on = this.place(x, 0, TALL * this.pose.lift.x)
    return { x: r.left + on.x * r.width, y: r.top + on.y * r.height }
  }
  /** How large a measure of the model is on the page, along it. */
  get unit(): number {
    const [a, b] = [this.at('small'), this.at('big')]
    const { pair } = this.turning
    return a && b ? Math.hypot(b.x - a.x, b.y - a.y) / (pair.big.x - pair.small.x) : 0
  }
  /** Which of the two is there on the page; none where neither is. */
  under(x: number, y: number): PartId | null {
    const { unit } = this
    const far = (which: PartId) => {
      const at = this.at(which)
      return at ? Math.hypot(x - at.x, y - at.y) / (unit * cutOf(which === 'big' ? BIG : this.turning.teeth).tip) : 9
    }
    const [small, big] = [far('small'), far('big')]
    if (Math.min(small, big) > 1.06) return null
    return small < big ? 'small' : 'big'
  }
}
const SLANT = 0.22
const LINE = '#a49dc0'
