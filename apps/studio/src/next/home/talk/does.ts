// What is asked of Home in writing is done there, by what the person would press themselves, where it is (docs/plans/talk-on-home.md): its piece comes
// first, she goes to the line, and that is pressed. Nothing else happens than what a press would do, and she says of it only what the board says.
// Where someone tells the talk what goes on (self/director.ts), that is theirs to do.
import { answers, asks, hers, rest } from '../../self/acts.ts'
import { directorNow } from '../../self/director.ts'
import { looksAt, looksNow, type Looks } from '../../self/elsewhere.ts'
import { meant } from '../../self/named.ts'
import { now, set, type Act } from '../../self/store.ts'
import { asked, type Asked } from './asked.ts'

type Kind = 'task' | 'project'
interface Row {
  item: string
  el: HTMLElement
  name: string
}
const NAME: Record<Kind, string> = { task: '.hb-task > span', project: 'strong' }
/** Each line as it is by then: what comes first is drawn again. Its own words, without who it came from. */
const rowsOf = (kind: Kind): readonly Row[] =>
  [...document.querySelectorAll<HTMLElement>(`.hb [data-item^='${kind}:']`)].map((el) => ({
    item: el.dataset.item ?? '',
    el,
    name: el.querySelector(NAME[kind])?.firstChild?.textContent?.trim() ?? '',
  }))
const rowOf = (kind: Kind, name: string) => rowsOf(kind).find((row) => row.name === name)
const doneRow = () => rowsOf('task').find(({ el }) => el.hasAttribute('data-done'))

/** One thing at a time: what is asked next takes over from what goes on. */
let turn = 0
const COMES = 900
const LINE = 480
const wait = (ms: number) => new Promise((then) => setTimeout(then, ms))
/** Still the last that was asked, and the talk is there. */
const goesOn = (mine: number) => mine === turn && document.querySelector('.ht') !== null

const at = (piece: Looks['piece'], item: string | null = null) => looksAt({ piece, item, by: true })
const stays = (piece: Looks['piece']) => looksAt({ piece, item: null, by: false })
/** It is read, and then she is there as before. */
const READ = 5200
function says(is: string, short = ''): void {
  hers('rest', is, { short })
  const mine = now().her
  setTimeout(() => {
    if (now().her === mine) rest()
  }, READ)
}

/** The piece comes first, and she to the line of it. */
async function comesTo(kind: Kind, name: string, mine: number): Promise<Row | null> {
  const piece = kind === 'task' ? 'today' : 'projects'
  hers('think', kind === 'task' ? 'is on it' : 'is opening it')
  at(piece)
  await wait(COMES)
  const row = goesOn(mine) ? rowOf(kind, name) : undefined
  if (!row) return null
  at(piece, row.item)
  await wait(LINE)
  return goesOn(mine) ? row : null
}

/** What came of it, in a sentence for her to say where it was asked aloud; null where nothing did. */
type Came = Promise<string | null>
async function opens(name: string, mine: number): Came {
  if (!(await comesTo('project', name, mine))) return null
  rowOf('project', name)?.el.click()
  return `“${name}” is opening.`
}

async function marks(name: string, mine: number): Came {
  const row = await comesTo('task', name, mine)
  if (!row) return null
  const ring = row.el.querySelector<HTMLElement>('.hb-tick')
  if (!ring) {
    // One of a plan has no ring here, for the person either.
    const open = () => rowOf('task', name)?.el.querySelector<HTMLElement>('.hb-task')?.click()
    hers('wait', 'can’t mark that one from here', { acts: [{ label: 'Open it', run: open }] })
    return `“${name}” can’t be marked from here. They can open it.`
  }
  if (ring.getAttribute('aria-pressed') !== 'true') ring.click()
  says('marked it as done', 'You can still undo it.')
  stays('today')
  return `“${name}” is marked as done, and they can still undo it.`
}

async function undoes(mine: number): Came {
  const marked = doneRow()
  const row = marked && (await comesTo('task', marked.name, mine))
  if (!row) return null
  const undo = [...row.el.querySelectorAll<HTMLElement>('.hb-undo button')].find((one) => one.textContent === 'Undo')
  undo?.click()
  // By hand the ring has the keyboard then; asked in writing, one goes on writing.
  document.querySelector<HTMLElement>('.ht textarea')?.focus()
  if (undo) says('put it back on your list')
  else says('can’t undo it any more', 'Everyone in the project sees it as done.')
  stays('today')
  return undo
    ? `“${marked.name}” is back on their list.`
    : `“${marked.name}” can’t be undone any more: everyone in the project sees it as done.`
}

/** What a piece has, a line at a time: it is there to be read, and isn't said twice. */
const LINES: Record<Extract<Asked, { does: 'shows' }>['piece'], string> = {
  today: "[data-item^='meets:'], [data-item^='task:']",
  notes: "[data-item^='note:']",
  projects: "[data-item^='project:']",
}
const EACH = 1100
const MOST = 6
const THEIRS: Record<keyof typeof LINES, string> = {
  today: 'Their day',
  notes: 'Their notes',
  projects: 'Their projects',
}
async function shows(piece: keyof typeof LINES, mine: number): Came {
  hers('think', 'is on it')
  at(piece)
  await wait(COMES)
  if (!goesOn(mine)) return null
  // It is there: asked aloud she says so by now, and goes along its lines as she does.
  void reads(piece, mine)
  return `${THEIRS[piece]} ${piece === 'today' ? 'is' : 'are'} in front of them, to be read.`
}
async function reads(piece: keyof typeof LINES, mine: number): Promise<void> {
  const items = [...document.querySelectorAll<HTMLElement>(`.hb :is(${LINES[piece]})`)].flatMap(
    ({ dataset: { item } }) => item ?? [],
  )
  for (const item of items.slice(0, MOST)) {
    if (!goesOn(mine)) return
    at(piece, item)
    await wait(EACH)
  }
  if (!goesOn(mine)) return
  stays(piece)
  // In a talk she goes on by herself.
  if (now().her?.is === 'think') rest()
}

const IS: Record<Kind, (name: string) => Came> = {
  task: (name) => marks(name, (turn += 1)),
  project: (name) => opens(name, (turn += 1)),
}
/** They are there to be pressed, or named. */
function which({ of, names }: Extract<Asked, { does: 'which' }>): Came {
  turn += 1
  at(of === 'task' ? 'today' : 'projects')
  const each = names.map((name): Act => ({ label: name, run: () => void IS[of](name), equal: true, aside: true }))
  asks(each)
  hers('wait', 'asks which one')
  return Promise.resolve(`They are asked which one: ${names.join(', ')}.`)
}

function does(is: Asked): Came {
  if (is.does === 'which') return which(is)
  if (is.does === 'undoes') return undoes((turn += 1))
  if ('piece' in is) return shows(is.piece, (turn += 1))
  return IS[is.does === 'marks' ? 'task' : 'project'](is.name)
}

/** The project that is asked for by its name, opened by its own line; null where none is. For whoever tells the talk what goes on, too. */
export function opensNamed(text: string): string | null {
  const projects = rowsOf('project').map(({ name }) => name)
  const is = asked(text, { tasks: [], projects, marked: false })
  if (is?.does !== 'opens') return null
  void IS.project(is.name)
  return is.name
}

/** What was asked for, aloud or in writing, is done here: what came of it. Null where it is for her. */
export function doesAsked(text: string): Came | null {
  if (!document.querySelector('.hb')) return null
  const { choices } = now()
  const answer = choices.length > 0 ? meant(text, choices) : null
  if (answer) {
    answers(answer)
    return Promise.resolve(`They chose “${answer.label}”.`)
  }
  const names = (kind: Kind) => rowsOf(kind).map(({ name }) => name)
  const is = asked(text, { tasks: names('task'), projects: names('project'), marked: doneRow() !== undefined })
  // What was asked before is left, whatever is said now.
  if (choices.length > 0) set({ choices: [] })
  if (is) return does(is)
  turn += 1
  if (now().her) rest()
  if (looksNow()) looksAt(null)
  return null
}
/** What was written is done here, or said to her in the talk that is on, and isn't sent: true. Anything else is for her: false. */
export function takes(text: string): boolean {
  const is = directorNow()
  if (now().talks && is?.writes) return is.writes(text)
  if (is && !is.onlyTalks) return false
  return doesAsked(text) !== null
}
