// The painted designs of something, to choose from (live-board-card.ts): one of them has the room, and gives way to whichever is looked at. While they are
// painted it is the one she is at; each is uncovered as it comes, and stays the same piece of the page from then on.
import { make } from '../src/next/self/things/thing.ts'
import type { Point } from '../src/next/self/types.ts'
import type { Direction, Piece } from './live-board-types.ts'
import { on, uncovers } from './live-board-hand.ts'

const says = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.textContent = text
}
const jpeg = (picture: string): string => `data:image/jpeg;base64,${picture}`
/** So long she is at one before she goes on to the next. */
const AT_EACH = 2600
interface One {
  button: HTMLButtonElement
  canvas: HTMLElement
  name: HTMLElement
  idea: HTMLElement
  /** What is on it, by how long it is: it is only drawn anew where that is another. */
  shown: string | null
}

export class Designs {
  readonly el = make('div', { class: 'live-made-designs' })
  private readonly all: One[] = []
  private readonly pressed: (n: number) => void
  private led = 0
  private isLedByHand = false
  /** What is being uncovered, and where she is on it. */
  private bare: { el: HTMLElement; at: Point } | null = null
  constructor(pressed: (n: number) => void) {
    this.pressed = pressed
  }
  sees({ directions, picked }: Piece, isOpen: boolean): void {
    for (const [n, direction] of directions.entries()) this.fills(this.one(n), direction, picked === n, isOpen)
    const painting = directions.flatMap((d, n) => (d.busy ? [n] : []))
    if (painting.length > 0 && !this.isLedByHand && !this.bare)
      this.leads(painting[Math.floor(performance.now() / AT_EACH) % painting.length] ?? 0)
  }
  private one(n: number): One {
    const there = this.all[n]
    if (there) return there
    const [canvas, name, idea] = [
      make('span', { class: 'live-made-canvas' }, make('i', {})),
      make('strong', {}),
      make('span', { class: 'self-sub' }),
    ]
    const button = make('button', { type: 'button', disabled: true }, canvas, name, idea)
    const comes = () => {
      this.isLedByHand = true
      this.leads(n)
    }
    button.addEventListener('pointerenter', comes)
    button.addEventListener('focus', comes)
    button.addEventListener('click', () => this.pressed(n))
    this.el.append(button)
    const is = { button, canvas, name, idea, shown: null }
    this.all[n] = is
    if (n === this.led) this.leads(n)
    return is
  }
  private fills(one: One, { name, idea, picture64, error }: Direction, isPicked: boolean, isOpen: boolean): void {
    // It is told of often, and seldom is any of it another: written again all the same, the whole page would be reckoned anew each time.
    if (one.button.disabled !== (picture64 === null)) one.button.disabled = picture64 === null
    if (one.button.ariaPressed !== String(isPicked)) one.button.ariaPressed = String(isPicked)
    says(one.name, name)
    says(one.idea, error === null ? idea : 'This one couldn’t be painted.')
    const is = picture64 === null ? null : String(picture64.length)
    if (is === one.shown || picture64 === null) return
    one.shown = is
    const picture = make('img', { src: jpeg(picture64), alt: '' })
    one.canvas.append(picture)
    void this.comes(one, picture, isOpen)
  }
  private async comes(one: One, picture: HTMLImageElement, isOpen: boolean): Promise<void> {
    if (isOpen && !this.isLedByHand) {
      this.leads(this.all.indexOf(one))
      await uncovers(picture, (at) => (this.bare = at && { el: one.canvas, at }))
    }
    one.canvas.replaceChildren(picture)
  }
  private leads(n: number): void {
    this.led = n
    for (const [i, { button }] of this.all.entries()) button.toggleAttribute('data-leads', i === n)
  }
  /** Which of them has the room now. */
  get at(): number {
    return this.led
  }
  /** Where she is on them; only while she is at one. */
  get place(): Point | null {
    if (this.bare) return on(this.el.contains(this.bare.el) ? this.bare.el : null, this.bare.at)
    const one = this.all[this.led]
    if (!one || one.shown !== null) return null
    const t = performance.now() / 900
    // Back and forth over it, a little lower each time.
    return on(one.canvas, { x: 0.5 + Math.sin(t * 1.7) * 0.32, y: 0.5 + Math.cos(t * 0.6) * 0.3 })
  }
}
