// Words on a picture: a layer of their own over what was painted, so that not one stroke of it changes with them. They can be said
// otherwise, moved, coloured or taken off, and are written by a hand that is there for it (live-fonts/).
import brush from './live-fonts/brush.woff2?url'
import classic from './live-fonts/classic.woff2?url'
import elegant from './live-fonts/elegant.woff2?url'
import playful from './live-fonts/playful.woff2?url'
import { make } from '../src/next/self/things/thing.ts'

export interface Words {
  text: string
  hand: 'elegant' | 'brush' | 'classic' | 'playful'
  colour: string
  place: 'top' | 'middle' | 'bottom'
  side: 'left' | 'center' | 'right'
  size: 'small' | 'middle' | 'large'
  around: 'none' | 'stars' | 'snowflakes' | 'hearts' | 'dots'
  aroundColour: string
}
/** How large each hand is at the same height of letters, how close its lines are, how it leans, and what a thin one has added to it. */
const HANDS = {
  elegant: { url: elegant, large: 1.18, line: 0.98, leans: -0.035, thick: 0.02 },
  brush: { url: brush, large: 1.05, line: 0.92, leans: -0.025, thick: 0 },
  classic: { url: classic, large: 0.84, line: 1.12, leans: 0, thick: 0 },
  playful: { url: playful, large: 0.82, line: 1.08, leans: -0.015, thick: 0 },
} as const
const family = (hand: Words['hand']) => `sophia-${hand}`
const there = new Map<Words['hand'], Promise<FontFace>>()
/** The hand has to be there before it writes. */
export function handOf(hand: Words['hand']): Promise<FontFace> {
  const known = there.get(hand)
  if (known) return known
  const face = new FontFace(family(hand), `url(${HANDS[hand].url})`)
  document.fonts.add(face)
  const loads = face.load()
  there.set(hand, loads)
  loads.catch(() => there.delete(hand))
  return loads
}

const SIZE = { small: 84, middle: 122, large: 164 }
/** What is written takes no more than this: of the whole picture, and of its middle where the sides of it are cut off on a card. */
const WITHIN = { wide: 0.7, seen: 0.86, tall: 0.32 }
const PLACE = { top: 0.2, middle: 0.5, bottom: 0.8 }
const EDGE = 0.055

type Rgb = readonly [number, number, number]
function rgbOf(colour: string): Rgb {
  const is = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/iu.exec(colour.trim())
  const [r = 'b3', g = '1f', b = '2e'] = is?.slice(1) ?? []
  return [parseInt(r, 16), parseInt(g, 16), parseInt(b, 16)]
}
const css = (c: Rgb, a = 1) => `rgb(${c.map((v) => String(Math.round(v))).join(' ')} / ${String(a)})`
const mix = (c: Rgb, to: number, k: number): Rgb => [
  c[0] + (to - c[0]) * k,
  c[1] + (to - c[1]) * k,
  c[2] + (to - c[2]) * k,
]
const light = (c: Rgb): number => {
  const [r, g, b] = c.map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4)
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/** In so many lines, about as long as each other; null where one of them is longer than there is room for. */
function lines(g: CanvasRenderingContext2D, words: readonly string[], many: number, room: number): string[] | null {
  const wide = (all: readonly string[]) => g.measureText(all.join(' ')).width
  const each = Math.max(wide(words) / many, ...words.map((one) => wide([one])))
  const rows: string[][] = [[]]
  for (const word of words) {
    const row = rows.at(-1) ?? []
    if (row.length > 0 && rows.length < many && wide([...row, word]) > each * 1.12) rows.push([word])
    else row.push(word)
  }
  return rows.every((row) => wide(row) <= room) ? rows.map((row) => row.join(' ')) : null
}
/** Rather a little smaller than in one line more: it hides less of the picture. */
const SHRINKS = [0.66, 0.56, 0.2]
function fits(g: CanvasRenderingContext2D, { text, hand, size }: Words, within: number, tall: number) {
  const words = text.trim().split(/\s+/u)
  const [large, line] = [SIZE[size] * HANDS[hand].large, HANDS[hand].line]
  for (const [i, least] of SHRINKS.entries())
    for (let px = large; px >= large * least; px *= 0.95) {
      g.font = `400 ${String(px)}px ${family(hand)}`
      const rows = lines(g, words, i + 1, within)
      if (rows && rows.length * px * line <= tall * WITHIN.tall) return { px, rows }
    }
  return { px: large * 0.2, rows: [text] }
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}
/** How light it is under it. */
function under(image: CanvasImageSource, box: Box, wide: number, tall: number): number {
  const small = make('canvas', { width: 24, height: 12 })
  const g = small.getContext('2d', { willReadFrequently: true })
  if (!g) return 0.5
  // The picture is as large as the canvas is, whatever it came as.
  const whole = make('canvas', { width: wide / 4, height: tall / 4 })
  whole.getContext('2d')?.drawImage(image, 0, 0, wide / 4, tall / 4)
  g.drawImage(whole, box.x / 4, box.y / 4, box.w / 4, box.h / 4, 0, 0, 24, 12)
  const { data } = g.getImageData(0, 0, 24, 12)
  let sum = 0
  for (let i = 0; i < data.length; i += 4) sum += light([data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0])
  return sum / (data.length / 4)
}

/** The colour they asked for, a little lighter or darker where it would be lost there. */
function seenOn(colour: Rgb, ground: number): Rgb {
  const to = light(colour) >= ground ? 255 : 0
  for (let k = 0; k < 0.26; k += 0.02) {
    const is = mix(colour, to, k)
    if (contrast(light(is), ground) >= 2.4) return is
  }
  return mix(colour, to, 0.16)
}

/** The same each time it is drawn. */
function dice(text: string): () => number {
  let seed = 7
  for (let i = 0; i < text.length; i += 1) seed = (seed * 31 + text.charCodeAt(i)) >>> 0
  return () => {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) >>> 0
    return ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32
  }
}
type Shape = (g: CanvasRenderingContext2D, r: number) => void
const star: Shape = (g, r) => {
  for (let i = 0; i < 10; i += 1) {
    const [a, far] = [-Math.PI / 2 + (i * Math.PI) / 5, i % 2 === 0 ? r : r * 0.44]
    g.lineTo(Math.cos(a) * far, Math.sin(a) * far)
  }
  g.closePath()
  g.fill()
}
const flake: Shape = (g, r) => {
  g.lineWidth = Math.max(2, r * 0.13)
  g.lineCap = 'round'
  for (let i = 0; i < 6; i += 1) {
    g.save()
    g.rotate((i * Math.PI) / 3)
    g.moveTo(0, 0)
    g.lineTo(0, -r)
    for (const s of [-1, 1]) {
      g.moveTo(0, -r * 0.58)
      g.lineTo(s * r * 0.26, -r * 0.84)
    }
    g.restore()
  }
  g.stroke()
}
const heart: Shape = (g, r) => {
  g.moveTo(0, r * 0.85)
  g.bezierCurveTo(-r * 1.5, -r * 0.15, -r * 0.75, -r * 1.15, 0, -r * 0.35)
  g.bezierCurveTo(r * 0.75, -r * 1.15, r * 1.5, -r * 0.15, 0, r * 0.85)
  g.fill()
}
const dot: Shape = (g, r) => {
  g.arc(0, 0, r * 0.45, 0, Math.PI * 2)
  g.fill()
}
const SHAPES: Readonly<Record<Exclude<Words['around'], 'none'>, Shape>> = {
  stars: star,
  snowflakes: flake,
  hearts: heart,
  dots: dot,
}
/** Larger and smaller ones round it, none on a letter. */
function strews(g: CanvasRenderingContext2D, words: Words, box: Box, rows: readonly Box[], tall: number): void {
  if (words.around === 'none') return
  const [shape, roll, colour] = [SHAPES[words.around], dice(words.text), rgbOf(words.aroundColour)]
  const many = 18
  const put: { x: number; y: number; r: number }[] = []
  for (let i = 0; i < 160 && put.length < many; i += 1) {
    const a = ((put.length + roll() * 0.8) / many) * Math.PI * 2
    const [far, r] = [1.02 + roll() * 0.3, 9 + roll() ** 2 * 21]
    const x = box.x + box.w / 2 + Math.cos(a) * far * (box.w / 2 + 34)
    const y = box.y + box.h / 2 + Math.sin(a) * far * (box.h / 2 + 34)
    const isOn = rows.some((b) => x > b.x - r - 8 && x < b.x + b.w + r + 8 && y > b.y - r - 4 && y < b.y + b.h + r + 4)
    const isBy = put.some((one) => Math.hypot(one.x - x, one.y - y) < one.r + r + 12)
    if (isOn || isBy || y < r + 8 || y > tall - r - 8) continue
    put.push({ x, y, r })
  }
  for (const { x, y, r } of put) {
    g.save()
    g.translate(x, y)
    g.rotate((roll() - 0.5) * 0.7)
    const lit = css(mix(colour, 255, 0.12 + roll() * 0.25), 0.82 + roll() * 0.18)
    g.fillStyle = lit
    g.strokeStyle = lit
    g.beginPath()
    shape(g, r)
    g.restore()
  }
}

interface On {
  image: CanvasImageSource
  wide: number
  tall: number
  /** How much of its width is seen, 0…1, from its middle. */
  seen: number
}
/** Written on a layer as large as the picture, to be laid over it. */
export function written(words: Words, { image, wide, tall, seen }: On): HTMLCanvasElement {
  const layer = make('canvas', { width: wide, height: tall })
  const g = layer.getContext('2d')
  if (!g || words.text.trim() === '') return layer
  const hand = HANDS[words.hand]
  const within = wide * Math.min(WITHIN.wide, seen * WITHIN.seen)
  const { px, rows: all } = fits(g, words, within, tall)
  const line = px * hand.line
  const w = Math.max(...all.map((row) => g.measureText(row).width))
  const h = all.length * line
  const room = (wide - within) / 2
  const x = { left: room, center: (wide - w) / 2, right: wide - room - w }[words.side]
  const edge = tall * EDGE + (words.around === 'none' ? 0 : 26)
  const y = Math.max(edge, Math.min(tall - edge - h, tall * PLACE[words.place] - h / 2))
  const box = { x, y, w, h }

  const ground = under(image, box, wide, tall)
  const colour = seenOn(rgbOf(words.colour), ground)
  const own = light(colour)
  // Light round dark letters and dark round light ones; as much of it as they need to be read there.
  const halo: Rgb = own > 0.3 ? [16, 14, 30] : [255, 250, 240]
  const needs = Math.min(1, Math.max(0.3, (4.6 - contrast(own, ground)) / 3))
  g.textBaseline = 'alphabetic'
  g.translate(x + w / 2, y + h / 2)
  g.rotate(hand.leans)
  g.translate(-x - w / 2, -y - h / 2)
  const places = all.map((row, i) => {
    const its = g.measureText(row).width
    const at = { left: x, center: x + (w - its) / 2, right: x + w - its }[words.side]
    return { row, x: at, y: y + i * line + line * 0.74, w: its, top: y + i * line }
  })
  g.save()
  g.lineJoin = 'round'
  g.lineWidth = hand.thick * px
  g.strokeStyle = css(colour)
  for (const [blur, a] of [
    [px * 0.42, needs * 0.75],
    [px * 0.16, needs * 0.8],
    [px * 0.05, needs * 0.7],
  ] as const) {
    g.shadowColor = css(halo, a)
    g.shadowBlur = blur
    g.fillStyle = css(colour)
    for (const one of places) {
      if (hand.thick > 0) g.strokeText(one.row, one.x, one.y)
      g.fillText(one.row, one.x, one.y)
    }
  }
  g.restore()
  for (const one of places) {
    const lit = g.createLinearGradient(0, one.top, 0, one.top + line)
    lit.addColorStop(0.1, css(mix(colour, 255, 0.16)))
    lit.addColorStop(0.55, css(colour))
    lit.addColorStop(1, css(mix(colour, 0, 0.14)))
    g.fillStyle = lit
    g.fillText(one.row, one.x, one.y)
  }
  const boxes = places.map((one) => ({ x: one.x, y: one.top, w: one.w, h: line }))
  strews(g, words, box, boxes, tall)
  return layer
}

const NAMES = { none: '', stars: 'stars', snowflakes: 'snowflakes', hearts: 'hearts', dots: 'dots' }
/** For whoever doesn't see it, and for what she says of it. */
export const saysWords = ({ text, around }: Words): string =>
  `On it is written “${text}”${around === 'none' ? '' : `, with ${NAMES[around]} round it`}.`
