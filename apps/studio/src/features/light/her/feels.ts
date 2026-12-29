// What Sophia feels as things go, for her light to show (orb.ts): each feeling has its colours, all as deep and as bright as one another and some of
// her violet in every one; how she breathes in it; and from where it comes over her. Turquoise is taking in, rose is speaking, warm is making,
// red is something of the person's that was lost, amber what didn't come out, mint what did; with no connection she has no colour. Pure.
import type { Near } from '../../personal/face/told.ts'

/** What she is doing, wherever she is seen. */
export type Mode =
  'rest' | 'listen' | 'think' | 'speak' | 'write' | 'check' | 'wait' | 'stuck' | 'offline' | 'stopped' | 'yours'

export type Feeling =
  | 'calm'
  | 'takesIn'
  | 'thinks'
  | 'speaks'
  | 'makes'
  | 'looksUp'
  | 'asks'
  | 'troubled'
  | 'startled'
  | 'hushed'
  | 'faint'
  | 'gone'
  | 'glad'
export type Rgb = readonly [number, number, number]
/** Of what is deep in her, what she is, what is lit; and what runs through it. */
export type Palette = readonly [deep: Rgb, mid: Rgb, lit: Rgb, runs: Rgb]
/** From where it comes over her: a point of her, and whether it goes out from there, or closes in on it. */
export interface Over {
  x: number
  y: number
  out: boolean
  /** For how long, in seconds. */
  takes: number
}
export interface Felt {
  colors: Palette
  over: Over
  /** One breath, in seconds, and how much of her it is. */
  breath: readonly [seconds: number, deep: number]
}

/* ── Colour: as the eye has it, so that none is louder than another (OKLCH) ── */
const line = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)
const within = (x: number) => Math.max(0, Math.min(1, x))
export function rgb(l: number, c: number, hue: number): Rgb {
  const [a, b] = [c * Math.cos((hue * Math.PI) / 180), c * Math.sin((hue * Math.PI) / 180)]
  const [L, M, S] = [
    (l + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    (l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    (l - 0.0894841775 * a - 1.291485548 * b) ** 3,
  ]
  return [
    within(line(within(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S))),
    within(line(within(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S))),
    within(line(within(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S))),
  ]
}
interface Hues {
  is: number
  runs: number
  /** How much colour, and how much light, of the most she has; and how much of it what runs through her has. */
  full?: number
  light?: number
  soft?: number
}
const palette = ({ is, runs, full = 1, light = 0, soft = 1 }: Hues): Palette => [
  rgb(0.38 + light, 0.17 * full, is),
  rgb(0.56 + light, 0.185 * full, is),
  rgb(0.79 + light, 0.1 * full, is),
  rgb(0.81 + light, 0.12 * full * soft, runs),
]

const [HEART, BELOW, ABOVE] = [
  { x: 0, y: 0 },
  { x: 0, y: -1 },
  { x: 0.3, y: 0.9 },
]
const felt = (hues: Hues, over: Over, breath: Felt['breath']): Felt => ({ colors: palette(hues), over, breath })
const VIOLET = 287

/* What runs through her is near what she is, on the wheel of colours: a veil in the glass, and never a stain on it. */
export const FELT: Readonly<Record<Feeling, Felt>> = {
  calm: felt({ is: VIOLET, runs: 312 }, { ...HEART, out: true, takes: 1.5 }, [6.4, 0.012]),
  // Turquoise, from the person, who is below her.
  takesIn: felt({ is: 276, runs: 196, light: -0.025 }, { ...BELOW, out: true, takes: 1.1 }, [5.2, 0.014]),
  thinks: felt({ is: 258, runs: 278, light: -0.03 }, { ...ABOVE, out: true, takes: 1.3 }, [7.2, 0.01]),
  speaks: felt({ is: 303, runs: 352, light: -0.01 }, { ...HEART, out: true, takes: 0.9 }, [4.8, 0.008]),
  // Warm, as by a lamp.
  makes: felt({ is: 325, runs: 40, full: 0.97, soft: 0.95 }, { ...HEART, out: true, takes: 1.2 }, [5.6, 0.01]),
  looksUp: felt({ is: 244, runs: 188 }, { ...ABOVE, out: true, takes: 1.1 }, [5.6, 0.01]),
  asks: felt({ is: 297, runs: 2, light: 0.045 }, { ...BELOW, out: true, takes: 1.2 }, [5.6, 0.016]),
  troubled: felt({ is: 322, runs: 42, full: 0.5, light: -0.03 }, { ...ABOVE, out: true, takes: 1.4 }, [7.6, 0.008]),
  startled: felt({ is: 14, runs: 345 }, { ...BELOW, out: true, takes: 0.75 }, [3.8, 0.02]),
  hushed: felt({ is: 300, runs: 325, full: 0.4, light: 0.03 }, { ...BELOW, out: true, takes: 1 }, [6.8, 0.008]),
  faint: felt({ is: 258, runs: 230, full: 0.4 }, { ...ABOVE, out: false, takes: 0.9 }, [6.8, 0.008]),
  // It leaves her from the edge in, and comes back from the heart out.
  gone: felt({ is: VIOLET, runs: VIOLET, full: 0.09 }, { ...HEART, out: false, takes: 1.6 }, [8.6, 0.006]),
  // Mint, out of the turquoise she takes in with.
  glad: felt({ is: 214, runs: 172 }, { ...HEART, out: true, takes: 0.7 }, [5, 0.014]),
}

const BY_MODE: Readonly<Record<Mode, Feeling>> = {
  rest: 'calm',
  listen: 'takesIn',
  think: 'thinks',
  speak: 'speaks',
  write: 'makes',
  check: 'looksUp',
  wait: 'asks',
  stuck: 'troubled',
  offline: 'gone',
  stopped: 'calm',
  yours: 'startled',
}
/** What she works at meanwhile, whatever else she does. */
export type Runs = 'thinks' | 'looksUp' | 'makes' | null
/** What she does besides working: only then is the work told by a colour of its own, that runs through hers. */
const BESIDES: ReadonlySet<Feeling> = new Set<Feeling>(['takesIn', 'speaks', 'asks', 'hushed', 'glad'])
/** So much of what she is goes over to it. */
const SOME = 0.4
export function colorsOf(feeling: Feeling, runs: Runs): Palette {
  const { colors } = FELT[feeling]
  if (runs === null || !BESIDES.has(feeling)) return colors
  const [deep, mid, lit] = colors
  const [, its, , through] = FELT[runs].colors
  const some = (at: 0 | 1 | 2) => mid[at] + (its[at] - mid[at]) * SOME
  return [deep, [some(0), some(1), some(2)], lit, through]
}
/** What goes on is felt; and before that, that she isn't reached, or isn't heard. */
export function feelingOf(mode: Mode, near: Near, muted: boolean, runs: Runs = null): Feeling {
  if (near === 'far') return 'gone'
  if (near === 'weak') return 'faint'
  if (muted && (mode === 'rest' || mode === 'listen')) return 'hushed'
  const is = BY_MODE[mode]
  // She works though nothing else goes on: that is what is seen.
  return is === 'calm' && runs !== null ? runs : is
}

/* ── What it does to her, once: how she stands, and how that goes back to rest ── */
export type Gesture = 'startles' | 'sinks' | 'lifts' | 'leaves' | 'returns' | 'takes' | 'blooms'
/** Which change of what she feels is seen as one. */
export function gestureOf(was: Feeling, is: Feeling): Gesture | null {
  if (was === is) return null
  if (is === 'startled') return 'startles'
  if (is === 'gone') return 'leaves'
  if (was === 'gone') return 'returns'
  if (is === 'troubled') return 'sinks'
  if (was === 'troubled' || was === 'startled') return 'lifts'
  return is === 'glad' ? 'blooms' : null
}
