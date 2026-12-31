// Its person is away from the page: it dozes, and wakes as they come back (docs/plans/figure-at-home.md). Pure: the time is given.
import type { Pose } from './alive.ts'

/** Left alone for so long, by day and once it is dark, in milliseconds. */
export const ALONE = { day: 90_000, night: 45_000 } as const
/** How long it takes to nod off, and to wake. */
const TAKES = { off: 2600, wakes: 260 }
/** One breath of it, and what sleep does to how it is. */
const BREATH = 4200
/** Its eyes are shut as they are in a laugh: wholly shut there is nothing left of them to see. */
const SLEEPS = { pitch: 0.2, roll: 0.09, up: 0.008, shut: 0.88 }

/** How much of it is asleep, `dt` later: 0…1. */
export const dozes = (is: number, alone: number, night: boolean, dt: number): number => {
  const off = alone > (night ? ALONE.night : ALONE.day)
  const next = is + (off ? dt / TAKES.off : -dt / TAKES.wakes)
  return Math.max(0, Math.min(1, next))
}

/** How it is with so much of it asleep; and how far it goes up with its breath, in parts of its size. */
export function asleep(pose: Pose, much: number, now: number): { pose: Pose; up: number } {
  if (much === 0) return { pose, up: 0 }
  const breath = Math.sin((now / BREATH) * 2 * Math.PI)
  const soft = much * much * (3 - 2 * much)
  return {
    pose: {
      ...pose,
      yaw: pose.yaw * (1 - soft),
      pitch: pose.pitch * (1 - soft) + (SLEEPS.pitch + 0.02 * breath) * soft,
      roll: pose.roll + SLEEPS.roll * soft,
      blink: Math.max(pose.blink * (1 - soft), SLEEPS.shut * soft),
    },
    up: SLEEPS.up * breath * soft,
  }
}
