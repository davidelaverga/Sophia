// How she answers from the project's own records (answers.ts), in writing: she says it a word after another, and goes meanwhile to each thing it is of, in
// the section that has them. One thing at a time: what is asked next takes over, and so does whoever goes on by hand.
import { frontNow, goesToPiece, goesToSection, placeOf } from '../../features/map/hers.ts'
import { hers, rest, says, shows } from '../self/acts.ts'
import { comesToRoom, isInRoom } from '../self/elsewhere.ts'
import { answerTo, type Answer } from './answers.ts'

let turn = 0
const goesOn = (mine: number) => mine === turn && isInRoom()
const wait = (ms: number) => new Promise((then) => setTimeout(then, ms))
const LOOKS = 60
/** It is so, or it wasn't in time. */
async function until(is: () => boolean, most: number, mine: number): Promise<void> {
  for (let waited = 0; waited < most && goesOn(mine) && !is(); waited += LOOKS) await wait(LOOKS)
}

/** She takes a moment; so long each word; and longer after a sentence. */
const PACE = { looks: 420, word: 84, sentence: 340 }
const isEnd = (word: string) => /[.?!]$/u.test(word)
async function tells(text: string, mine: number): Promise<void> {
  const words = text.split(' ')
  const key = says('sophia', text, null)
  for (const [nth, word] of words.entries()) {
    shows(key, nth + 1)
    await wait(isEnd(word) ? PACE.sentence : PACE.word)
    if (goesOn(mine)) continue
    // Cut in on, it is there to be read all the same.
    return shows(key, words.length)
  }
}

/** Her first words are by her own place; then at each thing for so long, the first longer: she comes from afar. */
const STAYS = { before: 620, comes: 2400, first: 1800, each: 1400 }
async function goesThrough(stops: readonly string[], mine: number): Promise<void> {
  await wait(STAYS.before)
  for (const [nth, key] of stops.entries()) {
    if (!goesOn(mine)) return
    goesToPiece(key)
    // Out of sight, the page goes there first (features/map/hers-sight.ts).
    await until(() => placeOf(key) !== null, STAYS.comes, mine)
    await wait(nth === 0 ? STAYS.first : STAYS.each)
  }
}

/** Where one is has them already: each is seen there itself. */
export const isHere = ({ says: is, stops, view }: Answer): boolean =>
  frontNow()?.view === view || (stops.length === 0 ? is !== '' : stops.every((key) => placeOf(key)?.itself))
/** The room turns to that section, and what stands in it is written. */
const TURNS = { opens: 8000, written: 2600, settles: 640, knows: 3000 }
async function goesThere(question: string, answer: Answer, mine: number): Promise<Answer> {
  goesToSection(answer.view)
  await until(() => frontNow()?.view === answer.view, TURNS.opens, mine)
  const said = () => {
    const front = frontNow()
    return front && answerTo(question, front)
  }
  const isMore = answer.says === '' && answer.view === 'updates'
  if (isMore) await until(() => said()?.says !== '', TURNS.knows, mine)
  const is = (isMore && said()) || answer
  const [first] = is.stops
  if (first !== undefined) await until(() => placeOf(first) !== null, TURNS.written, mine)
  await wait(TURNS.settles)
  return is
}

/** All there is to do may still be on its way: she looks until it is here, and says so where it doesn't come. */
const READS = 9000
async function known(question: string, mine: number): Promise<Answer | null> {
  await until(() => frontNow()?.whole === true, READS, mine)
  const front = frontNow()
  return front && answerTo(question, front)
}

async function answers(question: string, mine: number): Promise<void> {
  goesToPiece(null)
  telling = true
  hers('think', 'is looking')
  await wait(PACE.looks)
  const answer = await known(question, mine)
  if (!goesOn(mine)) return
  if (!answer) {
    telling = false
    return hers('stuck', 'can’t read this project’s tasks just now', {
      acts: [{ label: 'OK', quiet: true, run: rest }],
    })
  }
  const is = isHere(answer) ? answer : await goesThere(question, answer, mine)
  if (!goesOn(mine)) return
  if (is.says !== '') {
    hers('speak', 'is answering')
    await Promise.all([tells(is.says, mine), goesThrough(is.stops, mine)])
  }
  if (mine === turn) lets()
}

let telling = false
/** What she says is from the records, and she goes to each thing of it by itself. */
export const isTelling = (): boolean => telling
/** She is by her own place again, and what she said stays to be read. */
function lets(): void {
  telling = false
  goesToPiece(null)
  rest()
}
/** One goes on by hand: she follows nothing more of it. */
export function letsGo(): void {
  turn += 1
  lets()
}

/** What was asked is answered here, and nothing of it is sent: true. Anything else is for whoever answers today: false. */
export function asksOf(question: string): boolean {
  const front = frontNow()
  if (!front || !answerTo(question, { ...front, whole: true })) return false
  comesToRoom()
  says('you', question, null, true)
  turn += 1
  void answers(question, turn)
  return true
}
