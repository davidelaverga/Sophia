// Her light's shape from its springs (docs/plans/light-room-paper.md): how large and how strong it is now, as the
// shader draws it on the dark page, and as the paper halo reads it. Pure, and imports nothing, so the shader, the
// engine and the paper halo share one set of numbers.

/**
 * While work runs she stays lit, a little narrower and three quarters as strong, with a touch of ember: busy, never out
 * (informe-25 X2: at 0.6 of her size and 0.3 of her energy the room read her as off).
 */
export const WORK = { size: 0.9, energy: 0.75, ember: 0.35 } as const

interface Shaping {
  work: number
  think: number
  speak: number
  amp: number
  swell: number
  ignite: number
}

/** How large and how strong her light is now (shader.ts's size and energy), without the page's own intensity. */
export function shapeOf(s: Shaping): { size: number; strength: number } {
  const size = (1 - (1 - WORK.size) * s.work) * (1 + 0.24 * s.amp * s.speak) * (1 + 0.16 * s.swell) * s.ignite
  const strength =
    (1 - (1 - WORK.energy) * s.work) * (1 - 0.22 * s.think) * (1 + 0.4 * s.amp * s.speak + 0.55 * s.swell)
  return { size, strength }
}

/**
 * Her breath, as the shader draws it (shader.ts): at rest a faint one, 3.5 % every 7.4 s; while a guest waits at the
 * door, a deeper and slower one, 9 % every 9 s (guest-light-opens.md), the faint one handed over to it as `wait` rises.
 * Under less motion the shader holds its clock, so neither moves.
 */
export const BREATH = { rest: { depth: 0.035, rate: 0.85 }, wait: { depth: 0.09, rate: 0.7 } } as const

/** Her size from her breath at `t` seconds: `listen` (rest reads as listening) and `wait`, each 0…1. */
export function breathOf(t: number, listen: number, wait: number): number {
  const rest = BREATH.rest.depth * Math.sin(t * BREATH.rest.rate) * listen * (1 - wait)
  return 1 + rest + BREATH.wait.depth * Math.sin(t * BREATH.wait.rate) * wait
}

/**
 * Her light's own tail while a guest waits (guest-light-opens.md): a haze of her air that comes in past 1.2 radii (the
 * words under her keep their ground), is fullest at 2 and falls off over 1.6 radii from there, so the void fills toward
 * the screen's edge and still darkens into the corners. It rises and falls with `wait`.
 */
export const TAIL = { reach: 1.6, from: 1.2, to: 2.0, strength: 0.22 } as const

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return k * k * (3 - 2 * k)
}

/** The tail's light at `r` radii from her centre (before her energy and colour), `wait` 0…1. */
export function tailOf(r: number, wait: number): number {
  return Math.exp(-r / TAIL.reach) * smooth(TAIL.from, TAIL.to, r) * TAIL.strength * wait
}

const px = (v: number) => `${String(Math.round(v))}px`
const k = (v: number) => String(Math.round(v * 100) / 100)

/** Where she is, her direction and how far she leans: what the paper orb reads beside her shape. */
interface Placing {
  x: number
  y: number
  radius: number
  dirX: number
  dirY: number
  lean: number
}

/**
 * The paper orb's properties (theme.css; docs/plans/paper-orb.md): where she is and her radius in the light's box, how
 * large and how strong she is now (never stronger than her own ink), and whom she attends to, her direction times how
 * far she leans.
 */
export function paperHalo(f: Shaping & Placing): Record<string, string> {
  const { size, strength } = shapeOf(f)
  return {
    '--lx': px(f.x),
    '--ly': px(f.y),
    '--lr': px(f.radius),
    '--ls': k(size),
    '--le': k(Math.min(1, strength)),
    '--ldx': k(f.dirX * f.lean),
    '--ldy': k(f.dirY * f.lean),
  }
}
