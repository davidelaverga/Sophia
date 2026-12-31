// What a spec's words are held to, for the code that builds one: it reads nothing by zod nor json-render, which come only where cards are drawn
// (SurfaceHost.tsx, docs/plans/home-lighter.md).

/** The limits the validator reports on, in one place. */
export const LIMITS = {
  sentenceCharacters: 160,
  pills: 2,
  tiles: 2,
  elements: 200,
  /** A PillButton's label, a ScopeLine's project title and state words, a Tile's label and sub, a FocusView's title. */
  pillLabel: 40,
  scopeTitle: 80,
  stateWords: 80,
  tileLabel: 80,
  tileSub: 120,
  focusTitle: 160,
  /** An Aside's words, a person's name in People, and how many People shows by name. */
  asideText: 200,
  personName: 40,
  peopleShown: 4,
  candidateId: 120,
} as const

export const HTML = /<\/?[a-z!?]/i
export const URL_LIKE =
  /(?:^|[\s(<"'“‘«])(?:[a-z][a-z0-9+.-]*:\/\/|\/\/[^\s/]|www\.|(?:javascript|data|vbscript|file|blob|mailto|tel):)/i
/** Whether text would be refused as HTML or as a web address inside a prop (builders neutralise such text first). */
export const looksUnsafe = (text: string): boolean => HTML.test(text) || URL_LIKE.test(text)
