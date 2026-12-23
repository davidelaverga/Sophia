// What some words are about, by the words themselves: for whatever the app has of it to come forward as something is written to
// Sophia (features/home/moment.ts), or said in the room (features/map/set/knows.ts). No model is asked, and nothing is sent. Pure.
/** Said so often that it tells nothing of what it is about. */
const COMMON = new Set(
  'about after also and any are ask been begin best better but can come comes could day days did does done first for from get give goes going good great had has have her him his how into its just know last let long look make many more most much need new next not now okay only one our out say she should some tell than that the their them then there they thing things think this time today tomorrow was week were what when where which while who why will with would you your'.split(
    ' ',
  ),
)
const LEAST = 3
/** From this many letters on, a word is the same one with a letter or two more: invoice, invoices. */
const STEM = 5

const wordsOf = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/** The words of it that say what it is about. */
export const topicsOf = (text: string): readonly string[] =>
  [...new Set(wordsOf(text))].filter((w) => w.length >= LEAST && !COMMON.has(w))

/** How many of those words are in this. */
export function aboutIt(topics: readonly string[], text: string): number {
  const all = wordsOf(text)
  return topics.filter((t) => all.some((w) => w.startsWith(t) || (w.length >= STEM && t.startsWith(w)))).length
}
