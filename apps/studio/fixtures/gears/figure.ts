// The two gears as one picture that lives (docs/plans/one-table.md): the same pair is a drawing, lies there as something solid, is made of wood
// and turns on its board, and is a drawing again to be cut out. Between any two of those it goes there, and is never another one.
import { Spring } from '../../src/next/self/spring.ts'
import { painterNow, placeIn, seenFrom, type Made, type Scene, type Solid } from './painter.ts'
import { BIG, cutOf, pairOf, pathOf, ratioOf, turnsOf } from './shape.ts'
import { smooth, standing, TALL } from './stands.ts'

const rgb = (hex: string): [number, number, number] => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => (Number.parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2)
  return [r, g, b]
}
const of = (colour: string, more: Partial<Made> & { dark?: string } = {}): Made => ({
  colour: rgb(colour),
  deep: rgb(more.dark ?? colour),
  grain: 1,
  wood: 0,
  gloss: 0,
  clear: 0,
  flat: 0,
  ...more,
})
/** What each of the two is made of, and what they lie on. */
export interface Finish {
  small: Made
  big: Made
  board: Made
  peg: Made
}
const OAK = of('#edbd83', { dark: '#c98f52', wood: 1, gloss: 0.12, grain: 0.95 })
const BOARD = of('#c4946a', { dark: '#a0714b', wood: 1, gloss: 0.08, grain: 0.62 })
const NUT = of('#a56c47', { dark: '#74482c', wood: 1, gloss: 0.12, grain: 1.2 })
export const FINISHES = {
  drawn: {
    small: of('#e2573f', { flat: 1 }),
    big: of('#cfc8f4', { flat: 1 }),
    board: of('#ffffff'),
    peg: of('#ffffff'),
  },
  clay: {
    small: of('#ff7f68', { gloss: 0.1 }),
    big: of('#a99cf5', { gloss: 0.1 }),
    board: of('#ffffff'),
    peg: of('#ffffff'),
  },
  wood: { small: NUT, big: OAK, board: BOARD, peg: NUT },
  red: { small: of('#df5140', { gloss: 0.3 }), big: OAK, board: BOARD, peg: NUT },
  card: { small: of('#ff6a3d'), big: of('#5a44c4'), board: of('#f6f4fb'), peg: of('#ffb52e') },
  clear: {
    small: of('#ff8d8f', { clear: 0.75, gloss: 1 }),
    big: of('#62d0c4', { clear: 0.75, gloss: 1 }),
    board: of('#eef6f8', { gloss: 0.6 }),
    peg: of('#ffffff', { gloss: 0.6 }),
  },
} as const satisfies Record<string, Finish>
const own = new Map<string, Finish>()
/** By its name; or by a colour, for the small one of the wooden toy in that. */
export function finishOf(id: string): Finish {
  const known = Object.entries(FINISHES).find(([name]) => name === id)?.[1]
  if (known) return known
  const is = own.get(id) ?? { ...FINISHES.red, small: of(id, { gloss: 0.3 }) }
  own.set(id, is)
  return is
}

/** Between two of them, so far. */
const mixed = (a: Made, b: Made, k: number): Made => {
  const at = (x: number, y: number) => x + (y - x) * k
  const three = (x: Made['colour'], y: Made['colour']): [number, number, number] => [
    at(x[0], y[0]),
    at(x[1], y[1]),
    at(x[2], y[2]),
  ]
  return {
    colour: three(a.colour, b.colour),
    deep: three(a.deep, b.deep),
    grain: b.grain,
    wood: at(a.wood, b.wood),
    gloss: at(a.gloss, b.gloss),
    clear: at(a.clear, b.clear),
    flat: at(a.flat, b.flat),
  }
}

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
export class Gears {
  readonly el: HTMLCanvasElement
  teeth: number
  /** How far the small one was turned, in all, and how fast it goes. */
  turn = 0
  speed = 0
  /** So fast by itself, turns a second; null while nothing turns it. */
  drives: number | null = null
  /** Held by a hand: it goes with that and nothing else. */
  held = false
  /** Its teeth are too wide: it wants to turn, and can't. */
  sticks = false
  /** On its way round, so many times in so long. */
  private round: { from: number; by: number; k: number; s: number } | null = null
  /** How much of it is painted, over its lines, 0…1. */
  painted = 1
  /** What of it is there yet, as it is put together, 0…1. */
  built = 1
  private finish: Finish
  private from: Finish
  private readonly dye = new Spring(1, 26, 10.5)
  private readonly pose: Readonly<Record<keyof Pose, Spring>>
  /** The small one is another: it comes as large as it is. */
  private readonly grown = new Spring(1, 120, 15)
  /** How long the picture is put together or painted, and to where. */
  private goesTo: { what: 'painted' | 'built'; from: number; to: number; k: number; s: number } | null = null
  private see: readonly number[] = []
  private drawn = ''

  constructor(finish: string, pose: Pose, { teeth = 10, says }: { teeth?: number; says: string }) {
    this.el = document.createElement('canvas')
    this.el.role = 'img'
    this.el.ariaLabel = says
    this.teeth = teeth
    this.finish = finishOf(finish)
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
  }

  /* ── What it is, and goes to ── */
  goes(pose: Pose, still = false): void {
    for (const key of ['lift', 'tilt', 'board', 'shadow', 'wide', 'x', 'y', 'fits'] as const)
      this.pose[key][still ? 'at' : 'to'](pose[key])
  }
  /** Seen exactly where another one is on the page, as large and turned as far: what goes on from here goes on from that one. */
  matches(other: Gears): void {
    const [mine, small, big] = [this.el.getBoundingClientRect(), other.at('small'), other.at('big')]
    if (!small || !big || mine.width === 0) return
    this.teeth = other.teeth
    this.turn = other.turn
    this.speed = other.speed
    const pair = pairOf(this.teeth)
    const wide = (mine.width * (pair.big.x - pair.small.x)) / Math.hypot(big.x - small.x, big.y - small.y)
    const unit = mine.width / wide
    const from = (at: number, middle: number) => (at - middle) / unit
    const x = pair.small.x - from(small.x, mine.left + mine.width / 2)
    const y = from(small.y, mine.top + mine.height / 2)
    this.goes({ ...DRAWN, wide, x, y, fits: 0 }, true)
  }
  isMadeOf(finish: string, still = false): void {
    const next = finishOf(finish)
    if (next === this.finish) return
    const k = this.dye.x
    const now = (is: 'small' | 'big' | 'board' | 'peg') => mixed(this.from[is], this.finish[is], Math.min(1, k))
    this.from = { small: now('small'), big: now('big'), board: now('board'), peg: now('peg') }
    this.finish = next
    this.dye.at(still ? 1 : 0).to(1)
  }
  hasTeeth(teeth: number): void {
    if (teeth === this.teeth) return
    this.teeth = teeth
    this.grown.at(0.72).to(1)
  }
  /** How many times each went round. */
  get turns(): { small: number; big: number } {
    const small = this.turn / (2 * Math.PI)
    return { small, big: small * ratioOf(this.teeth) }
  }
  get isStill(): boolean {
    return this.drives === null && !this.held && Math.abs(this.speed) < 0.02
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
    this.turnsOn(dt)
    this.comesOn(dt)
    for (const one of [...Object.values(this.pose), this.dye, this.grown]) one.step(dt)
    const { clientWidth: wide, clientHeight: tall } = this.el
    const painter = painterNow()
    if (!painter || wide === 0) return
    // Put away it is small, and drawn as small.
    const dpr = this.el.closest('[data-mini]') ? AWAY : Math.min(CLAMP, window.devicePixelRatio || 1)
    const [w, h] = [Math.round(wide * dpr), Math.round(tall * dpr)]
    const scene = this.scene(w / h)
    this.see = seenFrom(scene.eye, w / h)
    // As it was: nothing has to be drawn again.
    const { tilt, wide: across, x, y } = scene.eye
    const key = [w, h, this.painted, tilt, across, x, y, scene.shadow, ...scene.solids.flatMap(numbersOf)]
      .map((n) => n.toFixed(4))
      .join()
    if (key === this.drawn) return
    this.drawn = key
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
  /** It goes round so many times, and is still again. */
  goesRound(by: number, seconds: number): void {
    this.drives = null
    this.speed = 0
    this.round = { from: this.turn, by: by * 2 * Math.PI, k: 0, s: seconds }
  }
  /** It is as wide as it should be, or a little more. */
  cutWider(on: boolean): void {
    this.sticks = on
    if (on) this.grown.at(1.06)
    else this.grown.to(1)
  }
  private t = 0
  private turnsOn(dt: number): void {
    this.t += dt
    if (this.held) {
      this.round = null
      return
    }
    if (this.round) {
      const { from, by, s } = this.round
      const k = Math.min(1, this.round.k + dt / s)
      this.turn = from + by * smooth(k)
      this.round = k < 1 ? { from, by, k, s } : null
      return
    }
    if (this.sticks) {
      this.speed = this.drives === null ? 0 : 0.5 * Math.sin(this.t * 31) + 0.32 * Math.sin(this.t * 47)
      this.turn += this.speed * dt
      return
    }
    if (this.drives === null) this.speed *= Math.exp(-dt * 1.7)
    else this.speed += (this.drives * 2 * Math.PI - this.speed) * (1 - Math.exp(-dt * 3.4))
    if (Math.abs(this.speed) > 0.002) this.turn += this.speed * dt
  }
  private scene(ratio: number): Scene {
    const { lift, tilt, board, shadow, wide, x, y, fits } = this.pose
    // On its board, the board is all there is to see.
    const most = board.x > 0.02 ? BOARDED * ratio + (1 - Math.min(1, board.x)) * 9 : Infinity
    const least = fits.x * HIGH * (0.24 + 0.76 * Math.cos(tilt.x)) * ratio
    const k = Math.min(1, Math.max(0, this.dye.x))
    const is = (what: keyof Finish) => mixed(this.from[what], this.finish[what], k)
    const { teeth, turn, built } = this
    const now = { teeth, turn, built, lift: Math.max(0, lift.x), board: Math.max(0, board.x), grown: this.grown.x }
    return {
      eye: { tilt: tilt.x, wide: Math.max(Math.min(wide.x, most), least), x: x.x, y: y.x },
      solids: standing({ ...now, is, dot: { ...FINISHES.clear.peg, flat: is('big').flat } }),
      shadow: Math.max(0, shadow.x),
    }
  }
  /* ── Its lines, and how far it is painted over them ── */
  private lines(g: CanvasRenderingContext2D, w: number, h: number): void {
    const [pair, turns] = [pairOf(this.teeth), turnsOf(this.teeth, this.turn)]
    const [o, x] = [this.place(0, 0, 0), this.place(1, 0, 0)]
    const k = (x.x - o.x) * w
    g.save()
    g.translate(o.x * w, o.y * h)
    g.scale(1, -1)
    g.lineWidth = Math.max(1, k * 0.022)
    g.strokeStyle = LINE
    g.stroke(new Path2D(pathOf(cutOf(BIG), k, turns.big, { x: pair.big.x * k, y: 0 })))
    g.stroke(new Path2D(pathOf(cutOf(this.teeth), k, turns.small, { x: pair.small.x * k, y: 0 })))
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
  at(what: 'meets' | 'small' | 'big' | 'brush' | 'board'): { x: number; y: number } | null {
    const r = this.el.getBoundingClientRect()
    if (r.width === 0 || this.see.length === 0) return null
    if (what === 'brush') {
      const y = 0.5 + 0.32 * Math.sin(this.painted * 19)
      return { x: r.left + Math.min(0.98, Math.max(0.02, this.edgeAt(y))) * r.width, y: r.top + y * r.height }
    }
    const pair = pairOf(this.teeth)
    if (what === 'board') return { x: r.left + r.width * 0.1, y: r.top + r.height * 0.86 }
    const x = what === 'meets' ? pair.small.x + cutOf(this.teeth).pitch : pair[what].x
    const on = this.place(x, 0, TALL * this.pose.lift.x)
    return { x: r.left + on.x * r.width, y: r.top + on.y * r.height }
  }
}
const SLANT = 0.22
const LINE = '#a49dc0'
const numbersOf = ({ x, y, turn, scale, tall, over, there, made, teeth = 0 }: Solid) => [
  x,
  y,
  turn,
  scale,
  tall,
  over,
  there,
  teeth,
  ...made.colour,
  made.wood,
  made.clear,
  made.flat,
]
