// What stands out in a picture (brought.ts): its colour, and where it is. Worked out from the picture alone, on the page.
export interface StandsOut {
  color: string
  /** Where most of it is, of its width and its height, 0…1. */
  x: number
  y: number
}
/** A colour has one of so many places round the wheel. */
const HUES = 18
interface Bin {
  /** How much there is of it, and how much of that at the edges of the picture. */
  of: number
  edge: number
  r: number
  g: number
  b: number
  x: number
  y: number
}
const KEYS = ['r', 'g', 'b', 'x', 'y'] as const
/** Its place round the wheel of colours, and how vivid it is; null for what is grey, or nearly black. */
function hueOf(r: number, g: number, b: number): { bin: number; vivid: number } | null {
  const [most, span] = [Math.max(r, g, b), Math.max(r, g, b) - Math.min(r, g, b)]
  if (most < 60 || span / most < 0.35) return null
  const turn = most === r ? (g - b) / span : most === g ? 2 + (b - r) / span : 4 + (r - g) / span
  return { bin: Math.round(((turn + 6) % 6) * (HUES / 6)) % HUES, vivid: span / most }
}
function binsOf(pixels: Uint8ClampedArray, wide: number): readonly Bin[] {
  const bins = Array.from({ length: HUES }, (): Bin => ({ of: 0, edge: 0, r: 0, g: 0, b: 0, x: 0, y: 0 }))
  const tall = pixels.length / 4 / wide
  for (let i = 0; i < pixels.length; i += 4) {
    const [r = 0, g = 0, b = 0] = pixels.subarray(i, i + 3)
    const hue = hueOf(r, g, b)
    const bin = hue && bins[hue.bin]
    if (!bin) continue
    const now = { r, g, b, x: (i / 4) % wide, y: Math.floor(i / 4 / wide) }
    const of = hue.vivid ** 2
    bin.of += of
    if (Math.min(now.x, now.y, wide - 1 - now.x, tall - 1 - now.y) < Math.min(wide, tall) * EDGE) bin.edge += of
    for (const key of KEYS) bin[key] += now[key] * of
  }
  return bins
}
const EDGE = 0.1
export interface Colours {
  /** What stands out in it, and what that is in front of; null where that has no colour, or is the same. */
  thing: StandsOut
  behind: StandsOut | null
}
const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0')
const colourOf = ({ r, g, b, of }: Bin) => `#${hex(r / of)}${hex(g / of)}${hex(b / of)}`
/** Where what is behind is looked at: by a corner, for its middle may be what is in front of it. */
const CORNER = { x: 0.14, y: 0.16 }
/**
 * The colours of a picture: of what stands out in it, and of what is behind that. What stands out is what there is more of in it than at its
 * edges, so that a kite is told from its sky. Pure.
 */
export function coloursOf(pixels: Uint8ClampedArray, wide: number): Colours | null {
  const bins = binsOf(pixels, wide)
  const [all, edges] = [bins.reduce((n, { of }) => n + of, 0), bins.reduce((n, { edge }) => n + edge, 0)]
  if (all === 0) return null
  const more = ({ of, edge }: Bin) => of / all - edge / (edges || 1)
  const out = bins.reduce((a, b) => (more(b) > more(a) ? b : a))
  // All of it is of one colour, to its edges: it is that one.
  const thing = more(out) > LITTLE ? out : bins.reduce((a, b) => (b.of > a.of ? b : a))
  const behind = bins.reduce((a, b) => (b.edge > a.edge ? b : a))
  const tall = pixels.length / 4 / wide
  return {
    thing: { color: colourOf(thing), x: thing.x / thing.of / wide, y: thing.y / thing.of / tall },
    behind: behind === thing || behind.edge === 0 ? null : { color: colourOf(behind), ...CORNER },
  }
}
const LITTLE = 0.02
