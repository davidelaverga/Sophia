// The model's colours, read from the map's own tokens (../map-tokens.css) so the drawing and the page can't part.
import { ROOM, STUFFS, type Colour, type Palette, type Room, type Stuff } from './solids.ts'

/** `#rgb` or `#rrggbb` as the drawing takes it; null for anything else. */
export function colourOf(hex: string): Colour | null {
  const digits = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(hex.trim())?.[1]
  if (!digits) return null
  const long = digits.length === 3 ? digits.replace(/./g, '$&$&') : digits
  const part = (i: number) => parseInt(long.slice(i, i + 2), 16) / 255
  return [part(0), part(2), part(4)]
}

type Read = (name: string) => Colour | null

function roomOf(read: Read, when: 'day' | 'night' | 'dark'): Room | null {
  const parts = ROOM.map((part) => [part, read(`${when}-${part}`)] as const)
  return parts.every(([, c]) => c !== null) ? (Object.fromEntries(parts) as Room) : null // oxlint-disable-line typescript/no-unsafe-type-assertion
}

/** Null when a token is missing, or isn't a colour the drawing can take. */
export function paletteOf(el: Element): Palette | null {
  const style = getComputedStyle(el)
  const read: Read = (name) => colourOf(style.getPropertyValue(`--vn-color-map-${name}`))
  const [sophia, you, shade] = [read('sophia'), read('you'), read('shade')]
  const stuffs: Partial<Record<Stuff, { top: Colour; side: Colour }>> = {}
  for (const s of STUFFS) {
    const [top, side] = [read(s), read(`${s}-side`)]
    if (!top || !side) return null
    stuffs[s] = { top, side }
  }
  const [day, night, dark] = [roomOf(read, 'day'), roomOf(read, 'night'), roomOf(read, 'dark')]
  if (!sophia || !you || !shade || !day || !night || !dark) return null
  return { sophia, you, shade, room: { day, night, dark }, stuffs: stuffs as Palette['stuffs'] } // oxlint-disable-line typescript/no-unsafe-type-assertion
}
