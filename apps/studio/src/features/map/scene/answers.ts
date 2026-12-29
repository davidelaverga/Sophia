// How her light takes what is asked of the server (docs/plans/always-known.md): while something is on its way she breathes a little faster; it
// got there, and she is glad of it, once; it was lost, and there is less of her for a moment. Pure: how much larger she is and how much she gives.
/** `gone`: she can't be reached, for as long as that is so. */
export type Answers = 'works' | 'done' | 'lost' | 'gone'
export interface Answer {
  is: Answers
  /** Since when, by the page's own clock. */
  at: number
}

export const LASTS: Readonly<Record<Answers, number>> = { works: Infinity, done: 900, lost: 1900, gone: Infinity }
/** And for so long it is another in every frame: gone, she stays so, and there is nothing more to draw. */
export const MOVES: Readonly<Record<Answers, number>> = { ...LASTS, gone: 1300 }
const QUICK = 1150
const COMES = 260
const LEAVES = 1200

/** 1 where nothing is asked. */
export function moodOf(answer: Answer | null, now: number): { size: number; gives: number } {
  const t = answer ? now - answer.at : Infinity
  if (!answer || t > LASTS[answer.is]) return { size: 1, gives: 1 }
  // What she gave the room goes out with her.
  if (answer.is === 'gone') return { size: 1, gives: 1 - 0.9 * Math.min(1, t / LEAVES) }
  if (answer.is === 'works') {
    const wave = Math.sin((t / QUICK) * 2 * Math.PI) * Math.min(1, t / COMES)
    return { size: 1 + 0.045 * wave, gives: 1 + 0.3 * Math.max(0, wave) }
  }
  const u = t / LASTS[answer.is]
  if (answer.is === 'done') {
    const jump = Math.sin(u * 3 * Math.PI) * (1 - u) ** 2
    return { size: 1 + 0.16 * jump, gives: 1 + 0.9 * (1 - u) ** 2 }
  }
  // Down at once, and slowly back.
  const less = Math.min(1, t / 160) * (1 - u) ** 1.5
  return { size: 1 - 0.1 * less, gives: 1 - 0.75 * less }
}
