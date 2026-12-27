// A meeting with something going on, for the pilot's fixture page (`fx=lively`): once the call is on, the others react,
// write to the room, ask Sophia and raise a hand, each as their own page would say it. Simulated: nobody is there.
import { handBy, reactBy, setVoiceLevel } from './fake-livekit.ts'
import { personComes, personId, personLeaves, setSpeaking } from './fake-people.ts'
import { loud } from './next-talk.ts'

const [MARCO, LUCIA, NOOR, TOMAS, INES] = [1, 2, 3, 4, 5]
/** Come in one after another once the call is on; the other three are at the table already, as Home says. */
const LATE = ['Marco', 'Inés', 'Ana'] as const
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
  [2600, () => personComes(LATE[0])],
  [4400, () => personComes(LATE[1])],
  [6400, () => personComes(LATE[2])],
  [7600, () => reactBy(LUCIA, '👏')],
  [7900, () => reactBy(TOMAS, '👏')],
  [9000, () => says(LUCIA, 'The checklist is down to six steps')],
  [9900, () => reactBy(NOOR, '👍')],
  [11800, () => reactBy(TOMAS, '😂')],
  [12200, () => reactBy(LUCIA, '😂')],
  [14400, () => says(INES, 'Which region goes first?')],
  [16600, () => speaks(MARCO, 3300)],
  [20600, () => says(MARCO, 'Sophia, which region has the most new teams?', true)],
  [26600, () => handBy(NOOR, true)],
  [30000, () => handBy(NOOR, false)],
  [31200, () => reactBy(INES, '🎉')],
  [31450, () => reactBy(MARCO, '🎉')],
  [31700, () => reactBy(TOMAS, '❤️')],
  [33600, () => reactBy(NOOR, '😮')],
]

/** After that they go on talking, each in turn, for as long as the page is open. */
const GOES_ON = 40_000
function goesOn() {
  const turns = [LUCIA, MARCO, TOMAS, INES]
  let turn = 0
  setInterval(() => speaks(turns[turn++ % turns.length] ?? MARCO, 4200), 9000)
}

export function lively(): void {
  setSpeaking(null)
  for (const name of LATE) personLeaves(name)
  const looks = setInterval(() => {
    if (!document.querySelector('.room-stage[data-live]')) return
    clearInterval(looks)
    for (const [after, happens] of HAPPENS) setTimeout(happens, after)
    setTimeout(goesOn, GOES_ON)
  }, 200)
}
