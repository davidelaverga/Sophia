// The foot of a place on one line (docs/plans/call-thread.md): what is at its left, in its middle and at its right. Where they don't fit, what
// is said twice gives way first, a step at a time (`data-folds`, foot-fit.css); and what is in the middle stands in the middle of the
// window wherever the other two leave it that. Pure; Ledge.tsx reads the page and sets it.

export interface Wide {
  stage: number
  /** What the stage keeps free at each side, and what is between one part and the next. */
  side: number
  gap: number
  left: number
  middle: number
  right: number
}

/** How far the middle part goes from the stage's own middle; null where there is no room for all three. */
export function shiftOf({ stage, side, gap, left, middle, right }: Wide): number | null {
  const from = side + (left > 0 ? left + gap : 0)
  const to = stage - side - (right > 0 ? right + gap : 0)
  if (to - from < middle) return null
  const at = Math.min(Math.max(stage / 2 - middle / 2, from), to - middle)
  return at + middle / 2 - stage / 2
}

/** The first of the steps at which it fits, each read as `readAs` lays it; null where it doesn't at any, laid as the last. */
export function firstThatFits(steps: number, readAs: (step: number) => Wide): { step: number; shift: number } | null {
  for (let step = 0; step <= steps; step += 1) {
    const shift = shiftOf(readAs(step))
    if (shift !== null) return { step, shift }
  }
  return null
}
