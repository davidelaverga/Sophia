// Which of the things there are she names just now, on a sheet she made (fixtures/live-hand.ts) or in a project (next/room): as she says it, her light goes there. Pure.

/** Said of anything: they name nothing by themselves. */
const COMMON = new Set(
  'about after again before being could doing every everything first going great happy hours leave maybe minutes nearly nothing other place project ready really report reports right shall should something still tasks thank thanks their there these thing things think those three today together until waiting welcome where which while would yours'.split(
    ' ',
  ),
)
/** With no signs and no capitals, as it is heard. */
export const plain = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll(/[’']s\b|[’']/gu, '')
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const LONG = 5
const tellingOf = (name: string): readonly string[] =>
  plain(name)
    .split(' ')
    .filter((word) => word.length >= LONG && !COMMON.has(word))

/** So many of the last words count as what she says now. */
const NOW = 7
/** So much of its name was said that it can only be that one: two words of its own, or all of it where it has fewer. */
const LATELY = 12
export function isSurely(spoken: string, name: string): boolean {
  const tail = plain(spoken).split(' ').slice(-LATELY)
  const telling = tellingOf(name)
  if (telling.length < 2) return ` ${tail.join(' ')} `.includes(` ${plain(name)} `)
  return telling.filter((word) => tail.includes(word)).length > 1
}
/**
 * The place of the one she names last among those names, or null. Said by its whole name it is that one; by a word of it only where no other has that word.
 */
export function named(spoken: string, names: readonly string[]): number | null {
  const tail = ` ${plain(spoken).split(' ').slice(-NOW).join(' ')} `
  const words = names.map(tellingOf)
  const isOwn = (word: string) => words.filter((all) => all.includes(word)).length === 1
  let best: { nth: number; at: number } | null = null
  const takes = (nth: number, at: number) => {
    if (at >= 0 && (best === null || at > best.at)) best = { nth, at }
  }
  for (const [nth, name] of names.entries()) {
    const whole = plain(name)
    if (whole.length > 2) takes(nth, tail.lastIndexOf(` ${whole} `) < 0 ? -1 : tail.lastIndexOf(whole) + whole.length)
    for (const word of words[nth] ?? []) {
      const at = tail.lastIndexOf(` ${word} `)
      if (at >= 0 && isOwn(word)) takes(nth, at + word.length)
    }
  }
  return (best as { nth: number } | null)?.nth ?? null
}
