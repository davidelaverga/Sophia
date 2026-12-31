// What is written to Sophia on Home and asks for something Home has (docs/plans/talk-on-home.md): to see the day, to mark a task as done, to undo that,
// to open a project. Only where all of it asks for that, and it names one there is: anything else is for her to answer. Read here, and nothing
// of it is sent. Pure.
export interface Has {
  tasks: readonly string[]
  projects: readonly string[]
  /** One was marked just now, and can still be taken back or not: which of them is told where it is. */
  marked: boolean
}
export type Shows = 'today' | 'notes' | 'projects'
export type Asked =
  | { does: 'marks' | 'opens'; name: string }
  /** More than one has that name, or none was named. */
  | { does: 'which'; of: 'task' | 'project'; names: readonly string[] }
  | { does: 'undoes' }
  | { does: 'shows'; piece: Shows }

const wordsIn = (text: string): readonly string[] =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? []

/** Said round what is asked, and no part of it: aloud there is more of it than in writing. */
const ROUND = new RegExp(
  `^(?:(?:${[
    'hey|hi|ok|okay|please|sophia|now|and|so|then|well|um|uh|erm|alright|all right|actually|just|also|yes|yeah|no|great|perfect|thanks|thank you',
    'can you|could you|would you|will you|i want to|i want you to|i d like to|i d like you to|let s',
  ].join('|')}) )+`,
  'u',
)
const AFTER = /(?: (?:please|now|right now|then|again|as well|for me|thanks|thank you|ok|okay|sophia))+$/u
const LITTLE = new Set([
  'the',
  'a',
  'an',
  'my',
  'our',
  'task',
  'project',
  'room',
  'called',
  'about',
  'one',
  'of',
  'to',
  'for',
])

/** Those that all of these words name: the one that is called just so, or else each that has them all. */
function named(words: readonly string[], names: readonly string[]): readonly string[] {
  const said = words.filter((word) => !LITTLE.has(word))
  if (said.length === 0) return []
  const whole = names.filter((name) => wordsIn(name).join(' ') === words.join(' '))
  if (whole.length === 1) return whole
  return names.filter((name) => {
    const has = new Set(wordsIn(name))
    return said.every((word) => has.has(word))
  })
}

const UNDO = /^(?:undo(?: (?:it|that|this))?|take (?:it|that) back|put (?:it|that) back)$/u
const SHOWS: readonly (readonly [RegExp, Shows])[] = [
  [/^(?:today|my day|(?:my|the|today s) (?:schedule|agenda|calendar|meetings|tasks)(?: today)?)$/u, 'today'],
  [/^(?:my )?notes$/u, 'notes'],
  [/^(?:my |our )?projects$/u, 'projects'],
]
const LOOKS = /^(?:show(?: me)?|open(?: up)?|read(?: me)?|what s|what are|what is|see|go to|go over)(?: on)? /u
const OPENS = /^(?:open|enter|go to|go in|go into|take me to|bring me to) /u
const MARKS = [
  /^mark (.+?) (?:as )?(?:done|finished|complete|completed)$/u,
  /^tick off (.+)$/u,
  /^tick (.+?)(?: off)?$/u,
  /^check off (.+)$/u,
  /^i (?:finished|did|completed) (.+)$/u,
] as const

function askedOf(of: 'task' | 'project', words: string, names: readonly string[]): Asked | null {
  const said = words.split(' ')
  const all = named(said, names)
  const [name] = all
  if (name !== undefined && all.length === 1) return { does: of === 'task' ? 'marks' : 'opens', name }
  if (all.length > 1) return { does: 'which', of, names: all }
  // «Open a project» names none: which is asked, where there is any.
  const none = of === 'project' && names.length > 1 && /^(?:a|one of my|my|some) projects?$/u.test(words)
  return none ? { does: 'which', of, names } : null
}

const shownOf = (text: string): Asked | null => {
  const piece = SHOWS.find(([is]) => is.test(text))?.[1]
  return piece ? { does: 'shows', piece } : null
}

export function asked(text: string, { tasks, projects, marked }: Has): Asked | null {
  const is = wordsIn(text).join(' ').replace(ROUND, '').replace(AFTER, '')
  if (UNDO.test(is)) return marked ? { does: 'undoes' } : null
  const [, done] = MARKS.map((one) => one.exec(is)).find((one) => one !== null) ?? []
  if (done !== undefined) return askedOf('task', done, tasks)
  if (OPENS.test(is)) {
    const found = askedOf('project', is.replace(OPENS, ''), projects)
    if (found) return found
  }
  return shownOf(is.replace(LOOKS, ''))
}
