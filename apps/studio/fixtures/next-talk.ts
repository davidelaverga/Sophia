// People in the room of the pilot's fixture page. `fx=figures` gives the others the figures they made, which no API serves
// yet; and `fx=talk` has them talk: the others take turns, each for a few
// seconds, as loud as the syllables of someone who talks, with a breath between them. Simulated: no one is heard.
import { setVoiceLevel } from './fake-livekit.ts'
import { count, personId, setSpeaking } from './fake-people.ts'
import { figureOf, keepFigure } from '../src/features/figure/kept.ts'
import type { Look } from '../src/features/figure/look.ts'

const STEP = 60
/** How long each turn is and the quiet after it, in milliseconds; then it begins again. */
const TURNS = [3600, 2200, 5000, 2800]
const QUIET = 900

/** As loud as someone who talks is at this moment of it: syllables, some more than others, and a stop between words. */
export const loud = (t: number) => {
  const syllable = Math.max(0, Math.sin(t / 74)) ** 0.7
  const word = Math.sin(t / 410) > -0.55 ? 1 : 0.06
  return syllable * word * (0.55 + 0.35 * Math.sin(t / 930))
}

/** Sophia has the word for as long as the page asks for her to speak (`sophia=speaking`): the others listen. */
function sophiaTalks(): void {
  let since = 0
  setInterval(() => setVoiceLevel('sophia', loud((since += STEP))), STEP)
}

export function talking(): void {
  if (new URLSearchParams(location.search).get('sophia') === 'speaking') {
    sophiaTalks()
    return
  }
  if (count === 0) return
  let [turn, since] = [0, 0]
  setInterval(() => {
    const [who, lasts] = [(turn % count) + 1, TURNS[turn % TURNS.length] ?? QUIET]
    if (since === 0) setSpeaking(who)
    setVoiceLevel(who, since < lasts ? loud(since) : 0)
    if (since >= lasts && since < lasts + STEP) setSpeaking(null)
    since += STEP
    if (since > lasts + QUIET) [turn, since] = [turn + 1, 0]
  }, STEP)
}

/** In the order they are in the room. */
const FIGURES: readonly Look[] = [
  { skin: 5, hair: 'curls', hairColour: 0, top: 'hood', colour: 5, glasses: 'none', beard: false },
  { skin: 1, hair: 'bob', hairColour: 3, top: 'roll', colour: 2, glasses: 'round', beard: false },
  { skin: 2, hair: 'scarf', hairColour: 3, top: 'crew', colour: 1, glasses: 'none', beard: false },
  { skin: 0, hair: 'none', hairColour: 2, top: 'crew', colour: 6, glasses: 'square', beard: true },
  { skin: 4, hair: 'bun', hairColour: 0, top: 'crew', colour: 4, glasses: 'none', beard: false },
  { skin: 3, hair: 'part', hairColour: 1, top: 'blazer', colour: 0, glasses: 'none', beard: false },
]

const MARA: Look = { skin: 1, hair: 'long', hairColour: 1, top: 'blazer', colour: 5, glasses: 'none', beard: false }

export function figured(): void {
  FIGURES.slice(0, count).forEach((look, i) => keepFigure(personId(i + 1), look))
  // And the one who looks, for their own Home (next-app.tsx signs in as them).
  // One that was made on this page already stays: it is hers.
  const own = '00000000-0000-4000-8000-00000000a0a1'
  if (!figureOf(own)) keepFigure(own, MARA)
}
