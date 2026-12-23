// A meeting with something going on, for the pilot's fixture page (`fx=lively`): once the call is on, the others react,
// write to the room, ask Sophia and raise a hand, each as their own page would say it. Simulated: nobody is there.
import { handBy, reactBy, setVoiceLevel } from './fake-livekit.ts'
import { personComes, personId, personLeaves, setSpeaking } from './fake-people.ts'
import { loud } from './next-talk.ts'

const [MARCO, LUCIA, NOOR, TOMAS, INES] = [1, 2, 3, 4, 5]
/** Comes in once the others are there, and leaves before them. */
const LATE = 'Ana'
/** What someone writes to the room, by actor id; the page's fixture project takes it (app.tsx). */
export interface Written {
  by: string
  text: string
  toSophia: boolean
}
const says = (n: number, text: string, toSophia = false) =>
  dispatchEvent(new CustomEvent<Written>('fixture.says', { detail: { by: personId(n), text, toSophia } }))

/** Someone speaks aloud for so long. */
function speaks(n: number, ms: number) {
  setSpeaking(n)
  const began = performance.now()
  const talks = setInterval(() => {
    const t = performance.now() - began
    setVoiceLevel(n, t < ms ? loud(t) : 0)
    if (t < ms) return
    clearInterval(talks)
    setSpeaking(null)
  }, 60)
}

/** What happens, and how long after the call began, in milliseconds. */
const HAPPENS: readonly (readonly [number, () => void])[] = [
  [2200, () => personComes(LATE)],
  [3000, () => reactBy(MARCO, '👏')],
  [3300, () => reactBy(INES, '👏')],
  [5000, () => says(LUCIA, 'The checklist is down to six steps')],
  [5600, () => reactBy(NOOR, '👍')],
  [7600, () => reactBy(TOMAS, '😂')],
  [8000, () => reactBy(LUCIA, '😂')],
  [10400, () => says(INES, 'Which region goes first?')],
  [12600, () => speaks(MARCO, 3300)],
  [16600, () => says(MARCO, 'Sophia, which region has the most new teams?', true)],
  [22600, () => handBy(NOOR, true)],
  [26000, () => handBy(NOOR, false)],
  [27200, () => reactBy(INES, '🎉')],
  [27450, () => reactBy(MARCO, '🎉')],
  [27700, () => reactBy(TOMAS, '❤️')],
  [29600, () => reactBy(NOOR, '😮')],
  [32500, () => personLeaves(LATE)],
]

export function lively(): void {
  setSpeaking(null)
  personLeaves(LATE)
  const looks = setInterval(() => {
    if (!document.querySelector('.room-stage[data-live]')) return
    clearInterval(looks)
    for (const [after, happens] of HAPPENS) setTimeout(happens, after)
  }, 200)
}
