// A picture that was painted for real (live/paint.mjs): seen from its sky down as it comes, clearer each time, and kept in every version of
// it; by itself, or on the other side of a letter.
import type { Picture } from '../src/next/self/things/card.ts'
import { make, saveFile, Sheet } from '../src/next/self/things/thing.ts'
import type { Space } from '../src/next/self/types.ts'

/** One of its versions. */
export interface Shot {
  image: ImageBitmap
  /** As it came, to be sent along where it has to be changed. */
  data: string
  /** What is in it. */
  says: string
}

const WIDTH = 680
const SIZE = { wide: 1360, tall: 864 }
/** Seconds: the first of it comes down over the paper, and each clearer one over the one before. */
const COMES = { first: 2.6, next: 1.1 }
const EDGE = 260
const PAPER = ['#efe9df', '#dfe4ea', '#e9dcd6', '#d9e2da']

const bytesOf = (data: string) => Uint8Array.from(atob(data), (one) => one.codePointAt(0) ?? 0)
export const imageOf = (data: string): Promise<ImageBitmap> =>
  createImageBitmap(new Blob([bytesOf(data)], { type: 'image/jpeg' }))

export class Still extends Sheet<Shot | null> implements Picture {
  readonly picture: HTMLCanvasElement
  readonly hours = null
  readonly side = 'picture'
  private shot: Shot | null = null
  private under: ImageBitmap | null = null
  private over: { image: ImageBitmap; k: number; first: boolean } | null = null
  private readonly layer = make('canvas', { width: SIZE.wide, height: SIZE.tall })
  private readonly with = new WeakMap<object, Shot>()
  private onCard = false
  private fresh = true
  private t = 0

  constructor(space: Space, id: string) {
    super(space, { id, name: 'A picture', file: 'A picture.png' }, 'self-sea self-still', WIDTH)
    this.picture = make('canvas', { width: SIZE.wide, height: SIZE.tall, role: 'img', 'aria-label': 'A picture' })
    this.el.append(this.picture)
  }

  named(name: string): void {
    this.name = name
    this.file = `${name}.png`
    this.el.setAttribute('aria-label', name)
  }
  get says(): string {
    return this.shot?.says ?? ''
  }
  get data(): string | null {
    return this.shot?.data ?? null
  }

  /* ── It comes ── */
  /** More of it is there to be seen; none of it is kept yet. */
  comes(image: ImageBitmap): void {
    if (this.over) this.under = this.over.first && this.over.k < 1 ? this.under : this.over.image
    this.over = { image, k: 0, first: this.under === null }
  }
  /** That is it now, until a version is kept or `leaves` has it as it was. */
  is(shot: Shot): void {
    this.comes(shot.image)
    this.shot = shot
    this.picture.setAttribute('aria-label', shot.says)
    this.el.toggleAttribute('data-made', true)
  }
  /** Broken off on the way: it is as it was. */
  leaves(): void {
    this.puts(this.versions.at(-1)?.is ?? null)
  }
  /** How far down it is there, 0…1, for whoever paints it. */
  get down(): number {
    return this.over?.first ? this.over.k : 0.5 + 0.35 * Math.sin(this.t * 0.9)
  }

  draw(dt: number): void {
    this.t += dt
    if (this.over && this.over.k < 1) {
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      this.over.k = still ? 1 : Math.min(1, this.over.k + dt / (this.over.first ? COMES.first : COMES.next))
    } else if (this.over) [this.under, this.over, this.fresh] = [this.over.image, null, true]
    else if (this.under && !this.fresh) return
    const g = this.picture.getContext('2d')
    if (!g) return
    if (this.under) g.drawImage(this.under, 0, 0, SIZE.wide, SIZE.tall)
    else this.paper(g)
    this.fresh = false
    if (this.over) this.lays(g, this.over)
  }
  /** Wet paper, with some colour that moves in it. */
  private paper(g: CanvasRenderingContext2D): void {
    g.fillStyle = '#f4f0e9'
    g.fillRect(0, 0, SIZE.wide, SIZE.tall)
    for (const [i, colour] of PAPER.entries()) {
      const x = SIZE.wide * (0.5 + 0.38 * Math.sin(this.t * 0.35 + i * 1.7))
      const y = SIZE.tall * (0.5 + 0.34 * Math.cos(this.t * 0.28 + i * 2.3))
      const round = g.createRadialGradient(x, y, 0, x, y, 520)
      round.addColorStop(0, colour)
      round.addColorStop(1, `${colour}00`)
      g.fillStyle = round
      g.fillRect(0, 0, SIZE.wide, SIZE.tall)
    }
  }
  private lays(g: CanvasRenderingContext2D, { image, k, first }: { image: ImageBitmap; k: number; first: boolean }) {
    if (!first) {
      g.globalAlpha = k
      g.drawImage(image, 0, 0, SIZE.wide, SIZE.tall)
      g.globalAlpha = 1
      return
    }
    const l = this.layer.getContext('2d')
    if (!l) return
    l.globalCompositeOperation = 'copy'
    l.drawImage(image, 0, 0, SIZE.wide, SIZE.tall)
    l.globalCompositeOperation = 'destination-in'
    const down = k * (SIZE.tall + EDGE) - EDGE
    const edge = l.createLinearGradient(0, down, 0, down + EDGE)
    edge.addColorStop(0, '#000')
    edge.addColorStop(1, '#0000')
    l.fillStyle = edge
    l.fillRect(0, 0, SIZE.wide, SIZE.tall)
    g.drawImage(this.layer, 0, 0)
  }

  /** Its colours above and below, for the page it is on. */
  tones(): { up: string; low: string } {
    const small = make('canvas', { width: 16, height: 8 })
    const g = small.getContext('2d', { willReadFrequently: true })
    const image = this.shot?.image
    if (!g || !image) return { up: '#f4f0e9', low: '#efe9df' }
    g.drawImage(image, 0, 0, 16, 8)
    const mean = (from: number) => {
      const { data } = g.getImageData(0, from, 16, 3)
      const sum = [0, 0, 0].map((_, c) => data.filter((_v, i) => i % 4 === c).reduce((all, v) => all + v, 0) / 48)
      return `rgb(${sum.map((v) => String(Math.round(v))).join(' ')})`
    }
    return { up: mean(0), low: mean(5) }
  }
  tint(): { up: string; low: string } | null {
    return this.shot ? this.toned() : null
  }
  private readonly tinted = new WeakMap<Shot, { up: string; low: string }>()
  private toned(): { up: string; low: string } {
    const known = this.shot && this.tinted.get(this.shot)
    if (known) return known
    const is = this.tones()
    if (this.shot) this.tinted.set(this.shot, is)
    return is
  }

  /* ── On a card its versions are the letter's ── */
  goesOnCard(): void {
    this.onCard = true
    this.fresh = true
  }
  offCard(): void {
    this.onCard = false
    this.fresh = true
    this.el.replaceChildren(this.picture)
  }
  stands(version: object, kept: boolean): void {
    if (kept) {
      if (this.shot) this.with.set(version, this.shot)
      return
    }
    const shot = this.with.get(version) ?? this.versions[0]?.is
    if (shot && shot !== this.shot) this.puts(shot)
  }
  protected override told(): void {
    if (!this.onCard) super.told()
  }

  /* ── Its versions ── */
  protected snapshot(): Shot | null {
    return this.shot
  }
  protected puts(shot: Shot | null): void {
    ;[this.shot, this.under, this.over, this.fresh] = [shot, shot?.image ?? null, null, true]
    if (shot) this.picture.setAttribute('aria-label', shot.says)
  }
  /** Bitmaps can't be copied as plain things are: it is the same picture. */
  override goBack(): void {
    if (this.isLast) return
    const [what, shot] = [`You went back to version ${String(this.at + 1)}`, this.shot]
    this.show(this.versions.length - 1)
    this.shot = shot
    this.keep('you', what)
    this.puts(shot)
  }
  override get how(): string | null {
    return this.isLast ? 'Say what should be different in it.' : null
  }
  protected override text(): string {
    return this.says
  }
  private png(): Promise<Blob> {
    return new Promise((ok, no) => {
      this.picture.toBlob((blob) => (blob ? ok(blob) : no(new Error('The picture could not be read'))))
    })
  }
  override async copy(): Promise<void> {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': this.png() })])
  }
  override save(): void {
    void this.png().then((blob) => saveFile(this.file, blob))
  }
}
