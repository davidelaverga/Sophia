// A picture of the sea that Sophia paints, and that is used by its sun: taken along the sky it has every hour from dawn to night, and the
// page it is on takes them from it (tones). It lives: its water, its boat and its lamps move while it is seen.
import type { Space } from '../types.ts'
import { css, paint, TALL, tonesAt, WIDE } from './sea-paint.ts'
import { make, saveFile, Sheet, type About } from './thing.ts'

export interface SeaContent extends About {
  /** What is in it, for whoever doesn't see it. */
  says: string
  /** The hour she paints it at. */
  hour: number
}

const WIDTH = 680
const DAY = { from: 6, to: 22 }
/** Its sun goes from here to there of its width. */
const SKY = { from: 0.06, wide: 0.88 }
/** Seconds: her light goes on its sun for as long as this, and it goes to and fro for so long. */
const GLINTS = 1 / 0.85
const SWAYS = 1.5
const at = (hour: number) => `${String(Math.floor(hour))}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`

export class Sea extends Sheet<number> {
  readonly side = 'picture'
  readonly picture: HTMLCanvasElement
  /** The hour, said, and to be moved with the keyboard too. */
  readonly hours: HTMLElement
  hour: number
  /** How much of it is painted, 0…1. */
  laid = 0
  private t = 0
  private glint = 0
  /** It goes to and fro by itself, round the hour it was at. */
  private sway: { round: number; k: number } | null = null
  private onCard = false
  private readonly words = make('span', { class: 'self-hour' })
  private readonly range: HTMLInputElement

  constructor(space: Space, content: SeaContent) {
    super(space, content, 'self-sea', WIDTH)
    this.hour = content.hour
    this.picture = make('canvas', { width: WIDE, height: TALL, role: 'img', 'aria-label': content.says })
    this.range = make('input', { type: 'range', min: DAY.from, max: DAY.to, step: 0.1, 'aria-label': 'The hour' })
    this.hours = make('div', { class: 'self-hours' }, this.words, this.range)
    this.el.append(this.picture, this.hours)
    this.toHour(this.hour)
    this.range.addEventListener('input', () => {
      this.sway = null
      this.toHour(Number(this.range.value))
    })
    this.range.addEventListener('change', () => this.keepsHour())
    this.picture.addEventListener('pointerdown', (e) => this.grab(e))
  }

  /* ── Painted ── */
  /** So much more of it is there; once it is whole, it is there to be moved. */
  lays(by: number): void {
    this.laid = Math.min(1, this.laid + by)
    this.el.toggleAttribute('data-made', this.laid === 1)
  }
  /** Its sun is seen to be one's to move. */
  glints(): void {
    this.glint = 1
  }
  /** Its sun goes to and fro a little, and the hour with it. */
  sways(): void {
    this.sway = { round: this.hour, k: 0 }
  }
  draw(dt: number): void {
    const g = this.picture.getContext('2d')
    if (!g) return
    this.t += dt
    this.goesOn(dt)
    paint(g, { hour: this.hour, laid: this.laid, t: this.t, glint: this.glint })
    this.glint = Math.max(0, this.glint - dt / GLINTS)
  }
  private goesOn(dt: number): void {
    if (!this.sway) return
    const { round } = this.sway
    const k = this.sway.k + dt / SWAYS
    this.sway = k < 1 ? { round, k } : null
    this.toHour(k < 1 ? round + Math.sin(k * Math.PI * 2) * 0.55 * (1 - k * 0.4) : round)
  }

  /* ── Its hour ── */
  toHour(hour: number): void {
    this.hour = hour
    this.range.value = String(hour)
    this.words.textContent = `The sun at ${at(hour)}`
  }
  /** The colours of its sky, for the page it is on. */
  tones(): { up: string; low: string } {
    const { sky, low } = tonesAt(this.hour)
    return { up: css(sky), low: css(low) }
  }
  /** The same, once there is a whole picture. */
  tint(): { up: string; low: string } | null {
    return this.laid === 1 ? this.tones() : null
  }
  private grab(e: PointerEvent): void {
    if (this.laid < 1 || this.onCard || this.space.busy()) return
    this.sway = null
    const { picture } = this
    picture.setPointerCapture(e.pointerId)
    const move = (m: PointerEvent) => {
      const { left, width } = picture.getBoundingClientRect()
      const k = ((m.clientX - left) / width - SKY.from) / SKY.wide
      this.toHour(DAY.from + Math.max(0, Math.min(1, k)) * (DAY.to - DAY.from))
    }
    const up = () => {
      picture.removeEventListener('pointermove', move)
      picture.removeEventListener('pointerup', up)
      picture.removeEventListener('pointercancel', up)
      this.keepsHour()
    }
    picture.addEventListener('pointermove', move)
    picture.addEventListener('pointerup', up)
    picture.addEventListener('pointercancel', up)
    move(e)
  }
  private keepsHour(): void {
    if (this.laid < 1 || this.versions.at(-1)?.is === this.hour) return
    this.keep('you', `You moved the sun, at ${at(this.hour)}`)
  }

  /** It is one side of a card: a drag turns the card, and its hour is moved by the range. Its versions are the card's. */
  goesOnCard(): void {
    this.onCard = true
  }
  protected override told(): void {
    if (!this.onCard) super.told()
  }

  /* ── Its versions ── */
  protected snapshot(): number {
    return this.hour
  }
  protected puts(hour: number): void {
    this.sway = null
    this.toHour(hour)
  }
  override get how(): string | null {
    return this.isLast ? 'Drag the sun.' : null
  }

  override async copy(): Promise<void> {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngOf(this.picture) })])
  }
  override save(): void {
    this.picture.toBlob((blob) => {
      if (blob) saveFile(this.file, blob)
    })
  }
}
const pngOf = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) => {
    canvas.toBlob((blob) => (blob ? ok(blob) : no(new Error('The picture could not be read'))))
  })
