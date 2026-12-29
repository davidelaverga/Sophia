// What Mara asks Sophia to do on Home (docs/plans/talk-on-home.md): to mark a task as done, and to undo that; and to open a project. She does it by what Mara
// would press herself, where it is, and says of it only what the board says: marked, it can be undone until the others are told; opened, she stops
// listening there, and says so before. Made up, and nothing leaves the page.
import { asks, hers, note } from '../src/next/self/acts.ts'
import { called } from '../src/next/self/named.ts'
import { looksAt } from '../src/next/self/elsewhere.ts'
import { now, set } from '../src/next/self/store.ts'
import { act, isGoing, nudge, pause, tells, thinks, writes, type Going } from './self-act.ts'
import { at, goesOn, HOME, stays } from './self-home-at.ts'

interface Row {
  item: string
  el: HTMLElement
  name: string
}
const rowsOf = (kind: 'task' | 'project'): Row[] =>
  [...document.querySelectorAll<HTMLElement>(`${HOME} [data-item^='${kind}:']`)].map((el) => ({
    item: el.dataset.item ?? '',
    el,
    // Its own words, without who it came from.
    name:
      (kind === 'task' ? el.querySelector('.hb-task > span') : el.querySelector('strong'))?.firstChild?.textContent ??
      '',
  }))
/** As it is by then: what comes first is drawn again. */
const rowOf = (kind: 'task' | 'project', name: string) => rowsOf(kind).find((row) => row.name === name)
const namedIn = (text: string, kind: 'task' | 'project'): readonly string[] =>
  called(
    text,
    rowsOf(kind).map(({ name }) => ({ id: name, name })),
  )
/** The piece comes first, and she to the line of it. */
async function comesTo(piece: 'today' | 'projects', name: string, a: Going): Promise<Row | null> {
  await thinks(a, 520)
  at(piece)
  await pause(900, a)
  const row = rowOf(piece === 'today' ? 'task' : 'project', name)
  if (!row) return null
  at(piece, row.item)
  await pause(480, a)
  return row
}

/* ── Opened ── */
/** She goes with Mara, and only Mara hears her there: that is said before, to whoever is heard. */
async function opens(press: () => HTMLElement | null | undefined, a: Going): Promise<void> {
  if (now().talks) await tells('k6', a)
  else await writes('Opening it.', a)
  await pause(260, a)
  press()?.click()
  // On the way there she says nothing else: least of all that she is listening.
  for (let left = 40; left > 0 && document.querySelector('.ht'); left -= 1) await pause(150, a)
}
export async function opensProject(name: string, a: Going): Promise<void> {
  const row = await comesTo('projects', name, a)
  if (row) await opens(() => rowOf('project', name)?.el, a)
}
/** None was named, or more than one: they are there to be pressed, or named. It is an answer from when she begins to ask, and not only once she has. */
const asksWhich = act(async (a) => {
  await thinks(a, 520)
  at('projects')
  await pause(900, a)
  const each = rowsOf('project').map(({ name }) => ({
    label: name,
    run: act((b) => opensProject(name, b)),
    equal: true,
    there: true,
  }))
  set({ choices: each })
  await tells('k8', a)
  looksAt({ piece: 'projects', item: null, by: false })
  asks(each)
})

/* ── Marked ── */
const saysOf = (name: string) => rowOf('task', name)?.el.querySelector('.hb-undo')?.textContent ?? ''
const EVERYONE = 'Everyone in the project sees it'
const undoOf = (row: Row | undefined) =>
  [...(row?.el.querySelectorAll<HTMLElement>('.hb-undo button') ?? [])].find((one) => one.textContent === 'Undo')

/** It is told a little later, and may not be got: she said that it was marked, so she says that too, once nothing else is said. */
function watches(name: string): void {
  const tick = setInterval(() => {
    const says = saysOf(name)
    if (says === '' || says.includes(EVERYONE) || !document.querySelector('.ht')) return clearInterval(tick)
    const why = /couldn’t confirm/u.test(says)
      ? 'couldn’t confirm it was saved'
      : /wasn’t saved/u.test(says)
        ? 'couldn’t save it'
        : null
    if (!why || (isGoing() && now().her?.is !== 'listen')) return undefined
    clearInterval(tick)
    looksAt({ piece: 'today', item: null, by: false })
    return hers('stuck', why, { short: 'You can try again right there.' })
  }, 200)
}
export async function marks(name: string, a: Going): Promise<void> {
  const row = await comesTo('today', name, a)
  const ring = row?.el.querySelector<HTMLElement>('.hb-tick')
  if (!row) return
  if (!ring) return elsewhere(name, a)
  // Marked already, it is as it was asked to be.
  if (ring.getAttribute('aria-pressed') !== 'true') {
    nudge(ring)
    ring.click()
    note('Marked a task as done, because you asked')
  }
  watches(name)
  await tells('k2', a)
  stays('today')
}
/** One of a plan has no ring here, for Mara either. */
async function elsewhere(name: string, a: Going): Promise<void> {
  await tells('k9', a)
  asks([
    {
      label: 'Open it',
      run: act((b) => opens(() => rowOf('task', name)?.el.querySelector<HTMLElement>('.hb-task'), b)),
    },
    {
      label: 'Not now',
      run: act(async (b) => {
        await pause(200, b)
        stays('today')
        goesOn()
      }),
    },
  ])
}
/** Undone, where it still can be; else that it can't. */
export async function undoes(a: Going): Promise<void> {
  const marked = rowsOf('task').find(({ el }) => el.hasAttribute('data-done'))
  if (!marked) return
  const row = await comesTo('today', marked.name, a)
  const undo = undoOf(row ?? undefined)
  if (undo) {
    nudge(undo)
    undo.click()
    note('Undid it, because you asked')
  }
  await tells(undo ? 'k4' : 'k7', a)
  stays('today')
}

/* ── Written ── */
const doesOne = (run: (a: Going) => Promise<void>, then: () => void = goesOn) =>
  act(async (a) => {
    await run(a)
    // What she asks waits.
    if (now().choices.length === 0) then()
  })
/** What was written asks for one of these; null where it doesn't, or what it names isn't there. */
export function doesOnHome(text: string): (() => void) | null {
  if (/\bundo\b|take (?:it|that) back/iu.test(text))
    return rowsOf('task').some(({ el }) => el.hasAttribute('data-done')) ? doesOne(undoes) : null
  if (/\b(?:mark|tick|finish|finished|done)\b/iu.test(text)) {
    const [name, ...more] = namedIn(text, 'task')
    return name !== undefined && more.length === 0 ? doesOne((a) => marks(name, a)) : null
  }
  if (!/\b(?:open|enter|go (?:in)?to|take me)\b/iu.test(text)) return null
  const [name, ...more] = namedIn(text, 'project')
  if (name !== undefined && more.length === 0)
    return doesOne(
      (a) => opensProject(name, a),
      () => undefined,
    )
  return more.length > 0 || /\bprojects?\b/iu.test(text) ? asksWhich : null
}
