// Draws a page of the board (ink.ts) as a picture, so many times as fine as the page: its words, the marks beside them, and
// what of it is pressed.
import { drawFold } from './folding.ts'
import type { Box, Ink, Mark, Measure, Page, Picture, Row, Size, Stroke, Word } from './ink.ts'

export interface Inks extends Record<Ink, string> {
  /** Sophia's, and what is under way. */
  mark: string
  /** Under what is pressed, under what is being talked of, and under a choice. */
  wash: string
  about: string
  choice: string
  /** A sheet on the board, its edge, and a step that is still to come. */
  paper: string
  edge: string
  track: string
  family: string
}
/** What things look like, once they are read, by their address. */
export type Looks = ReadonlyMap<string, CanvasImageSource>

const fontOf = ({ size, weight }: Pick<Word, 'size' | 'weight'>, { family }: Inks) =>
  `${String(weight)} ${String(size)}px ${family}`

export function measureBy(on: CanvasRenderingContext2D, inks: Inks): Measure {
  return (text, size, weight) => {
    on.font = fontOf({ size, weight }, inks)
    return on.measureText(text).width
  }
}

const R = 6.2
type Draws = (on: CanvasRenderingContext2D, x: number, y: number, inks: Inks) => void

function ring(on: CanvasRenderingContext2D, x: number, y: number) {
  on.beginPath()
  on.arc(x, y, R, 0, Math.PI * 2)
}

function disc(on: CanvasRenderingContext2D, x: number, y: number, r: number) {
  on.beginPath()
  on.arc(x, y, r, 0, Math.PI * 2)
  on.fill()
}

/** Each says by its shape what it is, and not by its colour alone. */
const MARKS: Record<Mark['why'], Draws> = {
  yours: (on, x, y, { you }) => {
    on.fillStyle = you
    disc(on, x, y, 5.4)
  },
  held: (on, x, y, { you }) => {
    on.strokeStyle = you
    ring(on, x, y)
    on.stroke()
    on.beginPath()
    on.moveTo(x - 1.9, y - 2.4)
    on.lineTo(x - 1.9, y + 2.4)
    on.moveTo(x + 1.9, y - 2.4)
    on.lineTo(x + 1.9, y + 2.4)
    on.stroke()
  },
  /** A line written down. */
  kept: (on, x, y, { mark }) => {
    on.strokeStyle = mark
    on.beginPath()
    for (const [at, to] of [
      [-3.4, 5],
      [0.2, 5],
      [3.8, 1.4],
    ] as const) {
      on.moveTo(x - 5, y + at)
      on.lineTo(x + to, y + at)
    }
    on.stroke()
  },
  new: (on, x, y, { mark }) => {
    on.fillStyle = mark
    disc(on, x, y, 4)
  },
  moving: (on, x, y, { mark }) => {
    const there = on.globalAlpha
    on.strokeStyle = mark
    on.globalAlpha = there * 0.28
    ring(on, x, y)
    on.stroke()
    on.globalAlpha = there
    on.beginPath()
    on.arc(x, y, R, -Math.PI * 0.75, -Math.PI * 0.15)
    on.stroke()
  },
  done: (on, x, y, { mark, on: paper }) => {
    on.fillStyle = mark
    disc(on, x, y, 7)
    on.strokeStyle = paper
    on.beginPath()
    on.moveTo(x - 2.8, y + 0.3)
    on.lineTo(x - 0.8, y + 2.2)
    on.lineTo(x + 3, y - 2.2)
    on.stroke()
  },
  rest: (on, x, y, { soft }) => {
    on.strokeStyle = soft
    ring(on, x, y)
    on.stroke()
  },
}

function rowInk({ kind, look }: Row, inks: Inks): string | null {
  if (kind === 'part') return null
  if (kind === 'first') return look === 'over' ? inks.mark : inks.ink
  if (kind === 'choice') return look === 'rests' ? inks.choice : inks.ink
  return look === 'rests' ? null : look === 'about' ? inks.about : inks.wash
}

function drawRow(on: CanvasRenderingContext2D, row: Row, inks: Inks) {
  const [{ x, y, w, h, kind }, ink] = [row, rowInk(row, inks)]
  if (ink === null) return
  on.fillStyle = ink
  on.beginPath()
  on.roundRect(x, y + (kind === 'line' ? 1 : 0), w, h - (kind === 'line' ? 2 : 0), kind === 'line' ? 9 : 13)
  on.fill()
}

const FILLED: Readonly<Record<NonNullable<Box['fill']>, keyof Inks>> = {
  paper: 'paper',
  track: 'track',
  hers: 'mark',
  you: 'you',
  soft: 'soft',
  ink: 'ink',
}
const LINED: Readonly<Record<NonNullable<Box['line']>, { ink: keyof Inks; wide: number; dash: number[] }>> = {
  thin: { ink: 'edge', wide: 1, dash: [] },
  dash: { ink: 'mark', wide: 1.2, dash: [4, 3] },
  hers: { ink: 'mark', wide: 1.5, dash: [] },
  strong: { ink: 'mark', wide: 2.2, dash: [] },
  you: { ink: 'you', wide: 1.8, dash: [] },
}
/** A sheet stands a little out of the board. */
const STANDS_OUT = { blur: 18, down: 5, ink: 'rgb(38 30 52 / 0.16)' }

/** A small board is seen from as near as a large one: its lines are thinner by so much. */
const SMALL = { w: 340, by: 0.5 }

function drawBox(
  on: CanvasRenderingContext2D,
  { x, y, w, h, r, fill, line, there = 1 }: Box,
  inks: Inks,
  thin: number,
) {
  on.save()
  on.globalAlpha = there
  on.beginPath()
  on.roundRect(x, y, Math.max(0, w), Math.max(0, h), Math.min(r, w / 2, h / 2))
  if (fill) {
    if (fill === 'paper')
      Object.assign(on, { shadowColor: STANDS_OUT.ink, shadowBlur: STANDS_OUT.blur, shadowOffsetY: STANDS_OUT.down })
    on.fillStyle = inks[FILLED[fill]]
    on.fill()
    on.shadowColor = 'transparent'
  }
  if (line) {
    const { ink, wide, dash } = LINED[line]
    on.strokeStyle = inks[ink]
    on.lineWidth = wide * thin
    on.setLineDash(dash.map((d) => d * thin))
    on.stroke()
  }
  on.restore()
}

function drawPicture(on: CanvasRenderingContext2D, { of, x, y, w, h, r, there = 1, upTo = 1 }: Picture, looks: Looks) {
  const looksLike = looks.get(of)
  if (!looksLike) return
  on.save()
  on.beginPath()
  on.roundRect(x, y, w, h, r)
  on.clip()
  on.beginPath()
  on.rect(x, y, w * upTo, h)
  on.clip()
  on.globalAlpha = there
  on.imageSmoothingQuality = 'high'
  on.drawImage(looksLike, x, y, w, h)
  on.restore()
}

/** From one side to the other, evenly out of the one and into the other; and at its end where it goes. */
function drawStroke(
  on: CanvasRenderingContext2D,
  { from, to, far = 1, there = 1 }: Stroke,
  { mark }: Inks,
  thin: number,
) {
  if (far <= 0) return
  const [bend, long] = [(to.x - from.x) * 0.55, Math.hypot(to.x - from.x, to.y - from.y) * 1.25]
  on.save()
  on.globalAlpha = there
  Object.assign(on, { strokeStyle: mark, lineWidth: 1.7 * thin, lineCap: 'round', lineJoin: 'round' })
  if (far < 1) on.setLineDash([long * far, long * 2])
  on.beginPath()
  on.moveTo(from.x, from.y)
  on.bezierCurveTo(from.x + bend, from.y, to.x - bend, to.y, to.x, to.y)
  on.stroke()
  if (far > 0.94) {
    on.setLineDash([])
    on.beginPath()
    on.moveTo(to.x - 4.5 * thin, to.y - 4 * thin)
    on.lineTo(to.x, to.y)
    on.lineTo(to.x - 4.5 * thin, to.y + 4 * thin)
    on.stroke()
  }
  on.restore()
}

const ALIGNS = { middle: 'center', end: 'right' } as const
const NO_LOOKS: Looks = new Map()

/** What stands on the board, one over the other: what is pressed, shapes, what things look like, and what is pointed at. */
function drawShapes(
  on: CanvasRenderingContext2D,
  { rows, boxes = [], pictures = [], strokes = [], over = [], fold }: Page,
  { inks, looks, thin }: { inks: Inks; looks: Looks; thin: number },
) {
  for (const row of rows) drawRow(on, row, inks)
  for (const box of boxes) drawBox(on, box, inks, thin)
  for (const picture of pictures) drawPicture(on, picture, looks)
  if (fold) drawFold(on, fold, looks)
  for (const stroke of strokes) drawStroke(on, stroke, inks, thin)
  for (const box of over) drawBox(on, box, inks, thin)
}

/** What it is drawn on is one and the same each time (scene/hall-painter.ts takes it from there at once): on its way from one page to the next that is some forty pictures. */
let sheet: HTMLCanvasElement | null = null

export function drawn(page: Page, { w, h }: Size, fine: number, inks: Inks, looks = NO_LOOKS): HTMLCanvasElement {
  const canvas = (sheet ??= document.createElement('canvas'))
  // Given a size it is wiped, and all that was said of how it draws is forgotten.
  canvas.width = Math.round(w * fine)
  canvas.height = Math.round(h * fine)
  const on = canvas.getContext('2d')
  if (!on) return canvas
  on.scale(canvas.width / w, canvas.height / h)
  drawShapes(on, page, { inks, looks, thin: w < SMALL.w ? SMALL.by : 1 })
  for (const word of page.words.filter((one) => !one.comes)) {
    on.globalAlpha = word.there ?? 1
    on.font = fontOf(word, inks)
    on.fillStyle = inks[word.ink]
    on.textAlign = word.from ? ALIGNS[word.from] : 'left'
    on.fillText(word.text, word.x, word.y)
  }
  on.lineWidth = 1.6
  on.lineCap = 'round'
  for (const { x, y, why, there, k = 1 } of page.marks) {
    on.save()
    on.globalAlpha = there ?? 1
    on.translate(x, y)
    on.scale(k, k)
    MARKS[why](on, 0, 0, inks)
    on.restore()
  }
  return canvas
}
