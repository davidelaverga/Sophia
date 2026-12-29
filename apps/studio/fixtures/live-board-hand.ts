// Where her light is while she is at a piece of the board's (live-board-card.ts), and what it does there: she goes to what is being written, paints over
// the design that was chosen, and what has come is uncovered as she goes by. How far she is comes from the board: how much of the page it has written,
// which pictures it is painting, what is on the page by now. Nothing of it goes by a clock of its own but how she moves.
import { calm } from '../src/features/home/moves.ts'
import type { Point } from '../src/next/self/types.ts'

/** About so many signs a page that works is written in; of the last of it one can't be sure before it is there. */
const WRITTEN = 22_000
const NEARLY = 0.95
export const shareOf = (grown = 0): number => Math.min(NEARLY, grown / WRITTEN)

/* ── Over a sheet, as one paints a wall ── */
const ROWS = 4
/** Where the brush is after so much of it, 0…1 each way: a row to the right, and the next one back. */
export function strokeAt(k: number): Point {
  const far = Math.min(1, Math.max(0, k)) * ROWS
  const row = Math.min(ROWS - 1, Math.floor(far))
  const along = far - row
  return { x: row % 2 === 0 ? along : 1 - along, y: (row + 0.5) / ROWS }
}

/* ── On the page ── */
/** Less than this it is put away, and nobody works on it there. */
const AWAY = 260
export function on(el: Element | null | undefined, { x, y }: Point): Point | null {
  const r = el?.getBoundingClientRect()
  return r && r.width >= AWAY ? { x: r.left + r.width * x, y: r.top + r.height * y } : null
}
/** She is never quite still while she is at something. */
export function alive(at: Point | null, wide = 7): Point | null {
  if (!at || calm()) return at
  const t = performance.now() / 1000
  return { x: at.x + Math.sin(t * 1.9) * wide, y: at.y + Math.cos(t * 2.6) * wide * 0.7 }
}
/** Trying what she built, she goes from one place of it to another, and stays for a moment at each. */
const SPOTS: readonly Point[] = [
  { x: 0.24, y: 0.82 },
  { x: 0.52, y: 0.4 },
  { x: 0.74, y: 0.82 },
  { x: 0.34, y: 0.3 },
  { x: 0.82, y: 0.34 },
  { x: 0.5, y: 0.84 },
]
const AT_EACH = 1700
export const triesAt = (): Point => SPOTS[Math.floor(performance.now() / AT_EACH) % SPOTS.length] ?? { x: 0.5, y: 0.5 }

/** The last that is written on a page she explains on, or null while there is none of it. */
export function writtenOn(host: Element): Point | null {
  const page = host.querySelector('.pages')?.getBoundingClientRect()
  const last = [...host.querySelectorAll('.entry :is(h1, h2, h3, h4, p, li, text)')].findLast(
    // What still waits for its drawing isn't there.
    (el) => el.textContent.trim() !== '' && el.closest('.offer') === null && el.checkVisibility(),
  )
  if (!page || !last || page.width < AWAY) return null
  const range = document.createRange()
  range.selectNodeContents(last)
  const end = [...range.getClientRects()].at(-1)
  if (!end) return null
  return { x: Math.min(page.right - 24, end.right + 16), y: Math.min(page.bottom - 22, end.top + end.height / 2) }
}
/** What she is telling of just now, on the page she leads through: by the beginning of it, or of what is seen of it. */
export function toldOn(host: Element): Point | null {
  const [r, all] = [host.querySelector('.rings .talk'), host.querySelector('.pages')].map((el) =>
    el?.getBoundingClientRect(),
  )
  if (!r || !all || r.height === 0 || r.bottom < all.top + 12 || r.top > all.bottom - 12) return null
  return { x: r.left + 2, y: Math.max(all.top + 18, r.top + Math.min(18, r.height / 2)) }
}

/* ── What she paints over: the drawing is there, and its colours come where she was ── */
export class Brush {
  readonly el = document.createElement('canvas')
  private readonly picture = new Image()
  private readonly mask = document.createElement('canvas')
  /** How much of it is painted by now, and how much shall be. */
  private is = 0
  to = 0
  constructor(src: string) {
    this.picture.src = src
    this.el.className = 'live-made-brush'
  }
  /** Where the brush is, 0…1 each way. */
  get at(): Point {
    return strokeAt(this.is)
  }
  /** What is left of it at once: the page itself is there. */
  async finishes(): Promise<void> {
    this.to = 1
    for (let i = 0; i < 60 && this.is < 1; i += 1) await new Promise((r) => setTimeout(r, 40))
  }
  draw(dt: number): void {
    const { clientWidth: w, clientHeight: h } = this.el
    if (w === 0 || !this.picture.complete || this.is >= this.to) return
    const from = this.is
    // The last of it goes fast; before that she keeps up with what is written, and no more.
    const fast = this.to >= 1 ? Math.max(0.55, (1 - from) * 1.6) : 0.16
    this.is = Math.min(this.to, from + fast * Math.min(0.1, dt))
    if (this.el.width !== w) for (const one of [this.el, this.mask]) Object.assign(one, { width: w, height: h })
    this.strokes(from, this.is, w, h)
    this.shows(w, h)
  }
  private strokes(from: number, to: number, w: number, h: number): void {
    const pen = this.mask.getContext('2d')
    if (!pen) return
    Object.assign(pen, { lineCap: 'round', lineJoin: 'round', lineWidth: (h / ROWS) * 1.3 })
    pen.beginPath()
    const many = Math.max(2, Math.ceil((to - from) * 200))
    for (let i = 0; i <= many; i += 1) {
      const { x, y } = strokeAt(from + ((to - from) * i) / many)
      pen.lineTo(x * w, y * h)
    }
    pen.stroke()
  }
  private shows(w: number, h: number): void {
    const pen = this.el.getContext('2d')
    if (!pen) return
    pen.globalCompositeOperation = 'source-over'
    pen.clearRect(0, 0, w, h)
    pen.drawImage(this.mask, 0, 0)
    pen.globalCompositeOperation = 'source-in'
    // As large as it lies under it: nothing of it is cut otherwise (object-fit: cover).
    const k = Math.max(w / this.picture.naturalWidth, h / this.picture.naturalHeight)
    const [pw, ph] = [this.picture.naturalWidth * k, this.picture.naturalHeight * k]
    pen.drawImage(this.picture, (w - pw) / 2, (h - ph) / 2, pw, ph)
  }
}

/* ── What has come is uncovered as she goes by ── */
const COMES = 420
const PASSES = 1150
const smooth = (k: number) => k * k * (3 - 2 * k)
/** She goes across it in a wave. */
const height = (k: number) => 0.5 - Math.sin(k * Math.PI * 2) * 0.22
/** `at` is told where she is meanwhile; once it is over nothing covers it any more. */
export async function uncovers(el: HTMLElement, at: (is: Point | null) => void): Promise<void> {
  if (calm() || el.getBoundingClientRect().width === 0) return
  const edge = (k: number) => el.style.setProperty('--at', `${String(k * 116)}%`)
  edge(0)
  el.toggleAttribute('data-uncovers', true)
  at({ x: 0, y: height(0) })
  await new Promise((r) => setTimeout(r, COMES))
  const began = performance.now()
  for (let k = 0; k < 1;) {
    k = Math.min(1, (performance.now() - began) / PASSES)
    const x = smooth(k)
    edge(x)
    at({ x, y: height(x) })
    await new Promise((r) => requestAnimationFrame(r))
  }
  el.removeAttribute('data-uncovers')
  at(null)
}

/* ── Sophia is one: where a page of the board's has her press something, it is she who goes there ── */
/** Put into a page that runs: its own light isn’t seen, and where that would be is told. */
export const ONE_LIGHT = `<style>#studio-orb{visibility:hidden!important}</style><script>{let was='null'
setInterval(()=>{const o=document.getElementById('studio-orb')
const m=o&&o.style.opacity!=='0'?/translate\\((-?[\\d.]+)px, ?(-?[\\d.]+)px\\)/.exec(o.style.transform):null
const is=JSON.stringify(m?{x:m[1]/innerWidth,y:m[2]/innerHeight}:null)
if(is!==was){was=is;parent.postMessage({studio:1,light:JSON.parse(is)},'*')}},50)}</script>`
