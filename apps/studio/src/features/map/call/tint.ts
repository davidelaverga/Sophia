// What colour a shared screen is, for the room to be lit by it (docs/plans/room-alive.md). Pure: its picture is given very small, as a canvas has it.

/** Its colour, as light as it can be, and how much of a colour it is: 0 for a page of text, 1 for one that is all of a colour. */
export type Tint = readonly [red: number, green: number, blue: number, much: number]
export const NO_TINT: Tint = [1, 1, 1, 0]

/** A page is mostly white, and what is on it is seen by its colour: that counts for more than what has none. */
const PLAIN = 0.12
/** From so much of it on it is all of that colour. */
const WHOLE = 0.55

export function tintOf(dots: ArrayLike<number>): Tint {
  const sum = [0, 0, 0]
  let all = 0
  for (let i = 0; i + 3 < dots.length; i += 4) {
    const own = [dots[i] ?? 0, dots[i + 1] ?? 0, dots[i + 2] ?? 0]
    const [most, least] = [Math.max(...own), Math.min(...own)]
    // What is all but black gives no light, whatever its colour.
    const weighs = (PLAIN + (most - least) / 255) * (most / 255)
    own.forEach((n, c) => (sum[c] = (sum[c] ?? 0) + n * weighs))
    all += weighs
  }
  const most = Math.max(...sum)
  if (all === 0 || most === 0) return NO_TINT
  const [red = 1, green = 1, blue = 1] = sum.map((n) => n / most)
  const much = Math.min(1, (1 - Math.min(red, green, blue)) / WHOLE)
  return [red, green, blue, much]
}

/** Whether it is another: a cursor that moves on it, or a line that is typed, isn't. */
export const isOther = (a: Tint, b: Tint): boolean => a.some((n, i) => Math.abs(n - (b[i] ?? 0)) > 0.05)
