// How wide each of some days is beside the others (weekend.ts): of many, those that matter are read and the rest are only seen to be full or free. Pure.

/** Of many days, one that matters is so much wider than one that doesn't. */
const WIDER = 2.2
export const MANY = 6

export interface Tracks {
  /** How much of all there is each has, 0…1, and how much there is before it. */
  share: readonly number[]
  before: readonly number[]
}
/** `matters`: by its place, whether something of theirs is on it. With few of them, each does. */
export function tracksOf(many: number, matters: (day: number) => boolean): Tracks {
  const parts = Array.from({ length: many }, (_, i) => (many < MANY || matters(i) ? WIDER : 1))
  const all = parts.reduce((sum, one) => sum + one, 0)
  const share = parts.map((one) => one / all)
  return { share, before: share.map((_, i) => share.slice(0, i).reduce((sum, one) => sum + one, 0)) }
}
/** Which of them is there, so far across, 0…1. */
export function dayAt({ share, before }: Tracks, across: number): number {
  const at = share.findIndex((one, i) => across < (before[i] ?? 0) + one)
  return at < 0 ? share.length - 1 : at
}
/** «Saturday 9» as it is, and as it is where there is no room for that. */
export const shortDay = (name: string): readonly [long: string, short: string, rest: string] => {
  const [word = '', ...rest] = name.split(' ')
  return [word, word.slice(0, 3), rest.join(' ')]
}
