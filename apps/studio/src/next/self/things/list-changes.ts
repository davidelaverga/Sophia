// What is another between a list as it was and as it is now, line by line: which went, which came, and which only says something else. So a line that stays is the
// same one, and nothing of the list has to be made anew (list.ts). Pure.

const plain = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
/** Too short to tell anything by: «of», «for», «and». */
const TELLS = 4
/** So much of what both say has to be the same, for one to be the other said anew. */
const ALIKE = 0.3
/** One of many and many of it are the same thing: «towels», «towel». */
const wordsOf = (text: string): readonly string[] =>
  plain(text)
    .split(' ')
    .filter(({ length }) => length >= TELLS)
    .map((word) => word.replace(/s$/u, ''))
function alike(a: string, b: string): number {
  const [one, other] = [wordsOf(a), wordsOf(b)]
  const same = one.filter((word) => other.includes(word)).length
  return same / Math.max(1, one.length, other.length)
}

export interface Changes {
  /** For each line there is now, which of those before it is; null for one that is new. */
  from: readonly (number | null)[]
  /** Those before that are no more. */
  gone: readonly number[]
}
export function changesOf(was: readonly string[], is: readonly string[]): Changes {
  const left = new Set(was.keys())
  const takes = (nth: number | undefined): number | null => {
    if (nth === undefined) return null
    left.delete(nth)
    return nth
  }
  const same = is.map((text) => takes([...left].find((nth) => plain(was[nth] ?? '') === plain(text))))
  const from = same.map((nth, i) => {
    if (nth !== null) return nth
    const near = [...left]
      .map((at) => ({ at, how: alike(was[at] ?? '', is[i] ?? '') }))
      .filter(({ how }) => how >= ALIKE)
      .toSorted((a, b) => b.how - a.how)
    return takes(near[0]?.at)
  })
  return { from, gone: [...left] }
}
