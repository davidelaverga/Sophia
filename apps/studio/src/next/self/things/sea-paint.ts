// A bay on a canvas, by the hour: the light, the water, the town with its lamps, a boat, and two people on the beach. It is painted from
// the back to the front, and each layer comes in from the left as far as it has been laid. It holds nothing: whoever has it says how it is.
export const WIDE = 1360
export const TALL = 860
/** Where the water begins. */
const HORIZON = 470
const LAYERS = 6

export type Colour = readonly [number, number, number]
export interface Tones {
  sky: Colour
  low: Colour
  far: Colour
  near: Colour
  hills: Colour
  land: Colour
  house: Colour
}
export interface Scene {
  hour: number
  /** How much of it there is, 0…1. */
  laid: number
  /** Seconds, for what moves in it. */
  t: number
  /** How much its sun is telling that it can be taken, 1…0. */
  glint: number
}
interface View extends Scene, Tones {
  g: CanvasRenderingContext2D
  /** From dusk on, and before dawn; 1 is night. */
  dark: number
  sun: { x: number; y: number }
}

const between = (x: number, from: number, to: number) => Math.max(from, Math.min(to, x))
export const mix = (a: Colour, b: Colour, k: number): Colour => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
]
export const css = (colour: Colour): string => `rgb(${colour.map((c) => String(Math.round(c))).join(',')})`
const light = (colour: Colour, much: number) => `rgba(${colour.join(',')},${much.toFixed(3)})`

/* ── The hours ── */
interface Hour extends Tones {
  at: number
}
const DAWN: Hour = {
  at: 6,
  sky: [92, 104, 158],
  low: [246, 190, 172],
  far: [150, 150, 186],
  near: [84, 98, 148],
  hills: [108, 110, 148],
  land: [92, 92, 112],
  house: [208, 178, 178],
}
const LATER: readonly Hour[] = [
  {
    at: 9,
    sky: [126, 184, 226],
    low: [236, 238, 232],
    far: [116, 176, 204],
    near: [58, 126, 168],
    hills: [126, 158, 162],
    land: [150, 164, 128],
    house: [250, 244, 234],
  },
  {
    at: 14,
    sky: [96, 170, 226],
    low: [214, 236, 242],
    far: [94, 172, 206],
    near: [38, 118, 170],
    hills: [118, 156, 154],
    land: [156, 172, 120],
    house: [255, 252, 244],
  },
  {
    at: 18,
    sky: [120, 140, 196],
    low: [255, 206, 150],
    far: [196, 164, 160],
    near: [84, 104, 156],
    hills: [126, 122, 142],
    land: [138, 130, 112],
    house: [255, 226, 194],
  },
  {
    at: 19.6,
    sky: [70, 72, 138],
    low: [250, 142, 110],
    far: [180, 116, 134],
    near: [58, 62, 118],
    hills: [86, 78, 118],
    land: [74, 68, 92],
    house: [206, 156, 158],
  },
  {
    at: 22,
    sky: [18, 24, 58],
    low: [48, 54, 100],
    far: [36, 44, 86],
    near: [16, 22, 52],
    hills: [28, 32, 66],
    land: [22, 24, 46],
    house: [70, 72, 108],
  },
]
/** The colours of an hour, between those of the hours it is between. */
export function tonesAt(hour: number): Tones {
  let from = DAWN
  for (const to of LATER) {
    if (to.at >= hour) {
      const k = between((hour - from.at) / (to.at - from.at), 0, 1)
      const of = (name: keyof Tones) => mix(from[name], to[name], k)
      return {
        sky: of('sky'),
        low: of('low'),
        far: of('far'),
        near: of('near'),
        hills: of('hills'),
        land: of('land'),
        house: of('house'),
      }
    }
    from = to
  }
  return from
}
/** Where the sun is: it crosses the picture from its first hour to its last, and goes down behind the water. */
function sunAt(hour: number): { x: number; y: number } {
  const up = Math.sin(Math.PI * between((hour - 6.2) / 13.6, 0, 1))
  return { x: WIDE * (0.06 + (0.88 * (hour - 6)) / 16), y: HORIZON + 30 - up * 400 + Math.max(0, hour - 19.8) * 90 }
}
const darkAt = (hour: number) => between((hour - 18.4) / 1.6, 0, 1) + Math.max(0, (6.8 - hour) / 1.2)

/* ── Painted ── */
export function paint(g: CanvasRenderingContext2D, scene: Scene): void {
  const { hour } = scene
  const v: View = { ...scene, ...tonesAt(hour), g, dark: darkAt(hour), sun: sunAt(hour) }
  g.fillStyle = '#fdfcfa'
  g.fillRect(0, 0, WIDE, TALL)
  for (const [nth, layer] of [sky, sun, hills, water, town, beach].entries()) lays(v, nth, () => layer(v))
}
/** One layer, as far as the brush has come: its edge is a hand's, and not a line. */
function lays({ g, laid }: View, nth: number, layer: () => void): void {
  const k = between(laid * LAYERS - nth, 0, 1)
  if (k <= 0) return
  g.save()
  if (k < 1) {
    const x = k * (WIDE + 160)
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(x, 0)
    for (let y = 0; y <= TALL; y += 40) g.lineTo(x - 70 + 34 * Math.sin(y * 0.02 + nth) + 20 * Math.sin(y * 0.071), y)
    g.lineTo(0, TALL)
    g.clip()
  }
  layer()
  g.restore()
}

/** A shape of one colour. */
function shape(g: CanvasRenderingContext2D, colour: string, draws: () => void): void {
  g.fillStyle = colour
  g.beginPath()
  draws()
  g.fill()
}
const round = (g: CanvasRenderingContext2D, colour: string, x: number, y: number, r: number) =>
  shape(g, colour, () => g.arc(x, y, r, 0, 7))
/** One point after another. */
const lines = (g: CanvasRenderingContext2D, colour: string, points: readonly (readonly [number, number])[]) =>
  shape(g, colour, () => {
    for (const [i, [x, y]] of points.entries()) {
      if (i === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
  })
/** From one height to another, two colours. */
function fades(
  g: CanvasRenderingContext2D,
  from: number,
  to: number,
  [a, b]: readonly [Colour, Colour],
): CanvasGradient {
  const all = g.createLinearGradient(0, from, 0, to)
  all.addColorStop(0, css(a))
  all.addColorStop(1, css(b))
  return all
}

function sky(v: View): void {
  const { g, dark, t } = v
  g.fillStyle = fades(g, 0, HORIZON, [v.sky, v.low])
  g.fillRect(0, 0, WIDE, HORIZON + 2)
  if (dark <= 0.7) return
  for (let i = 0; i < 46; i += 1) {
    g.globalAlpha = (dark - 0.7) * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 7)) * 1.6
    round(g, '#fff', (i * 293) % WIDE, (i * 137) % 330, i % 5 === 0 ? 2.8 : 1.7)
  }
  g.globalAlpha = 1
}

function sun({ g, hour, glint, sun: { x, y } }: View): void {
  const warm = hour < 8 || hour > 17
  const halo = g.createRadialGradient(x, y, 20, x, y, 330)
  halo.addColorStop(0, warm ? 'rgba(255,214,150,.65)' : 'rgba(255,255,235,.6)')
  halo.addColorStop(1, 'rgba(255,220,170,0)')
  g.beginPath()
  g.rect(0, 0, WIDE, HORIZON)
  g.clip()
  g.fillStyle = halo
  g.fillRect(0, 0, WIDE, HORIZON)
  round(g, warm ? '#ffe2ae' : '#fffbe6', x, y, 46 * (1 + 0.22 * Math.sin(Math.PI * Math.min(1, glint))))
  if (glint <= 0) return
  g.strokeStyle = light([255, 240, 205], glint * 0.9)
  g.lineWidth = 6 * glint
  g.beginPath()
  g.arc(x, y, 52 + (1 - glint) * 120, 0, 7)
  g.stroke()
}

function hills(v: View): void {
  ridge(v, mix(v.hills, v.low, 0.45), { y: HORIZON - 58, tall: 34, often: 0.0052, from: 0.6 })
  ridge(v, v.hills, { y: HORIZON - 22, tall: 26, often: 0.0074, from: 2.6 })
}
interface Ridge {
  y: number
  tall: number
  often: number
  from: number
}
function ridge({ g }: View, colour: Colour, { y, tall, often, from }: Ridge): void {
  shape(g, css(colour), () => {
    g.moveTo(0, HORIZON + 2)
    for (let x = 0; x <= WIDE; x += 20)
      g.lineTo(x, y - tall * Math.sin(x * often + from) - tall * 0.5 * Math.sin(x * often * 2.3 + from * 2))
    g.lineTo(WIDE, HORIZON + 2)
  })
}

function water({ g, far, near, hour, t, sun: { x } }: View): void {
  g.fillStyle = fades(g, HORIZON, TALL, [far, near])
  g.fillRect(0, HORIZON, WIDE, TALL - HORIZON)
  // The sun's way over it, until there is no sun.
  const lit = Math.max(0, 1 - Math.max(0, hour - 19.7) * 1.6)
  for (let i = 0; i < 26; i += 1) {
    const w = (26 + i * 7) * (0.7 + 0.3 * Math.sin(t * 1.4 + i * 2.1))
    g.fillStyle = light([255, 236, 200], 0.55 * lit * (1 - i / 32))
    g.fillRect(x - w / 2 + 12 * Math.sin(t * 0.8 + i * 1.7), HORIZON + 8 + i * i * 0.42 + i * 4, w, 3 + i * 0.12)
  }
  g.fillStyle = 'rgba(255,255,255,.13)'
  for (let i = 0; i < 30; i += 1) {
    const y = HORIZON + 20 + ((i * 53) % 270)
    const at = (i * 211 + t * (6 + (i % 4) * 3)) % (WIDE + 160)
    g.fillRect(at - 80, y, 40 + (y - HORIZON) * 0.3, 2.4)
  }
}

/* ── The town, on its side of the bay ── */
/** From the right, where each house is, and how large. */
const HOMES = [
  { x: -300, y: 440, w: 40, h: 40 },
  { x: -254, y: 418, w: 46, h: 54 },
  { x: -202, y: 404, w: 40, h: 50 },
  { x: -156, y: 380, w: 50, h: 62 },
  { x: -100, y: 366, w: 44, h: 56 },
  { x: -50, y: 344, w: 52, h: 70 },
] as const
/** Its own colour, that the dark takes to the land's. */
const inDark = ({ land, dark }: View, colour: Colour, much: number) => css(mix(colour, land, Math.min(1, dark) * much))

function town(v: View): void {
  const { g, land } = v
  shape(g, css(land), () => {
    g.moveTo(WIDE, 330)
    g.bezierCurveTo(WIDE - 160, 340, WIDE - 230, 404, WIDE - 330, HORIZON - 8)
    g.bezierCurveTo(WIDE - 380, HORIZON + 22, WIDE - 430, HORIZON + 20, WIDE - 470, HORIZON + 26)
    g.lineTo(WIDE, HORIZON + 60)
  })
  for (const nth of HOMES.keys()) home(v, nth)
  lighthouse(v)
  boat(v)
}
function home(v: View, nth: number): void {
  const { g, dark, house } = v
  const at = HOMES[nth]
  if (!at) return
  const { y, w, h } = at
  const x = WIDE + at.x
  g.fillStyle = css(nth % 2 === 1 ? mix(house, [214, 150, 120], 0.25) : house)
  g.fillRect(x, y, w, h)
  lines(g, inDark(v, [196, 104, 78], 0.6), [
    [x - 5, y],
    [x + w / 2, y - 20],
    [x + w + 5, y],
  ])
  // They light their lamps one after another.
  g.fillStyle = dark > 0.35 + (nth % 3) * 0.16 ? '#ffd98c' : css(mix(house, [70, 90, 120], 0.5))
  g.fillRect(x + 10, y + 14, 9, 12)
  g.fillRect(x + w - 19, y + 14, 9, 12)
}

const LAMP = { x: WIDE - 452, y: HORIZON + 26 }
function lighthouse(v: View): void {
  const { g, land, house, dark, t } = v
  const { x, y } = LAMP
  shape(g, css(land), () => g.ellipse(x, y, 74, 13, 0, 0, 7))
  lines(g, css(mix(house, [255, 255, 255], 0.4)), [
    [x - 13, y - 4],
    [x - 8, y - 104],
    [x + 8, y - 104],
    [x + 13, y - 4],
  ])
  g.fillStyle = inDark(v, [204, 84, 74], 0.5)
  g.fillRect(x - 11, y - 62, 22, 18)
  g.fillRect(x - 11, y - 118, 22, 14)
  if (dark <= 0.3) return
  g.save()
  g.translate(x, y - 111)
  g.rotate(Math.PI + Math.sin(t * 0.7) * 0.9 * 0.35)
  const beam = g.createLinearGradient(0, 0, 620, 0)
  beam.addColorStop(0, `rgba(255,236,170,${String(0.5 * Math.min(1, dark))})`)
  beam.addColorStop(1, 'rgba(255,236,170,0)')
  g.fillStyle = beam
  g.beginPath()
  g.moveTo(0, -3)
  g.lineTo(620, -58)
  g.lineTo(620, 58)
  g.lineTo(0, 3)
  g.fill()
  g.restore()
  round(g, '#fff2c2', x, y - 111, 6)
}

function boat(v: View): void {
  const { g, t } = v
  const sail = inDark(v, [255, 250, 240], 0.55)
  g.save()
  g.translate(330 + 34 * Math.sin(t * 0.16), HORIZON + 92 + 3 * Math.sin(t * 1.1))
  g.rotate(0.03 * Math.sin(t))
  shape(g, sail, () => {
    g.moveTo(0, -84)
    g.quadraticCurveTo(46, -40, 50, -8)
    g.lineTo(0, -8)
  })
  shape(g, sail, () => {
    g.moveTo(-6, -70)
    g.quadraticCurveTo(-30, -34, -34, -8)
    g.lineTo(-6, -8)
  })
  lines(g, inDark(v, [150, 78, 64], 0.6), [
    [-46, 0],
    [56, 0],
    [38, 17],
    [-32, 17],
  ])
  g.restore()
}

/* ── The beach, and who is on it ── */
function beach(v: View): void {
  const { g, land, dark, t } = v
  // The last of the water comes and goes on the sand.
  const edge = 6 * Math.sin(t * 0.7)
  shape(g, 'rgba(255,255,255,.55)', () => {
    g.moveTo(0, 742 + edge)
    g.bezierCurveTo(340, 676 + edge, 640, 770 + edge, WIDE, 790 + edge)
    g.lineTo(WIDE, TALL)
    g.lineTo(0, TALL)
  })
  shape(g, css(mix([240, 214, 170], land, 0.12 + Math.min(1, dark) * 0.7)), () => {
    g.moveTo(0, 754)
    g.bezierCurveTo(340, 690, 640, 784, WIDE, 804)
    g.lineTo(WIDE, TALL)
    g.lineTo(0, TALL)
  })
  person(v, { x: 520, y: 800, coat: [202, 92, 72], hair: [58, 38, 34], tall: 1 + 0.006 * Math.sin(t * 1.7) })
  person(v, { x: 566, y: 806, coat: [232, 178, 74], hair: [92, 58, 40], tall: 0.96 + 0.007 * Math.sin(t * 1.7 + 1.4) })
}
interface Person {
  x: number
  y: number
  coat: Colour
  hair: Colour
  /** They breathe. */
  tall: number
}
function person(v: View, { x, y, coat, hair, tall }: Person): void {
  const { g, dark, hour } = v
  // Their shadow goes round them with the sun.
  const long = (hour - 13) * 9
  g.save()
  g.translate(x, y)
  g.scale(tall, tall)
  shape(g, `rgba(40,30,60,${String(0.2 * Math.max(0, 1 - dark))})`, () =>
    g.ellipse(-long, 3, 16 + Math.abs(long), 5, 0, 0, 7),
  )
  g.fillStyle = inDark(v, [54, 52, 74], 0.3)
  g.fillRect(-9, -30, 7, 32)
  g.fillRect(2, -30, 7, 32)
  shape(g, inDark(v, coat, 0.45), () => {
    g.moveTo(-10, -78)
    g.quadraticCurveTo(0, -86, 10, -78)
    g.lineTo(16, -26)
    g.lineTo(-16, -26)
  })
  round(g, inDark(v, [226, 176, 146], 0.45), 0, -93, 11)
  shape(g, inDark(v, hair, 0.3), () => {
    g.arc(0, -96, 12, Math.PI * 0.95, Math.PI * 2.05)
    g.lineTo(13, -82)
    g.lineTo(8, -92)
    g.lineTo(-8, -92)
    g.lineTo(-13, -80)
  })
  g.restore()
}
