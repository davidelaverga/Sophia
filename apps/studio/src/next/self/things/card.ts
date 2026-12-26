// A card has two sides, the letter on one and the picture on the other, and it is turned as one turns one: by its edge, as far as the hand
// takes it, and let go it falls to the side it is nearer. The picture stays alive there.
import { Spring } from '../spring.ts'
import { make } from './thing.ts'

export type Side = 'letter' | 'picture'
const TURNED: Readonly<Record<Side, number>> = { letter: 0, picture: 180 }
const other = (side: Side): Side => (side === 'letter' ? 'picture' : 'letter')

/** Further than this it is a drag, and not a press. */
const DRAG = 5
/** Of its own width: taken as far as this, it goes on to its other side. */
const GOES = 0.22
/** It gives a little past its side. */
const PAST = 30
/** As fast as this it shows its other side, and falls back. */
const PEEK = 330

/** What can be on its other side. */
export interface Picture {
  readonly picture: HTMLCanvasElement
  /** What it is used by, below it; null where there is nothing. */
  readonly hours: HTMLElement | null
  goesOnCard: () => void
  draw: (dt: number) => void
  /** Its colours, for the page it is on. */
  tones: () => { up: string; low: string }
  /** The letter is seen as it was with this version of it, or has just been kept as that. */
  stands?: (version: object, kept: boolean) => void
}

interface Hand {
  busy: () => boolean
  /** It was let go: the side that is seen may be the other. */
  turned: () => void
}

export class Card {
  readonly el: HTMLElement
  readonly shows: Picture
  private side: Side = 'picture'
  private readonly turn = new Spring(TURNED.picture, 62, 11)
  private readonly front: HTMLElement
  private readonly back: HTMLElement
  private readonly hand: Hand

  constructor(page: HTMLElement, picture: Picture, hand: Hand) {
    this.shows = picture
    this.hand = hand
    this.front = make('div', { class: 'self-side self-front' }, picture.picture, picture.hours)
    this.back = make('div', { class: 'self-side self-back' }, page)
    this.el = make('div', { class: 'self-flip' }, this.back, this.front)
    this.el.addEventListener('pointerdown', (e) => this.grab(e))
    picture.goesOnCard()
    this.turnTo('picture')
  }

  /** The side that is seen, or is about to be: while a hand turns it, the one it is over. */
  get faces(): Side {
    return this.turn.t > (TURNED.letter + TURNED.picture) / 2 ? 'picture' : 'letter'
  }
  turnTo(side: Side): void {
    this.side = side
    this.turn.to(TURNED[side])
    // What is behind can't be reached.
    this.back.inert = side === 'picture'
    this.front.inert = side === 'letter'
  }
  /** It lets its other side be seen a little, and goes back. */
  peeks(): void {
    this.turn.v = this.faces === 'picture' ? -PEEK : PEEK
  }
  draw(dt: number): void {
    this.turn.step(dt)
    this.shows.draw(dt)
    this.el.style.transform = `rotateY(${this.turn.x.toFixed(2)}deg)`
  }

  private grab(e: PointerEvent): void {
    const on = e.target instanceof Element ? e.target : null
    if (e.button !== 0 || on?.closest('input, p') || this.hand.busy()) return
    const from = { x: e.clientX, side: this.side }
    const wide = this.el.getBoundingClientRect().width
    let far = false
    this.el.setPointerCapture(e.pointerId)
    const move = (m: PointerEvent) => {
      const by = Math.abs(m.clientX - from.x)
      far ||= by > DRAG
      if (far) this.turn.to(Math.max(-PAST, TURNED[from.side] - (by / wide) * 180))
    }
    const over = (to: Side) => {
      this.el.removeEventListener('pointermove', move)
      this.el.removeEventListener('pointerup', up)
      this.el.removeEventListener('pointercancel', cancel)
      this.turnTo(to)
      this.hand.turned()
    }
    const up = (m: PointerEvent) => {
      const goes = far ? Math.abs(m.clientX - from.x) > wide * GOES : from.side === 'picture'
      over(goes ? other(from.side) : from.side)
    }
    const cancel = () => over(from.side)
    this.el.addEventListener('pointermove', move)
    this.el.addEventListener('pointerup', up)
    this.el.addEventListener('pointercancel', cancel)
  }
}

/* ── Both sides, one over the other, to print or to send ── */
const SHEET = { wide: 1360, tall: 1760, from: 110, words: 1140, top: 960, line: 58, apart: 86 }
export function bothSides(
  picture: HTMLCanvasElement,
  paragraphs: readonly string[],
  letters: string,
): HTMLCanvasElement {
  const canvas = make('canvas', { width: SHEET.wide, height: SHEET.tall })
  const g = canvas.getContext('2d')
  if (!g) return canvas
  g.fillStyle = '#fff'
  g.fillRect(0, 0, SHEET.wide, SHEET.tall)
  g.drawImage(picture, 0, 0)
  g.fillStyle = '#17161c'
  g.font = `400 38px ${letters}`
  let y = SHEET.top
  for (const text of paragraphs) {
    const lines = broken(g, text)
    for (const [i, line] of lines.entries()) g.fillText(line, SHEET.from, y + i * SHEET.line)
    y += (lines.length - 1) * SHEET.line + SHEET.apart
  }
  return canvas
}
function broken(g: CanvasRenderingContext2D, text: string): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const longer = line === '' ? word : `${line} ${word}`
    if (g.measureText(longer).width > SHEET.words && line !== '') {
      lines.push(line)
      line = word
    } else line = longer
  }
  return [...lines, line]
}
