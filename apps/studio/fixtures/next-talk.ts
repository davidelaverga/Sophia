// People talking in the room of the pilot's fixture page (`fx=talk`, next-app.tsx): the others take turns, each for a few
// seconds, as loud as the syllables of someone who talks, with a breath between them. Simulated: no one is heard.
import { setVoiceLevel } from './fake-livekit.ts'
import { count, setSpeaking } from './fake-people.ts'

const STEP = 60
/** How long each turn is and the quiet after it, in milliseconds; then it begins again. */
const TURNS = [3600, 2200, 5000, 2800]
const QUIET = 900

/** As loud as someone who talks is at this moment of it: syllables, some more than others, and a stop between words. */
const loud = (t: number) => {
  const syllable = Math.max(0, Math.sin(t / 74)) ** 0.7
  const word = Math.sin(t / 410) > -0.55 ? 1 : 0.06
  return syllable * word * (0.55 + 0.35 * Math.sin(t / 930))
}

export function talking(): void {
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
