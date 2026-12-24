// Draws a page of the board (ink.ts) as a picture, so many times as fine as the page: its words, the marks beside them, and
// what of it is pressed.
import type { Ink, Mark, Measure, Page, Row, Size, Word } from './ink.ts'

export interface Inks extends Record<Ink, string> {
  /** Sophia's, and what is under way. */
  mark: string
  /** Under what is pressed, under what is being talked of, and under a choice. */
  wash: string
  about: string
  choice: string
  family: string
}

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

function drawRow(on: CanvasRenderingContext2D, { x, y, w, h, kind, look }: Row, inks: Inks) {
  if (kind === 'line' && look === 'rests') return
  on.fillStyle =
    kind === 'line' ? (look === 'about' ? inks.about : inks.wash) : look === 'rests' ? inks.choice : inks.ink
  on.beginPath()
  on.roundRect(x, y + (kind === 'line' ? 1 : 0), w, h - (kind === 'line' ? 2 : 0), kind === 'line' ? 9 : 13)
  on.fill()
}

const ALIGNS = { middle: 'center', end: 'right' } as const

export function drawn({ words, marks, rows }: Page, { w, h }: Size, fine: number, inks: Inks): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * fine)
  canvas.height = Math.round(h * fine)
  const on = canvas.getContext('2d')
  if (!on) return canvas
  on.scale(canvas.width / w, canvas.height / h)
  for (const row of rows) drawRow(on, row, inks)
  for (const word of words.filter((one) => !one.comes)) {
    on.globalAlpha = word.there ?? 1
    on.font = fontOf(word, inks)
    on.fillStyle = inks[word.ink]
    on.textAlign = word.from ? ALIGNS[word.from] : 'left'
    on.fillText(word.text, word.x, word.y)
  }
  on.lineWidth = 1.6
  on.lineCap = 'round'
  for (const { x, y, why, there } of marks) {
    on.globalAlpha = there ?? 1
    MARKS[why](on, x, y, inks)
  }
  return canvas
}
