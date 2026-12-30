// The ScopeLine's words (contract 04 section 2, design 02 section 6): who can see the card, its state, when it is due.
// Pure, so a node test holds them; the component only renders.

export type Scope =
  { readonly kind: 'private' } | { readonly kind: 'project'; readonly title: string; readonly sharedWith: number }
export interface StateFacts {
  readonly tone: 'ok' | 'wait' | 'stop'
  readonly words: string
}

const people = (count: number): string => (count === 1 ? '1 person' : `${count} people`)

/** "private to you", or "Finch · 3 people"; a project nobody else is in yet says so. */
export function scopeWords(scope: Scope): string {
  if (scope.kind === 'private') return 'private to you'
  return scope.sharedWith === 0 ? `${scope.title} · just you` : `${scope.title} · ${people(scope.sharedWith)}`
}

/** The scope read aloud: the card's reach, not only its place. */
export function scopeLabel(scope: Scope): string {
  return scope.kind === 'private' ? 'Only you can see this' : `Seen in ${scopeWords(scope)}`
}

/** The state's words, or null when the card has none; the state is a word first and a colour second. */
export const stateWords = (state: StateFacts | null): string | null => (state ? state.words : null)

/** The time word, or null. */
export const dueWords = (due: string | null): string | null => (due === null || due === '' ? null : due)
