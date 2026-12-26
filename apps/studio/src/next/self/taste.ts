// How the person likes what Sophia makes for them (docs/plans/personal-face-to-face.md, «Their taste»): on what paper, in what letters. It is where she
// starts from, and never a rule: each thing can be another way, and that is of that thing alone. She adds nothing to it by herself, each part
// of it says where it comes from, and any of it can be forgotten. Pure.
export type PaperOf = 'white' | 'peach' | 'mint' | 'sky' | 'night'
export type Letters = 'plain' | 'book'
/** The paper it is seen on, among what is put away. */
export const TASTE = 'taste'
/** How one thing is seen. */
export interface Look {
  paper: PaperOf
  letters: Letters
}
interface Known<Is> {
  is: Is
  /** In the words it is told by: «You chose it for the letter». */
  from: string
}
/** What is known of it so far, each by itself. */
export type Taste = { readonly [part in keyof Look]: Known<Look[part]> | null }

export const UNKNOWN: Taste = { paper: null, letters: null }
/** What is made where nothing is known. */
export const PLAIN: Look = { paper: 'white', letters: 'plain' }
export const PAPERS: Readonly<Record<PaperOf, string>> = {
  white: 'White',
  peach: 'Peach',
  mint: 'Mint',
  sky: 'Sky',
  night: 'Night',
}
export const LETTERS: Readonly<Record<Letters, string>> = { plain: 'Plain', book: 'Like a book' }

/** Where she starts from: what is known, and what is plain for the rest. */
export const lookOf = (taste: Taste | null): Look => ({
  paper: taste?.paper?.is ?? PLAIN.paper,
  letters: taste?.letters?.is ?? PLAIN.letters,
})
export const knows = (taste: Taste | null): boolean => taste !== null && (taste.paper ?? taste.letters) !== null
export const isSame = (a: Look, b: Look): boolean => a.paper === b.paper && a.letters === b.letters
/** What was chosen is where she starts from now; what was known already, and is the same, keeps where it came from. */
export function learns(taste: Taste, look: Look, from: string): Taste {
  const { paper, letters } = taste
  return {
    paper: paper?.is === look.paper ? paper : { is: look.paper, from },
    letters: letters?.is === look.letters ? letters : { is: look.letters, from },
  }
}
export const forgets = (taste: Taste, part: keyof Look): Taste => ({ ...taste, [part]: null })

/** The page takes a little of the paper that is open on it, and less than of a picture's hour: it is there to be read on. */
const SOME = 0.4
export const TONES: Readonly<Record<PaperOf, { up: string; low: string; much: number } | null>> = {
  white: null,
  peach: { up: '#f3cdb4', low: '#f8e6d9', much: SOME },
  mint: { up: '#b9dcc8', low: '#e0efe6', much: SOME },
  sky: { up: '#b7cdee', low: '#dfe9f8', much: SOME },
  night: { up: '#6f6c8e', low: '#b8b5cf', much: SOME },
}
