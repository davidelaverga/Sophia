// What each of the things the pilot's room makes is made of (next-make.ts). SIMULATED. Every part of one has a second way of being, which is what
// the fixture answers when a change is asked of it: it doesn't read what was asked. Here also: a leaf's HTML as a picture.
export type Mask = string
export interface Part {
  id: string
  leaf: string
  label: string
  /** Left, top, width, height in pixels of the leaf. */
  box: readonly [number, number, number, number]
  /** Which line of the brief it answers. */
  line: string | null
}
export interface Spot {
  id: string
  from: string
  to: string
  label: string
  box: readonly [number, number, number, number]
}
/** When each thing is heard of it, in milliseconds from when it was begun. */
export interface Times {
  begins: number
  parts: number
  /** What it looks like: the first leaf, and each of the rest so much later. */
  looks: number
  each: number
  checks: number
  ready: number
  fails: number
  answers: number
}
export interface Thing {
  id: string
  kind: 'page' | 'report' | 'prototype'
  title: string
  by: string
  size: { w: number; h: number }
  lines: readonly { id: string; text: string }[]
  leaves: readonly { id: string; label: string }[]
  parts: readonly Part[]
  /** The parts nobody asked for, which a line that is added goes to. */
  free: readonly string[]
  ways: readonly Spot[]
  reads: readonly { name: string; leaf: string | null }[]
  first: Times
  picture: (leaf: string, mask: Mask) => Promise<string>
  text: (leaf: string, mask: Mask) => string | null
  /** Its name on the content origin, where it is opened there. */
  opens: (leaf: string, mask: Mask) => string | null
  /** Who comes to look at it, at which part, and when. */
  comes: readonly { n: number; name: string; place: string; from: number; to: number }[]
  /** And what one of them says of it, once they have looked. */
  says: { name: string; place: string; text: string; at: number }
}

export const isOther = (parts: readonly Pick<Part, 'id'>[], mask: Mask, id: string) =>
  mask[parts.findIndex((p) => p.id === id)] === '1'
/** The mask with that part otherwise than it was. */
export const changed = (parts: readonly Pick<Part, 'id'>[], mask: Mask, id: string): Mask => {
  const at = parts.findIndex((p) => p.id === id)
  return `${mask.slice(0, at)}1${mask.slice(at + 1)}`
}

const kept = new Map<string, Promise<string>>()
/** A leaf as a picture of it would be: the same HTML, drawn once and kept. Well formed, as XML is. */
export function pictureOf(name: string, { w, h }: Thing['size'], css: string, body: string): Promise<string> {
  const known = kept.get(name)
  if (known) return known
  const own = `<div xmlns="http://www.w3.org/1999/xhtml" class="leaf"><style>${css}</style>${body}</div>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(w)}" height="${String(h)}"><foreignObject width="100%" height="100%">${own}</foreignObject></svg>`
  const made = drawnFrom(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, w, h)
  kept.set(name, made)
  return made
}
async function drawnFrom(address: string, w: number, h: number): Promise<string> {
  const image = new Image()
  image.src = address
  await image.decode()
  const canvas = document.createElement('canvas')
  // Twice as fine as it is large: it is read on the board.
  Object.assign(canvas, { width: w * 2, height: h * 2 })
  canvas.getContext('2d')?.drawImage(image, 0, 0, w * 2, h * 2)
  return new Promise((done) => {
    canvas.toBlob((blob) => done(blob ? URL.createObjectURL(blob) : ''))
  })
}
