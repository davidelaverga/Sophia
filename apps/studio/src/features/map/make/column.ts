// Some words in a column, and in a tag: what all that is written of something Sophia makes is made of (make-ink.ts, on-sheet.ts). Pure.
import { lined, type Measure, type Word } from '../set/ink.ts'
import type { Rect } from './laid.ts'

export interface On {
  s: number
  measure: Measure
}
interface At {
  x: number
  y: number
  w: number
  size: number
  weight?: 500 | 600
  ink: Word['ink']
  most: number
}
/** Some lines of the same size, from a corner down; and where they end. */
export function column(id: string, text: string, at: At, { measure }: On): { words: Word[]; to: number } {
  const { x, y, w, size, weight = 500, ink, most } = at
  // How long something takes is one word: its number and what that is of aren't on two lines.
  const whole = text.replaceAll(/(\d) (s|min|h)\b/gu, '$1\u00a0$2')
  const lines = lined(whole, w, most, (t) => measure(t, size, weight))
  const words = lines.map((line, i): Word => ({
    id: `${id} ${String(i)}`,
    text: line,
    x,
    y: y + size * 0.96 + i * size * 1.28,
    size,
    weight,
    ink,
  }))
  return { words, to: y + lines.length * size * 1.28 }
}

/** One word in the middle of its tag. */
export const tagWord = (id: string, text: string, { x, y, w, h }: Rect, size: number): Word => ({
  id,
  text,
  x: x + w / 2,
  y: y + h / 2 + size * 0.35,
  size,
  weight: 600,
  ink: 'on',
  from: 'middle',
})
