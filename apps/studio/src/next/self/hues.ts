// The colours of an artifact, from a small picture of it alone (sees.ts): what stands out in it, and what else there is. Nobody has to say them. They are
// kept as the eye tells them apart (OKLab: how light, how red, how yellow), so that going from one to another is as even as it looks. Pure.

/** A colour without how light it is: how far to red or green, and to yellow or blue. That is for the page to say. */
export interface Hue {
  a: number
  b: number
}
export interface Hues {
  /** Over the page, and at its foot. */
  up: Hue
  low: Hue
  /** How coloured it is altogether, 0…1. */
  much: number
}
export type Rgb = readonly [number, number, number]

/* ── As the eye has it ── */
const line = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
const curve = (x: number) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)
export function labOf(r: number, g: number, b: number): Hue & { l: number } {
  const [x, y, z] = [line(r / 255), line(g / 255), line(b / 255)]
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z)
  const m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z)
  const s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z)
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}
function rgbOf(light: number, a: number, b: number): Rgb {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3
  const of = (x: number) => Math.round(255 * Math.max(0, Math.min(1, curve(Math.max(0, x)))))
  return [
    of(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    of(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    of(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}
const vividOf = ({ a, b }: Hue) => Math.hypot(a, b)
export const apart = (one: Hue, other: Hue): number => Math.hypot(one.a - other.a, one.b - other.b)

/* ── What there is in the picture ── */
/** Red and the brown of wood are near one another round the wheel, and aren’t one. */
const PLACES = 36
/** Paler than this it is white, or grey; and darker than this, black. */
const PALE = 0.006
const DARK = 0.2
/** Of less than this, it has no colour: a dot of it isn't what one sees. */
const NONE = 0.0018
/** So much of the way in from each side is its edge: what is all along it is what the rest stands on. */
const EDGE = 0.12
const GROUND = 0.6
/** Nearer than this round the wheel, two are the same one. */
const NEAR = 2
/** At least so much of all its colour is of a second one; and less than that, where there were two already: it isn't there and gone. */
const SECOND = 0.05
const STILL = 0.025
/** So much further down than the other, it is at the foot of the page. */
const UNDER = 0.12
/** Otherwise the cooler one is over the warmer, as a sky is over the ground: never by how much there is of each, for that may turn at any look. */
const warmthOf = ({ a, b }: Hue) => b + a / 2

interface Place extends Hue {
  /** How much there is of it, and at the edges; and how far down it is. */
  of: number
  edge: number
  y: number
}
const KEYS = ['a', 'b', 'of', 'edge', 'y'] as const
const nothing = (): Place => ({ a: 0, b: 0, of: 0, edge: 0, y: 0 })
const placeOf = ({ a, b }: Hue) => (Math.round((Math.atan2(b, a) / (2 * Math.PI)) * PLACES) + PLACES) % PLACES

/** What is seen of it, and of that how much is of each colour. */
interface Found {
  places: readonly Place[]
  seen: number
  much: number
}
function placesOf(pixels: Uint8ClampedArray, wide: number): Found {
  const places = Array.from({ length: PLACES }, nothing)
  const tall = pixels.length / 4 / wide
  let [seen, vivid] = [0, 0]
  for (let i = 0; i < pixels.length; i += 4) {
    if ((pixels[i + 3] ?? 0) < 128) continue
    seen += 1
    const is = labOf(pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0)
    const of = vividOf(is)
    if (of < PALE || is.l < DARK) continue
    vivid += of
    const place = places[placeOf(is)] ?? nothing()
    const [x, y] = [((i / 4) % wide) / wide, Math.floor(i / 4 / wide) / tall]
    const isEdge = Math.min(x, y, 1 - x, 1 - y) < EDGE
    const now: Place = { a: is.a, b: is.b, of: 1, edge: Number(isEdge), y }
    for (const key of KEYS) place[key] += now[key] * of
  }
  return { places, seen: seen / (pixels.length / 4), much: seen === 0 ? 0 : vivid / seen }
}
const between = (a: number, b: number) => Math.min((a - b + PLACES) % PLACES, (b - a + PLACES) % PLACES)
/** A colour is rarely all in one place of the wheel: with its neighbours it is one. */
function gathered(places: readonly Place[], takes: (at: number) => boolean): Place {
  const all = nothing()
  for (const [i, place] of places.entries()) if (takes(i)) for (const key of KEYS) all[key] += place[key]
  return all
}
const meanOf = ({ a, b, of }: Place): Hue => ({ a: a / of, b: b / of })

/** `unseen`: nothing of it could be looked at, which says nothing of its colours. `null`: it was, and it has none. */
export type Seen = Hues | null | 'unseen'
/** The two there are most of in it, but for what it only stands on; the same artifact always has the page in the same way. */
export function huesOf(pixels: Uint8ClampedArray, wide: number, hadTwo = false): Seen {
  const { places, seen, much } = placesOf(pixels, wide)
  if (seen < 0.02) return 'unseen'
  if (much < NONE) return null
  const whole = gathered(places, () => true)
  const stands = ({ of, edge }: Place) => of / whole.of - (GROUND * edge) / (whole.edge || 1)
  const best = (but: number | null) =>
    places
      .map((_, at) => {
        const isOther = (i: number) => but === null || between(i, but) >= NEAR
        return { at, place: gathered(places, (i) => between(i, at) < NEAR && isOther(i)) }
      })
      .filter(({ place }) => place.of > whole.of * (hadTwo ? STILL : SECOND))
      .toSorted((a, b) => stands(b.place) - stands(a.place))[0]
  const first = best(null)
  if (!first) return null
  const second = best(first.at)
  const [one, all] = [meanOf(first.place), { much: Math.min(1, (much / 0.09) ** 0.36) }]
  // All of it is one colour: at its foot there is less of it.
  if (!second) return { ...all, up: one, low: { a: one.a * 0.6, b: one.b * 0.6 } }
  const other = meanOf(second.place)
  const under = first.place.y / first.place.of - second.place.y / second.place.of
  const isUnder = Math.abs(under) > UNDER ? under > 0 : warmthOf(one) > warmthOf(other)
  return isUnder ? { ...all, up: other, low: one } : { ...all, up: one, low: other }
}

/**
 * As the page has it. How light it is never depends on the artifact, black or neon as that may be: what is written on the page is read as well
 * over any of them. By day it is as light as that, and at night as deep.
 */
const SHOWN = {
  day: { light: 0.78, least: 0.035, most: 0.095 },
  night: { light: 0.46, least: 0.035, most: 0.1 },
} as const
export function shown(hue: Hue, isNight = false): Rgb {
  const { light, least, most } = SHOWN[isNight ? 'night' : 'day']
  const vivid = vividOf(hue)
  // Between two colours there is a moment of none: it isn't made one.
  const k = vivid < 0.004 ? 0 : Math.min(most, Math.max(Math.min(least, vivid * 4), vivid)) / vivid
  return rgbOf(light, hue.a * k, hue.b * k)
}
export const css = (colour: Rgb): string => `rgb(${colour.join(' ')})`
