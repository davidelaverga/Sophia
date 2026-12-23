// What is written on the board of the Studio's room (docs/plans/studio-room.md), as ink on the board itself: where each word
// is on it, and the picture of that, which the room draws as part of its own wall (scene/hall-shader.ts). So whoever and
// whatever is before the board hides it, and it is in its place from any side. In the board's own pixels, as many as it has
// for someone at their seat. The page says the same words to whoever can't see it.
import type { Asked, Doing } from './board.ts'

export interface Said {
  text: string
  note: string | null
  /** When the next session is. */
  session: string | null
}

export interface Written {
  said: Said
  asked: readonly Asked[]
  doing: readonly Doing[]
  /** How many are under way, those there is no room for with them. */
  moving: number
  /** The questions that are still on their way: their lines are kept for them, with nothing in them. */
  coming: readonly string[]
}

export interface Size {
  w: number
  h: number
}

type Ink = 'ink' | 'soft'
/** One line of it, from its left or about its middle, by the line it stands on. */
export interface Word {
  text: string
  x: number
  y: number
  size: number
  weight: 500 | 600
  ink: Ink
  middle?: boolean
  /** The question it is a line of; and it isn't there yet. */
  of?: string
  comes?: boolean
}
export interface Mark {
  x: number
  y: number
  standing: Doing['standing']
}
export interface Page {
  words: readonly Word[]
  marks: readonly Mark[]
}

/** How wide some words are, in pixels. */
export type Measure = (text: string, size: number, weight: Word['weight']) => number

const SIDE = 26
const HEAD = { y: 80, size: 12 }
const LIST = { from: 91, words: 18, who: 16, gap: 8, between: 28, mark: 22 }
/** The lens bar is on the middle of the board's head: how the room is has what is beside it. */
const BAR = 76
/** How far under the line's top its letters stand, as parts of their size. */
const STANDS = 0.96

/** In as many lines as it takes, and no more than `most`: what doesn't fit is said to be more. */
export function lined(text: string, width: number, most: number, wide: (text: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line === '' ? word : `${line} ${word}`
    if (line !== '' && wide(next) > width) {
      lines.push(line)
      line = word
    } else line = next
  }
  lines.push(line)
  if (lines.length <= most && lines.every((l) => wide(l) <= width)) return lines
  const kept = lines.slice(0, most)
  let last = lines.slice(most - 1).join(' ')
  while (last !== '' && wide(`${last}…`) > width) last = last.slice(0, -1).trimEnd()
  return [...kept.slice(0, most - 1), `${last}…`]
}

/** How the room is: in the middle of the board while nothing else is there, and else at its upper corner. */
function stateOf({ text, note, session }: Said, { w, h }: Size, alone: boolean, measure: Measure): Word[] {
  if (!alone) {
    const wide = (t: string) => measure(t, 15, 600)
    return lined(text, w / 2 - BAR - SIDE, 2, wide).map((line, i) => ({
      text: line,
      x: SIDE,
      y: 22 + 15 * STANDS + i * 18,
      size: 15,
      weight: 600,
      ink: 'ink',
    }))
  }
  const words: Word[] = []
  let y = h * 0.4
  const say = (what: string | null, size: number, ink: Ink, most: number) => {
    if (!what) return
    for (const line of lined(what, w - SIDE * 4, most, (t) => measure(t, size, 500))) {
      words.push({ text: line, x: w / 2, y: y + size * STANDS, size, weight: 500, ink, middle: true })
      y += size * 1.3
    }
    y += 7
  }
  say(text, 22, 'ink', 2)
  say(note, 14, 'soft', 2)
  say(session, 13, 'soft', 1)
  return words
}

/** Where all of it goes. */
export function pageOf({ said, asked, doing, moving, coming }: Written, size: Size, measure: Measure): Page {
  const alone = asked.length + doing.length === 0
  const words = stateOf(said, size, alone, measure)
  const marks: Mark[] = []
  if (alone) return { words, marks }
  const all = size.w - SIDE * 2 - LIST.between
  // What is asked has the shorter lines, and the work the longer names.
  const left = asked.length > 0 ? (all * 5) / 11 : all / 2
  const second = { x: SIDE + left + LIST.between, w: all - left }
  const head = (text: string, x: number) =>
    words.push({ text, x, y: HEAD.y, size: HEAD.size, weight: 500, ink: 'soft' })
  const who = (text: string, x: number, y: number, w: number) => {
    const [line = ''] = lined(text, w, 1, (t) => measure(t, 12, 500))
    words.push({ text: line, x, y: y + 12 * STANDS, size: 12, weight: 500, ink: 'soft' })
  }
  if (asked.length > 0) head('Asked', SIDE)
  const isComing = new Set(coming)
  let y = LIST.from
  for (const one of asked) {
    lined(one.text, left, 2, (t) => measure(t, 14, 500)).forEach((text) => {
      const line: Word = {
        text,
        x: SIDE,
        y: y + 14 * STANDS,
        size: 14,
        weight: 500,
        ink: 'ink',
        of: one.id,
        comes: isComing.has(one.id),
      }
      words.push(line)
      y += LIST.words
    })
    who(one.toSophia ? `${one.who}, to Sophia` : one.who, SIDE, y, left)
    y += LIST.who + LIST.gap
  }
  if (doing.length > 0) head(`Under way  ${String(moving)}`, asked.length > 0 ? second.x : SIDE)
  doing.forEach(({ title, who: by, standing }, i) => {
    const [col, row] = asked.length > 0 ? [1, i] : [i % 2, Math.floor(i / 2)]
    const [x, w] = col === 1 ? [second.x, second.w] : [SIDE, left]
    const top = LIST.from + row * (LIST.words + LIST.who + LIST.gap)
    marks.push({ x: x + 7, y: top + 9, standing })
    const [text = ''] = lined(title, w - LIST.mark, 1, (t) => measure(t, 14, 500))
    words.push({ text, x: x + LIST.mark, y: top + 14 * STANDS, size: 14, weight: 500, ink: 'ink' })
    const line = standing === 'done' ? ['Done', by].filter(Boolean).join(' · ') : (by ?? '')
    who(line, x + LIST.mark, top + LIST.words, w - LIST.mark)
  })
  return { words, marks }
}

export interface Inks extends Record<Ink, string> {
  mark: string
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

function drawMark(on: CanvasRenderingContext2D, { x, y, standing }: Mark, { mark }: Inks) {
  on.lineWidth = 1.6
  on.lineCap = 'round'
  on.strokeStyle = on.fillStyle = mark
  if (standing === 'moving') {
    on.globalAlpha = 0.28
    on.beginPath()
    on.arc(x, y, 6.2, 0, Math.PI * 2)
    on.stroke()
    on.globalAlpha = 1
    on.beginPath()
    on.arc(x, y, 6.2, -Math.PI * 0.75, -Math.PI * 0.15)
    on.stroke()
    return
  }
  on.beginPath()
  on.arc(x, y, 7, 0, Math.PI * 2)
  on.fill()
  on.strokeStyle = '#fff'
  on.beginPath()
  on.moveTo(x - 2.8, y + 0.3)
  on.lineTo(x - 0.8, y + 2.2)
  on.lineTo(x + 3, y - 2.2)
  on.stroke()
}

/** The picture of it, so many times as fine as the page. */
export function drawn({ words, marks }: Page, { w, h }: Size, fine: number, inks: Inks): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * fine)
  canvas.height = Math.round(h * fine)
  const on = canvas.getContext('2d')
  if (!on) return canvas
  on.scale(canvas.width / w, canvas.height / h)
  for (const word of words.filter((one) => !one.comes)) {
    on.font = fontOf(word, inks)
    on.fillStyle = inks[word.ink]
    on.textAlign = word.middle ? 'center' : 'left'
    on.fillText(word.text, word.x, word.y)
  }
  for (const mark of marks) drawMark(on, mark, inks)
  return canvas
}
