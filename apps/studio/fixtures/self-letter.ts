// The letter to her sister, in the simulated evening (self-story.ts): written from what Mara said, looked over, changed a part at a time, and
// told what changed in the weekend.
import { adds, asks, cant, glad, hers, herTo, note, opens, rest, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now, set } from '../src/next/self/store.ts'
import { Letter, textOf, type Way } from '../src/next/self/things/letter.ts'
import { act, by, doing, hears, pause, points, stopper, tale, tells, thinks, type Going } from './self-act.ts'
import { LETTER } from './self-content.ts'
import { LINES, type LineId } from './self-lines.ts'
import { begins, breaks, breaksOff, keptSafe, slowly, throwsAway, type Making } from './self-fails.ts'
import { goesOn } from './self-next.ts'
import { dresses, picks } from './self-taste.ts'

export const letterNow = (): Letter | null => {
  const thing = thingOf('letter')
  return thing instanceof Letter ? thing : null
}
const notYet = () => {
  note('She didn’t write it: you said not yet')
  rest()
}
export function offerLetter(): void {
  tale.offered = true
  asks([
    { label: 'Yes, write it', run: writeLetter },
    { label: 'Not yet', run: notYet },
  ])
}
const throwAway = () => throwsAway('letter', 'the letter')
const stop = () => {
  const acts = [
    { label: 'Go on', run: () => writeLetter() },
    { label: 'Throw it away', quiet: true, run: throwAway },
  ]
  return stopper('the letter', 'What’s written is kept.', acts, () => letterNow()?.stays('unfinished'))
}

const FROM: readonly LineId[] = ['m1', 'm2', 'm3']
async function goesOver(letter: Letter, a: Going) {
  hers('write', 'is going over what you told her', { acts: [stop()] })
  const quotes = letter.quotes(FROM.map((id) => ({ id, text: LINES[id].text })))
  await pause(200, a)
  for (const quote of quotes) {
    quote.classList.add('on')
    herTo(by(quote, 20))
    await pause(560, a)
  }
  note('Went over the three things you told her')
  await pause(500, a)
  quotes[0]?.classList.remove('on')
  await pause(200, a)
}
/** It breaks off here, where the page was asked to have it fail; and the second time, a little further on. */
const BREAKS = [
  { paragraph: 'miss', word: 6 },
  { paragraph: 'come', word: 4 },
] as const
const breaksAt = (paragraph: string, nth: number) => {
  const { paragraph: at, word } = BREAKS[tale.stuck ? 0 : 1]
  return breaks() && paragraph === at && nth === word
}
const finishes = () => {
  const letter = letterNow()
  for (const word of letter?.wordsOf() ?? []) word.classList.add('on')
  letter?.keep('sophia', 'The letter, with your words')
  letter?.marksYours(true)
  letter?.marksIdea(true)
  glad()
}
const MAKING: Making = {
  id: 'letter',
  what: 'the letter',
  kept: 'What’s written is kept.',
  goesOn: () => writeLetter(),
  at: () => by(letterNow()?.next()?.word, 10)(),
  finishes,
}
/** Word by word, each line of hers from where it was said; whether it came to its end. */
async function writes(letter: Letter, a: Going): Promise<boolean> {
  hers('write', 'is writing the letter', { acts: [stop()], at: by(letter.next()?.word, 14) })
  const waits = slowly('the letter', 'is writing the letter')
  let [paragraph, nth] = ['', 0]
  for (let next = letter.next(); next; next = letter.next()) {
    if (next.paragraph !== paragraph) {
      if (paragraph !== '') await pause(170, a)
      ;[paragraph, nth] = [next.paragraph, 0]
    }
    if (next.quote) {
      letter.goes(next.quote, next.word)
      await pause(420, a)
      next.quote.classList.remove('on')
    }
    letter.writes(next.word)
    nth += 1
    herTo(by(next.word, 14))
    await waits(a, 62 + (/[.,]$/u.test(next.word.textContent) ? 190 : 0))
    if (breaksAt(paragraph, nth)) return false
  }
  return true
}
export const writeLetter = act(async (a) => {
  const begun = letterNow()
  if (!begun && !(await begins(MAKING, a))) return
  const letter = begun ?? new Letter(space, LETTER)
  if (!begun) {
    dresses(letter)
    adds(letter)
  }
  letter.stays(null)
  opens('letter')
  if (!begun) await goesOver(letter, a)
  if (!(await writes(letter, a))) return breaksOff(MAKING)
  hers('check', 'is checking it against what you said')
  await pause(1100, a)
  letter.keep('sophia', 'The letter, with your words')
  if (!keptSafe(MAKING, () => showsLetter())) return
  showsLetter()
})
const showsLetter = act(async (a) => {
  const letter = letterNow()
  if (!letter) return rest()
  opens('letter')
  glad()
  await picks(letter, 'the letter', a)
  note('Wrote the letter. One part is her own idea: the weekend by the sea')
  await tells('s4', a, {
    marked: () => {
      letter.marksYours(true)
      points(letter.el.querySelector('.self-yours'), 14)
    },
    weekend: () => {
      letter.marksIdea(true)
      points(letter.elOf('come'), -8)
    },
  })
  letter.marksYours(true)
  letter.marksIdea(true)
  asks([
    { label: 'Keep it', run: keepsIdea },
    { label: 'Take it out', run: act((b) => leavesOut(letter, b)) },
  ])
  letter.open(true)
})

const keepsIdea = act(async (a) => {
  opens('letter')
  letterNow()?.acceptIdea('come')
  note('You kept her idea of the weekend')
  await thinks(a, 500)
  await tells('s5k', a)
  asks([
    { label: 'Yes, plan it', run: () => goesOn.weekend() },
    { label: 'No, leave it there', run: rest },
  ])
})
async function leavesOut(letter: Letter, a: Going) {
  await takesOut(letter, 'come', a)
  await tells('s5t', a)
  rest()
}
export async function takesOut(letter: Letter, id: string, a: Going): Promise<void> {
  hers('write', 'is taking that part out', { at: by(letter.wordsOf(id)[0]) })
  for (const word of letter.wordsOf(id).toReversed()) {
    word.classList.remove('on')
    await pause(16, a)
  }
  letter.takeOut(id)
  letter.keep('sophia', 'Took out a part')
  set({ part: null })
  note('Took a part out of the letter')
}

/** It couldn't be changed: its words are as they were, and so is all the rest. */
function unchanged(letter: Letter, id: string, how: Way): void {
  tale.unchanged = false
  for (const word of letter.wordsOf(id)) word.classList.add('on')
  letter.changing(id, false)
  letter.open(true)
  note('Couldn’t change that part: the service she writes with didn’t answer', 'no')
  hers('stuck', 'couldn’t change that part', {
    short: 'It’s just as it was.',
    why: 'The service she writes with didn’t answer.',
    acts: [
      { label: 'Try again', run: act((a) => changes(how, a)) },
      { label: 'Leave it', quiet: true, run: rest },
    ],
  })
}
/** A part of the letter, changed there and nowhere else. */
async function changes(how: Way, a: Going) {
  const [letter, id] = [letterNow(), now().part]
  const to = id === null ? null : letter?.variant(id, how)
  if (!letter || id === null || !to)
    return cant('There’s nothing to change there', 'It’s only a name. Press it to write another one.')
  if (letter.says(id) === textOf(to))
    return cant(
      `It’s already the ${how} one`,
      'Write to her what you’d like it to say, or write it yourself in the letter.',
    )
  letter.turnTo('letter')
  letter.elOf(id)?.blur()
  letter.open(false)
  letter.changing(id, true)
  hers('write', `is making that part ${how}`, { at: by(letter.wordsOf(id)[0], 10) })
  await pause(420, a)
  for (const word of letter.wordsOf(id).toReversed()) {
    word.classList.remove('on')
    herTo(by(word, 8))
    await pause(15, a)
  }
  if (tale.unchanged) {
    await pause(1200, a)
    return unchanged(letter, id, how)
  }
  const words = letter.replace(id, to)
  await pause(180, a)
  for (const word of words) {
    word.classList.add('on')
    herTo(by(word, 14))
    await pause(58, a)
  }
  letter.changing(id, false)
  letter.keep('sophia', `Made a part ${how}`)
  note(`Made a part of the letter ${how}. The rest is as it was`)
  glad()
  letter.open(true)
  set({ part: id })
  await tells('s11', a)
  asksCloser(letter)
}
function asksCloser(letter: Letter): void {
  const done = (undo: boolean) => () => {
    if (undo) {
      letter.undo()
      note('You put the part back as it was')
    }
    set({ part: null })
    rest()
  }
  asks([
    { label: 'Yes', run: done(false) },
    { label: 'Put it back', run: done(true) },
  ])
}
export const changesPart = (how: Way): void => doing((a) => changes(how, a))
/** With a part of it looked at, what is said aloud is of that part. */
export async function partAloud(a: Going): Promise<void> {
  await hears('m4', a)
  await thinks(a, 500)
  await changes('warmer', a)
}

/* ── What changes in one thing is told to the others that speak of it ── */
export const saysTrain = (): boolean => {
  const letter = letterNow()
  return letter !== null && !letter.isIdea('come') && (letter.says('come') ?? '').includes(' the train')
}
/** Put away, it comes up a little as she speaks of it. */
const up = (on: boolean) => set({ up: on ? 'letter' : null })
export const offersTrain = act(async (a) => {
  await pause(400, a)
  try {
    await tells('s14', a, {
      letter: () => {
        up(true)
        points(document.querySelector('.self-tab[data-of="letter"]'), -8)
      },
    })
  } finally {
    up(false)
  }
  asks([
    { label: 'Yes, the 10:30', run: tellsTrain },
    { label: 'Leave it as it is', run: () => goesOn.sea() },
  ])
})
const tellsTrain = act(async (a) => {
  const letter = letterNow()
  if (!letter) return rest()
  opens('letter')
  letter.turnTo('letter')
  hers('write', 'is telling the letter', { at: by(letter.elOf('come'), -60) })
  await pause(700, a)
  letter.open(false)
  const word = letter.tells('come', 'train', '10:30')
  const put = () => {
    word?.classList.add('on')
    points(word, 12)
  }
  await tells('s15', a, { ten: put })
  word?.classList.add('on')
  letter.keep('sophia', 'Says which train, from the weekend')
  note('The weekend has a train at 10:30, so the letter says it too')
  letter.open(true)
  rest()
  await pause(1500, a)
  goesOn.sea()
})
