// The model's colours, read from the map's own tokens (../map-tokens.css) so the drawing and the page can't part.
import { STUFFS, type Colour, type Palette, type Stuff } from './solids.ts'

/** `#rgb` or `#rrggbb` as the drawing takes it; null for anything else. */
export function colourOf(hex: string): Colour | null {
  const digits = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(hex.trim())?.[1]
  if (!digits) return null
  const long = digits.length === 3 ? digits.replace(/./g, '$&$&') : digits
  const part = (i: number) => parseInt(long.slice(i, i + 2), 16) / 255
  return [part(0), part(2), part(4)]
}

/** Null when a token is missing, or isn't a colour the drawing can take. */
export function paletteOf(el: Element): Palette | null {
  const style = getComputedStyle(el)
  const read = (name: string) => colourOf(style.getPropertyValue(`--vn-color-map-${name}`))
  const [sophia, you, shade] = [read('sophia'), read('you'), read('shade')]
  const stuffs: Partial<Record<Stuff, { top: Colour; side: Colour }>> = {}
  for (const s of STUFFS) {
    const [top, side] = [read(s), read(`${s}-side`)]
    if (!top || !side) return null
    stuffs[s] = { top, side }
  }
  return sophia && you && shade ? { sophia, you, shade, stuffs: stuffs as Palette['stuffs'] } : null // oxlint-disable-line typescript/no-unsafe-type-assertion
}
