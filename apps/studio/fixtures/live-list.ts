// A list she keeps with the person, such as what to pack: made from what is beside it, and changed by either of them (things/list.ts).
import { adds, hers, note, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { Checklist } from '../src/next/self/things/list.ts'
import { ask } from './live-ask.ts'
import { orSays, saysIt, untilQuiet, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { isNewList } from './live-list-said.ts'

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
/** Made, or changed as they asked; what they did not speak of stays as it is. */
export function wantsList(latest: string, memory: () => string): void {
  const list = isNewList(latest) ? null : listNow()
  if (list) opens(list.id)
  orSays(
    list ? 'change the list' : 'write the list',
    () => wantsList(latest, memory),
    async (a) => {
      hers('write', list ? 'is changing the list' : 'is writing the list')
      const asked = { items: list?.items ?? null, name: list?.name ?? '', memory: memory(), lines: lines(), latest }
      const is = await waits(a, (signal) => ask('list', asked, signal))
      await untilQuiet(a)
      if (list) list.sets(is.items, is.name, is.said)
      else {
        const one = new Checklist(space, {
          id: `list-${String((again += 1))}`,
          name: is.name,
          file: `${is.name}.txt`,
          items: is.items,
          what: 'The list',
        })
        adds(one)
        opens(one.id)
      }
      note(list ? is.said : `Wrote the list “${is.name}”`)
      rest()
      const all = is.items.map(({ t, done }) => `${done ? '[done] ' : ''}${t}`).join(', ')
      saysIt(
        `The list “${is.name}” is before them now: ${all}. ${list ? `What is different: ${is.said} Say that in a few words.` : 'Say in one short sentence that it is there, and that they can tick things off or tell you what is missing. Do not read it out.'}`,
        list ? is.said : 'Here’s the list. Tick things off, or tell me what’s missing.',
      )
    },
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
