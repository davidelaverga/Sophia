// What was made from the toy is told as the toy changes (table-toy.ts): its sheets are drawn again, and the day to cut them is as long as it takes. Put
// away, each of them comes up as it does so, and Sophia says it by her name; one can go back to how each was before.
import { comeUp, hers, note, rest } from '../src/next/self/acts.ts'
import { now } from '../src/next/self/store.ts'
import { isGoing } from './self-act.ts'
import { cutsIn, readyWith } from './table-content.ts'
import { letterNow, readyNow, weekNow } from './table-made.ts'
import { onToy, toy } from './table-toy.ts'

/** A change is over once nothing more comes for so long: a colour is chosen by going through some. */
const SETTLES = 650
const SAID = 6000
const NEWS = 3400
let waits: ReturnType<typeof setTimeout> | undefined
let was = { teeth: toy.teeth }
/** What of all that was made is another by it now, each with what is said of it; told in the order it was made. */
export const follow: { quiet: boolean; last: readonly string[] } = { quiet: false, last: [] }

function sheets(): string | null {
  const ready = readyNow()
  if (!ready) return null
  const { is: next } = readyWith(toy)
  if (next.brief === ready.brief) return null
  const isTeeth = toy.teeth !== was.teeth
  const how = isTeeth ? `Drawn again: ${String(toy.teeth)} teeth` : 'Brought up to date'
  ready.becomes(next, 'sophia', how)
  ready.tells(isTeeth ? 'Drawn again' : 'Brought up to date')
  setTimeout(() => ready.tells(null), NEWS)
  return isTeeth ? 'drew the sheets again' : 'brought the sheets up to date'
}
/** Half an hour is said as that, and not as a number. */
function day(): string | null {
  const [week, len] = [weekNow(), cutsIn(toy.teeth)]
  const block = week?.blocks.find(({ id }) => id === 'make')
  if (!week || !block || block.len === len) return null
  const by = (len - block.len) * 60
  week.sets('make', { len })
  week.keep('sophia', by > 0 ? 'More time to cut them' : 'Less time to cut them')
  return by > 0 ? 'added time to cut them' : 'took time off the cutting'
}
/** All that was made from it is as it is now. */
export function settles(): readonly string[] {
  clearTimeout(waits)
  const [drawn, planned] = [sheets(), day()]
  was = { teeth: toy.teeth }
  const said = [drawn, planned].filter((one) => one !== null)
  const ids = [drawn && 'ready', planned && 'week', letterNow() && said.length > 0 && 'letter']
  comeUp(ids.filter((id): id is string => typeof id === 'string' && id !== now().open && id !== now().also))
  follow.last = said
  return said
}
/** By hand nobody asked her: she says it by her name, and doesn't cut in. */
function says(all: readonly string[]): void {
  if (all.length === 0) return
  const what = all.join(', and ')
  note(`The toy changed, so Sophia ${what}`)
  if (isGoing() || now().choices.length > 0) return
  hers('rest', what)
  const mine = now().her
  setTimeout(() => {
    if (now().her === mine) rest()
  }, SAID)
}
onToy(() => {
  clearTimeout(waits)
  if (!follow.quiet) waits = setTimeout(() => says(settles()), SETTLES)
})
