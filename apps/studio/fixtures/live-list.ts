// A list she keeps with the person, such as what to pack: made from what is beside it, and changed by either of them (things/list.ts).
import { adds, hers, note, opens, removes, rest, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { Checklist } from '../src/next/self/things/list.ts'
import { ask } from './live-ask.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { isNewList } from './live-list-said.ts'
import { check } from './self-act.ts'

let last: Checklist | null = null
/** How many there were, so that no two are called the same. */
let again = 0
export function listNow(): Checklist | null {
  const { things, open } = now()
  const all = things.filter((one) => one instanceof Checklist)
  const at = all.find((one) => one.id === open) ?? last
  last = at && all.includes(at) ? at : (all.at(-1) ?? null)
  return last
}
/** It is there from the first moment on, and she writes it there: nothing stands in for it, and nothing gives way to it. */
function begins(): Checklist {
  const id = `list-${String((again += 1))}`
  const one = new Checklist(space, { id, name: 'A list', file: 'A list.txt', items: null, what: 'The list' })
  adds(one)
  return one
}
/** Nothing came of it. */
function drops(list: Checklist, before: string | null): void {
  if (list.versions.length > 0) return list.rest()
  const isOpen = now().open === list.id
  removes(list.id)
  if (isOpen && before !== null && thingOf(before)) opens(before)
}
/** Made, or changed as they asked; what they did not speak of stays as it is. */
export function wantsList(latest: string, memory: () => string): void {
  const [was, before] = [isNewList(latest) ? null : listNow(), now().open]
  if (was) opens(was.id)
  orSays(
    was ? 'change the list' : 'write the list',
    () => wantsList(latest, memory),
    async (a) => {
      const asked = { items: was?.items ?? null, name: was?.name ?? '', memory: memory(), lines: lines(), latest }
      const list = was ?? begins()
      try {
        opens(list.id)
        list.reads()
        hers('write', was ? 'is changing the list' : 'is writing the list', { at: () => list.herAt })
        const is = await waits(a, (signal) => ask('list', asked, signal))
        await untilQuiet(a)
        await list.sets(is.items, is.name, was ? is.said : 'The list')
        check(a)
        isThere(list, was ? is.said : null)
      } finally {
        drops(list, before)
      }
    },
  )
}
function isThere({ name, items }: Checklist, said: string | null): void {
  note(said ?? `Wrote the list “${name}”`)
  rest()
  const all = items.map(({ t, done }) => `${done ? '[done] ' : ''}${t}`).join(', ')
  saysIt(
    `The list “${name}” is before them now: ${all}. ${said ? `What is different: ${said} Say that in a few words.` : 'Say in one short sentence that it is there, and that they can tick things off or tell you what is missing. Do not read it out.'}`,
    said ?? 'Here’s the list. Tick things off, or tell me what’s missing.',
  )
}
export function undoesList(): void {
  const list = listNow()
  if (!list || list.versions.length < 2)
    return saysIt('There is nothing on the list to take back. Say so in a few words.', 'There’s nothing to take back.')
  opens(list.id)
  list.undo()
  note('The list is as it was before')
  rest()
  saysIt('The last change to the list is taken back. Say so in a few words.', 'The list is as it was before.')
}
/** The same list as before the page was left (live-kept.ts). */
export function listAgain(name: string, items: Checklist['items']): Checklist {
  again += 1
  const id = `list-${String(again)}`
  const list = new Checklist(space, { id, name, file: `${name}.txt`, items, what: 'The list' })
  adds(list)
  return list
}
