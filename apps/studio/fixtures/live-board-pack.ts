// What the board puts together for another one to go on from, as it is read: what there is to do, by what one wants to know first, and what each file of the folder is for. The
// page has it so (live-board-papers.ts), and so has its record (live/board-results.mjs), which is why nothing here knows of a page.
import type { PackIs } from './live-board-types.ts'

/** What each file of the folder is for: whoever opens it needn’t find that out. */
const FILES: readonly (readonly [RegExp, string, string])[] = [
  [/^TASK\.md$/u, 'What to build', 'Read this one first'],
  [/^prototype\.html$/u, 'The prototype', 'It opens in any browser'],
  [/^LOOK\.md$/u, 'How it looks', 'Its colours, letters and sizes'],
  [/^flow\.json$/u, 'How it behaves', 'Every state, and what leads to it'],
  [/^states\//u, 'Pictures of it', 'One for each state that was tried'],
  [/^design/u, 'The design', 'The painting it was built from'],
]
export const filesOf = (files: readonly string[]): { name: string; says: string }[] =>
  FILES.flatMap(([is, name, says]) => (files.some((one) => is.test(one)) ? [{ name, says }] : []))
export const FOLDER = 'For Claude Code or Codex'
const LISTS: readonly (readonly [string, (is: PackIs) => readonly string[] | undefined])[] = [
  ['What has to exist at the end', ({ build }) => build],
  ['How to check that it is done', ({ checks }) => checks],
  ['Decided by you', ({ decisions }) => decisions],
  ['Made up so far', ({ simulated }) => simulated],
  ['Still open', ({ open }) => open],
  ['Where to begin', ({ first }) => (first ? [first] : [])],
]
export const listsOf = (is: PackIs): { name: string; items: readonly string[] }[] =>
  LISTS.map(([name, of]) => ({ name, items: of(is) ?? [] })).filter(({ items }) => items.length > 0)
