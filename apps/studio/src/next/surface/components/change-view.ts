// The ChangeList's words and order: what changed, from component up to page (design 02 section 5.4). Pure.
export type ChangeLevel = 'component' | 'section' | 'page'

export interface ChangeGroup {
  readonly level: ChangeLevel
  readonly name: string
  readonly changes: readonly string[]
}

export const LEVEL_WORDS: Readonly<Record<ChangeLevel, string>> = {
  component: 'Component',
  section: 'Section',
  page: 'Page',
}
const ORDER: readonly ChangeLevel[] = ['component', 'section', 'page']

/** Groups from the smallest level up to the page; within a level, as given. */
export const orderedGroups = (groups: readonly ChangeGroup[]): ChangeGroup[] =>
  ORDER.flatMap((level) => groups.filter((g) => g.level === level))

export const countWords = (n: number): string => (n === 1 ? '1 change' : `${n} changes`)

/** The press that opens a group: its level, its name and how much changed. */
export const groupName = (g: ChangeGroup): string =>
  `${LEVEL_WORDS[g.level]} ${g.name}, ${countWords(g.changes.length)}`
