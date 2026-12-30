// Where the sun is by the hour (docs/plans/room-alive.md): what it lights in the room goes on through the day as it does. The room's light is worked out
// beforehand (solid.ts), once with the sun as it is at noon and once each for early and late; at any other hour it is between the two nearest. Pure.

export type Low = 'early' | 'late'
export interface Sun {
  /** Which of the two it is on its way from, or to; and how much of that there is, 0…1. */
  by: Low
  much: number
}

/** From when on it is noon's, and until when; and at which hours it is all of either. */
const DAY = { early: 7.5, noon: 12, late: 17 }
const within = (n: number) => Math.min(1, Math.max(0, n))

export const sunAt = (hour: number): Sun =>
  hour < DAY.noon
    ? { by: 'early', much: within((DAY.noon - hour) / (DAY.noon - DAY.early)) }
    : { by: 'late', much: within((hour - DAY.noon) / (DAY.late - DAY.noon)) }

export const sunNow = (now = new Date()): Sun => sunAt(now.getHours() + now.getMinutes() / 60)

/** So little of it nobody tells from noon: it isn't asked for. */
export const LEAST = 0.04
