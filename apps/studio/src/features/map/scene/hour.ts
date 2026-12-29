// The light in the model is that of the person's own hour (docs/plans/project-map.md): low and warm early, high at noon,
// low again as the day ends, and after it the pieces under way are the brightest things there. It always comes over the left
// shoulder, so what stands up reads the same all day, and it never falls so far that a word on the clay is hard to read.
import type { Colour } from './solids.ts'

export interface Hour {
  /** The way to the window. */
  sun: Colour
  /** What the window gives, and what the rest of the room does. */
  window: Colour
  sky: Colour
  /** How much more the lit pieces tell than at noon. */
  lamps: number
  /** How far the table around the model has gone into the evening, 0…1. */
  evening: number
}

interface Key {
  at: number
  /** Turned from the left towards the far side, and up, in degrees. */
  turn: number
  up: number
  window: Colour
  sky: Colour
  lamps: number
  evening: number
}

const NIGHT = { window: [0.45, 0.41, 0.42], sky: [0.48, 0.47, 0.59], lamps: 1.5, evening: 1 } as const
const KEYS: readonly Key[] = [
  { at: 0, turn: 40, up: 50, ...NIGHT },
  { at: 5.5, turn: 14, up: 34, ...NIGHT },
  { at: 7.5, turn: 18, up: 33, window: [0.9, 0.72, 0.56], sky: [0.44, 0.46, 0.55], lamps: 1.15, evening: 0.2 },
  { at: 10, turn: 32, up: 41, window: [0.83, 0.75, 0.65], sky: [0.46, 0.47, 0.55], lamps: 1, evening: 0 },
  { at: 13, turn: 40, up: 45, window: [0.8, 0.745, 0.66], sky: [0.46, 0.47, 0.55], lamps: 1, evening: 0 },
  { at: 16.5, turn: 52, up: 38, window: [0.88, 0.74, 0.58], sky: [0.45, 0.46, 0.55], lamps: 1.05, evening: 0.1 },
  { at: 18.5, turn: 60, up: 31, window: [0.86, 0.63, 0.52], sky: [0.44, 0.43, 0.55], lamps: 1.3, evening: 0.6 },
  { at: 20.5, turn: 50, up: 44, ...NIGHT },
  { at: 24, turn: 40, up: 50, ...NIGHT },
]

const between = (a: number, b: number, u: number) => a + (b - a) * u
const mixed = (a: Colour, b: Colour, u: number): Colour => [
  between(a[0], b[0], u),
  between(a[1], b[1], u),
  between(a[2], b[2], u),
]

/** Once it is night (app/night.ts) the day is gone from it: what comes in is the moon's, and what is lit from inside tells far more. */
const DARK = { window: [0.4, 0.42, 0.56], sky: [0.34, 0.35, 0.46], lamps: 2.1 } as const
/** By day at any hour it isn't: the light of ten in the morning. */
const LIGHT = 10

/** The light at an hour of the day, 0…24. */
export function hourOf(hour: number): Hour {
  const at = ((hour % 24) + 24) % 24
  const i = KEYS.findIndex((k) => k.at > at)
  const [from, to] = [KEYS[i - 1], KEYS[i]]
  if (!from || !to) throw new Error('No such hour')
  const u = (at - from.at) / (to.at - from.at)
  const [turn, up] = [between(from.turn, to.turn, u), between(from.up, to.up, u)].map((d) => (d * Math.PI) / 180)
  const sun: Colour = [
    -Math.cos(up ?? 0) * Math.cos(turn ?? 0),
    -Math.cos(up ?? 0) * Math.sin(turn ?? 0),
    Math.sin(up ?? 0),
  ]
  // A low window gives a flat top less: what it gives is weighed so that the clay stays as light as it was meant to be.
  const [r, g, b] = mixed(from.window, to.window, u)
  const more = 0.71 / sun[2]
  return {
    sun,
    window: [r * more, g * more, b * more],
    sky: mixed(from.sky, to.sky, u),
    lamps: between(from.lamps, to.lamps, u),
    evening: between(from.evening, to.evening, u),
  }
}

export const hourNow = (now = new Date()): Hour => hourOf(now.getHours() + now.getMinutes() / 60)

/** The light as it is by day and as it is at night, whatever the hour: `night` is how far into that it is, 0…1. The way it comes from stays. */
export function lightAt(night: number, now = new Date()): Hour {
  const is = hourNow(now)
  const day = is.evening < 1 ? is : hourOf(LIGHT)
  return {
    sun: is.sun,
    window: mixed(day.window, DARK.window, night),
    sky: mixed(day.sky, DARK.sky, night),
    lamps: between(day.lamps, DARK.lamps, night),
    evening: between(day.evening, 1, night),
  }
}
