// Where the toy goes, in the evening at the table (table-story.ts): into a letter, with a day in the week to make it and the way there beside it;
// and all there is, spread out, to find one of them by its name.
import { hers, herTo, note, opens, opensWith, spreads } from '../src/next/self/acts.ts'
import { now } from '../src/next/self/store.ts'
import { by, pause, points, tells, writes, type Going } from './self-act.ts'
import { makesLetter, makesWeek, weekNow } from './table-made.ts'

/* ── It goes into a letter, and into the week ── */
async function writesLetter(a: Going): Promise<void> {
  const letter = makesLetter()
  opens('letter')
  hers('write', 'is writing to Inés', { at: by(letter.next()?.word, 14) })
  for (let next = letter.next(); next; next = letter.next()) {
    letter.writes(next.word)
    herTo(by(next.word, 14))
    await pause(/[.,?]$/u.test(next.word.textContent) ? 190 : 58, a)
  }
  if (letter.versions.length > 0) return
  letter.keep('sophia', 'The letter, with your words')
  letter.marksYours(true)
  note('Wrote to Inés. She doesn’t send it')
}
export async function tellsInes(a: Going): Promise<void> {
  const isNew = weekNow() === null
  await writesLetter(a)
  await pause(500, a)
  const week = makesWeek()
  opensWith('week')
  if (isNew) week.arrives('party')
  hers('check', 'is looking at your days')
  await pause(900, a)
  const arrives = (id: string) => () => {
    week.arrives(id)
    points(week.blockEl(id), -14)
  }
  await tells('z13', a, {
    saturday: arrives('make'),
    rains: () => {
      arrives('rain')()
      week.arrives('paint')
    },
    train: arrives('train'),
  })
  week.allArrive()
  if (isNew) week.keep('sophia', 'A day to make it, and the way there')
  note('Found Saturday the 9th to make it, and the train on the 15th')
}

/* ── Where was it? ── */
export async function finds(a: Going): Promise<void> {
  if (now().things.length < 2) {
    await writes('There’s nothing here yet. What shall we make?', a)
    return
  }
  spreads()
  await pause(300, a)
  await tells('z15', a)
}
