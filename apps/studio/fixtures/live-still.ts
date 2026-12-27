// A picture that was painted for real (live/paint.mjs): seen from its sky down as it comes, clearer each time, and kept in every version of
// it; by itself, or on the other side of a letter.
import type { Picture } from '../src/next/self/things/card.ts'
import { make, saveFile, Sheet } from '../src/next/self/things/thing.ts'
import type { Space } from '../src/next/self/types.ts'
import { saysWords, written, type Words } from './live-words.ts'

/** One of its versions. */
export interface Shot {
  image: ImageBitmap
  /** As it came, to be sent along where it has to be changed. */
  data: string
  /** What is in it. */
  says: string
  /** What is written over it: it was not painted, and none of it changes with that. */
  words?: Words | null
}

const WIDTH = 680
const SIZE = { wide: 1360, tall: 864 }
/** Seconds: the first of it comes down over the paper, and each clearer one over the one before. */
const COMES = { first: 2.6, next: 1.1 }
const EDGE = 260
/** Seconds: the words are written from their left to their right. */
const WRITES = 1.5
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
  private letters: { layer: HTMLCanvasElement; k: number } | null = null
  /** How much of its width is seen where it is: on a card its sides are cut off. */
  private seen = 1
  private onCard = false
  private fresh = true
  private t = 0

  constructor(space: Space, id: string) {
    super(space, { id, name: 'A picture', file: 'A picture.png' }, 'self-sea self-still', WIDTH)
    this.picture = make('canvas', { width: SIZE.wide, height: SIZE.tall, role: 'img', 'aria-label': 'A picture' })
    this.el.append(this.picture)
    new ResizeObserver(() => this.fits()).observe(this.picture)
  }
  /** What is written on it stays where it is seen. */
  private fits(): void {
    const { clientWidth, clientHeight } = this.picture
    if (clientHeight === 0) return
    const seen = Math.min(1, (clientWidth / clientHeight) * (SIZE.tall / SIZE.wide))
    if (Math.abs(seen - this.seen) < 0.02) return
    this.seen = seen
    if (this.letters) this.lettered(this.letters.k)
  }

  named(name: string): void {
    this.name = name
    this.file = `${name}.png`
    this.el.setAttribute('aria-label', name)
  }
  get says(): string {
    const { says = '', words } = this.shot ?? {}
    return words ? `${says} ${saysWords(words)}` : says
  }
  /** What was painted, without what is written over it. */
  get painted(): string {
    return this.shot?.says ?? ''
  }
  get words(): Words | null {
    return this.shot?.words ?? null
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
  /** This is written over it now, until a version is kept or `leaves` has it as it was; the hand has to be there (`handOf`). */
  writesOn(words: Words | null): void {
    if (!this.shot) return
    this.shot = { ...this.shot, words }
    this.lettered(0)
    this.picture.setAttribute('aria-label', this.says)
  }
  private lettered(k: number): void {
    const { words, image } = this.shot ?? {}
    this.letters = words && image ? { layer: written(words, { image, ...SIZE, seen: this.seen }), k } : null
    this.fresh = true
  }
  /** That is it now, until a version is kept or `leaves` has it as it was. */
  is(shot: Shot): void {
    this.comes(shot.image)
    this.shot = shot
    this.lettered(1)
    this.picture.setAttribute('aria-label', this.says)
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
    if (this.over) this.goesOn(this.over, dt)
    else if (this.under && !this.fresh && !this.isWriting) return
    const g = this.picture.getContext('2d')
    if (!g) return
    if (this.under) g.drawImage(this.under, 0, 0, SIZE.wide, SIZE.tall)
    else this.paper(g)
    this.fresh = false
    if (this.over) this.lays(g, this.over)
    if (this.letters) this.writes(g, this.letters, dt)
  }
  private goesOn(over: { image: ImageBitmap; k: number; first: boolean }, dt: number): void {
    if (over.k >= 1) {
      ;[this.under, this.over, this.fresh] = [over.image, null, true]
      return
    }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    over.k = still ? 1 : Math.min(1, over.k + dt / (over.first ? COMES.first : COMES.next))
  }
  private get isWriting(): boolean {
    return this.letters !== null && this.letters.k < 1
  }
  private writes(g: CanvasRenderingContext2D, letters: { layer: HTMLCanvasElement; k: number }, dt: number): void {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    letters.k = calm ? 1 : Math.min(1, letters.k + dt / WRITES)
    if (letters.k >= 1) {
      g.drawImage(letters.layer, 0, 0)
      return
    }
    const wide = Math.max(1, SIZE.wide * letters.k)
    g.drawImage(letters.layer, 0, 0, wide, SIZE.tall, 0, 0, wide, SIZE.tall)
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
  override tint(): { up: string; low: string } | null {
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
    this.lettered(1)
    if (shot) this.picture.setAttribute('aria-label', this.says)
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
