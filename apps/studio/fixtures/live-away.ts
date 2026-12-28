// What lies on the table can be thrown away, by a press or by saying so: it is kept on this computer, so it has to be able to go. Until something else happens it
// can be brought back; after that it is gone from here, and from what is kept (live-kept.ts).
import { adds, hers, note, opens, removes, rest, thingOf } from '../src/next/self/acts.ts'
import { now } from '../src/next/self/store.ts'
import { awayOf } from './live-away-said.ts'
import { shows } from './live-board.ts'

/** Whether she says it aloud, too. */
let tells: (says: string) => void = () => undefined
export const awayBy = (is: typeof tells): void => {
  tells = is
}
export function throwsAway(id: string): void {
  const thing = thingOf(id)
  if (!thing) return
  const wasOpen = now().open === id
  shows(id, false)
  removes(id)
  note(`You threw “${thing.name}” away`)
  const back = () => {
    shows(id, true)
    if (!thingOf(id)) adds(thing)
    if (wasOpen) opens(id)
    note(`You brought “${thing.name}” back`)
    rest()
  }
  hers('rest', `threw “${thing.name}” away`, { acts: [{ label: 'Bring it back', run: back }] })
  tells(`“${thing.name}” is thrown away now. Say so in a few words, and that they can still bring it back.`)
}
/** They said it of something that lies here: it is done, and nothing else has to be understood. */
export function awayWords(latest: string): boolean {
  const { things, open, part } = now()
  const id = part === null ? awayOf(latest, things, open) : null
  if (id === null) return false
  throwsAway(id)
  return true
}
