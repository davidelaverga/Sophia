// What she is at, as a line of its own on the sheet of what is still to come (live-draft.ts): what stands by her name, said for itself. Pure.

/** What it is called until it has a name of its own: their own words stand beside it already, and aren't said twice. */
export const DRAFTS = {
  plan: 'A plan',
  list: 'A list',
  compare: 'Side by side',
  weather: 'The weather',
  photos: 'How it looks',
  route: 'The way there',
  look_up: 'What I find',
  site: 'The page',
} as const
export type Drafted = keyof typeof DRAFTS
export const isDrafted = (action: string): action is Drafted => action in DRAFTS

/** What is searched for as anyone would say it: without the signs that only a search understands, and no longer than one reads at a glance. */
const FEW = 7
function plainly(asked: string): string {
  const words = asked
    .replaceAll(/\b(?:site|inurl|intitle|filetype):\S+/giu, '')
    .replaceAll(/["“”+]|(?<=\s)-\S+|\bOR\b/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean)
  return words.slice(0, FEW).join(' ')
}
/**
 * What she was at, once she is at the next: «is reading example.org» is then «Read example.org», and «has found Camogli» is «Camogli». What she is at now stands
 * by her name, and isn't said twice. Nothing of what says no more than that she is at it.
 */
export function stepOf(says: string): { is: 'found' | 'goes'; says: string } | null {
  const [, found] = /^has found (.+)$/u.exec(says) ?? []
  if (found) return { is: 'found', says: found }
  const [, read] = /^is reading (.+)$/u.exec(says) ?? []
  if (read) return { is: 'goes', says: `Read ${read}` }
  const asked = plainly(/^is searching for “(.+)”$/u.exec(says)?.[1] ?? '')
  return asked === '' ? null : { is: 'goes', says: `Searched for ${asked}` }
}
