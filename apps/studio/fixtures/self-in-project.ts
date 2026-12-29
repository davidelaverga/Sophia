// What Mara asks Sophia aloud in the project she went into with her (docs/plans/sophia-in-projects.md). What she answers was written for this project of the
// fixture; that the room turns to what is asked about, and that she goes to each thing as she names it, is the page's own (src/next/room). Told in
// Kokoro's voices.
import { frontNow } from '../src/features/map/hers.ts'
import { answerTo } from '../src/next/room/answers.ts'
import { asksAbout, goesFor } from '../src/next/room/names.ts'
import { isHere } from '../src/next/room/tells.ts'
import { isInRoom } from '../src/next/self/elsewhere.ts'
import { hers } from '../src/next/self/acts.ts'
import { hears, pause, tells, thinks, type Going } from './self-act.ts'
import { LINES, type LineId } from './self-lines.ts'

/** The room is there, and one has looked at it; and so long between one question and the next. */
const [LOOKS, OPENS, SEES, NEXT] = [200, 12_000, 2400, 1900]
/** As with the real Sophia (live-project.ts): where it is, is known as the question ends. */
function goesWhere(question: string): void {
  const front = frontNow()
  const answer = front && answerTo(question, front)
  if (!answer) return
  asksAbout(answer.stops[0] ?? null)
  if (!isHere(answer)) goesFor(answer.view)
}
async function asks(question: LineId, answer: LineId, a: Going): Promise<void> {
  await hears(question, a)
  goesWhere(LINES[question].text)
  await thinks(a, 520)
  await tells(answer, a)
  hers('listen', 'is listening')
}
export async function asksInProject(a: Going): Promise<void> {
  for (let waited = 0; waited < OPENS && !(isInRoom() && frontNow()?.whole); waited += LOOKS) await pause(LOOKS, a)
  if (!isInRoom()) return
  await pause(SEES, a)
  await asks('pr1', 'pr2', a)
  await pause(NEXT, a)
  await asks('pr3', 'pr4', a)
}
