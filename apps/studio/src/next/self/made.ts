// What something she made may ask of the space it is in (types.ts), as this space answers it.
import { busy, cant, hers, note, rest, turned } from './acts.ts'
import { now, set } from './store.ts'
import type { Space } from './types.ts'

/** So long what the person changed is said, where nothing else goes on. */
const SEEN = 5000

export const space: Space = {
  busy,
  cant,
  kept: turned,
  changed: (thing, says, why) => {
    note(says)
    const back = () => {
      thing.undo()
      note('You put it back')
      rest()
    }
    hers('rest', 'saw your change', {
      why: `${says}. ${why}`.trim(),
      acts: [{ label: 'Put it back', quiet: true, run: back }],
    })
    const mine = now().her
    setTimeout(() => {
      if (now().her === mine) rest()
    }, SEEN * 2)
  },
  part: (_, part) => set({ part }),
  sized: turned,
}
