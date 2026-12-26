// The letter, written for real (live/ask.mjs) with what the person said: gone over, written word by word on the page, and changed a part at a
// time, each time another version. How it moves is the simulated evening's (self-letter.ts); what it says is nobody's script.
import { adds, asks, cant, hers, herTo, note, opens, removes, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now, set } from '../src/next/self/store.ts'
import { Letter, type LetterContent, type Paragraph } from '../src/next/self/things/letter.ts'
import { act, by, check, doing, pause, points, stopper, type Going } from './self-act.ts'
import { ask, whyOf, type Changed } from './live-ask.ts'
import { lines, turns } from './live-lines.ts'

/** How she says it, aloud or in writing (live-self.ts): what there is to say, and the sentence itself for whoever reads. */
export type Says = (aloud: string, written: string) => void
let says: Says = () => undefined
export const saysBy = (is: Says): void => {
  says = is
}

type Content = Omit<LetterContent, 'paragraphs'> & { paragraphs: readonly Paragraph[] }
const contents = new WeakMap<Letter, Content>()
/** The one that is open, or the last one there is. */
export const letterNow = (): Letter | null => {
  const all = now().things.filter((one) => one instanceof Letter)
  return all.find((one) => one.id === now().open) ?? all.at(-1) ?? null
}
/** What it says now, as it is told to whoever changes it. */
export const paragraphsOf = (letter: Letter | null): readonly Paragraph[] => letter?.versions.at(-1)?.is ?? []
const textOf = (letter: Letter) =>
  paragraphsOf(letter)
    .map(({ parts, idea }) => `${idea ? '(your own idea) ' : ''}${parts.map(({ t }) => t).join(' ')}`)
    .join('\n')
export const isUnfinished = (): boolean => {
  const letter = letterNow()
  return letter !== null && letter.versions.length === 0
}

/** Asked while it goes on; stopped, it is no longer waited for. */
async function waits<Is>(a: Going, run: (signal: AbortSignal) => Promise<Is>): Promise<Is> {
  const stop = new AbortController()
  const looks = setInterval(() => {
    if (a.over) stop.abort()
  }, 60)
  try {
    return await run(stop.signal).catch((e: unknown) => {
      check(a)
      throw e
    })
  } finally {
    clearInterval(looks)
  }
}

let wish = ''
let many = 0
/** What she writes from, for as long as it is written. */
const QUOTES = 4
const quotesOf = () =>
  turns()
    .filter(({ text }) => text.split(' ').length > 5)
    .slice(-QUOTES)

function throwAway(letter: Letter): void {
  removes(letter.id)
  note('You threw the letter away')
  rest()
}
const stop = (letter: Letter) =>
  stopper('the letter', 'What’s written is kept.', [
    { label: 'Go on', run: goesOn },
    { label: 'Throw it away', quiet: true, run: () => throwAway(letter) },
  ])

/** Each of the lines it is written from is seen, one after another, while it is being thought out. */
async function goesOver(letter: Letter, a: Going, done: { is: boolean }) {
  const quotes = letter.quotes(quotesOf())
  await pause(200, a)
  for (const quote of quotes) {
    quote.classList.add('on')
    herTo(by(quote, 20))
    await pause(700, a)
    if (done.is) return
  }
}
async function thinksOut(letter: Letter, a: Going): Promise<void> {
  const content = contents.get(letter)
  if (!content || content.paragraphs.length > 0) return
  hers('write', 'is going over what you told her', { timed: true, acts: [stop(letter)] })
  const done = { is: false }
  const asked = waits(a, (signal) => ask('write', { turns: turns(), lines: lines(), wish }, signal)).finally(() => {
    done.is = true
  })
  const [is] = await Promise.all([asked, goesOver(letter, a, done)])
  content.paragraphs = is.paragraphs
  letter.named(is.name)
  // Its words are there now, each with its place, and none is seen; the lines it comes from stay over it until they are used.
  letter.restart()
  for (const quote of letter.quotes(quotesOf())) quote.classList.add('on')
  set({ things: [...now().things] })
  await pause(60, a)
}

const isEnd = (word: HTMLElement) => /[.,!?:]$/u.test(word.textContent)
async function writesOut(letter: Letter, a: Going): Promise<void> {
  hers('write', 'is writing it', { timed: true, acts: [stop(letter)], at: by(letter.next()?.word, 14) })
  let paragraph = ''
  for (let next = letter.next(); next; next = letter.next()) {
    if (paragraph !== '' && next.paragraph !== paragraph) await pause(170, a)
    ;({ paragraph } = next)
    if (next.quote) {
      letter.goes(next.quote, next.word)
      await pause(420, a)
      next.quote.classList.remove('on')
    }
    letter.writes(next.word)
    herTo(by(next.word, 14))
    await pause(46 + (isEnd(next.word) ? 150 : 0), a)
  }
  letter.quotes([])
}

/** It broke off, and why; what there is of it stays. */
function breaksOff(what: string, e: unknown, again: () => void, leaves: () => void = rest): void {
  const why = whyOf(e)
  note(`Couldn’t ${what}: ${why}`, 'no')
  hers('stuck', `couldn’t ${what}`, {
    why: `${why} Nothing you said is lost.`,
    acts: [
      { label: 'Try again', run: again },
      { label: 'Leave it', quiet: true, run: leaves },
    ],
  })
  // In writing it stands by her name already.
  says(
    `You could not ${what}. The reason: ${why} Say so plainly in one sentence, and that nothing is lost. They can have you try again.`,
    '',
  )
}
/** Only what stops it by hand goes on up: anything else is said where it is. */
const orSays = (what: string, again: () => void, run: (a: Going) => Promise<void>, leaves?: () => void): void =>
  doing(async (a) => {
    try {
      await run(a)
    } catch (e) {
      if (a.over) throw e
      breaksOff(what, e, again, leaves)
    }
  })

const ideaOf = (letter: Letter) => paragraphsOf(letter).find(({ idea }) => idea)
function finished(letter: Letter): void {
  letter.keep('sophia', 'With what you told her')
  letter.marksYours(true)
  letter.marksIdea(true)
  letter.open(true)
  const idea = ideaOf(letter)
  const of = idea?.parts.map(({ t }) => t).join(' ') ?? ''
  note(idea ? 'Wrote it. One part is her own idea, and marked' : 'Wrote it, with nothing you didn’t say or mean')
  if (idea) points(letter.elOf(idea.id), -8)
  const marked = letter.marked ? ' What is in their own words is marked.' : ''
  const yours = letter.marked ? ' What’s in your own words is marked.' : ''
  if (!idea) {
    rest()
    says(
      `The text is finished and they see it. It says:\n${textOf(letter)}\n\nSay in one or two short sentences that it is there.${marked} Ask whether it sounds like them.`,
      `Here it is.${yours} Does it sound like you?`,
    )
    return
  }
  asks([
    { label: 'Keep it', run: () => keepsIdea(letter) },
    { label: 'Take it out', run: () => takesOut(idea.id) },
  ])
  says(
    `The text is finished and they see it. It says:\n${textOf(letter)}\n\nSay in two short sentences that it is there.${marked} Say too that one part is your own idea, namely: “${of}” Ask whether it may stay or should come out.`,
    `Here it is.${yours} And one part is my own idea: “${of}” Keep it, or take it out?`,
  )
}

/** Written from what was said until now; stopped on the way, it goes on from there. */
export function writesLetter(words: string): void {
  wish = words
  many += 1
  const content: Content = {
    id: `letter-${String(many)}`,
    name: 'A letter',
    file: 'A letter.txt',
    card: 'A card.png',
    paragraphs: [],
  }
  const letter = new Letter(space, content)
  contents.set(letter, content)
  adds(letter)
  goesOn()
}
export function goesOn(): void {
  const letter = letterNow()
  if (!letter || letter.versions.length > 0) return rest()
  opens(letter.id)
  says('You are writing it now, beside them. Say so in a few words, and that they can go on talking meanwhile.', '')
  const leaves = () => (letter.next() ? rest() : throwAway(letter))
  orSays(
    'write it',
    goesOn,
    async (a) => {
      await thinksOut(letter, a)
      await writesOut(letter, a)
      finished(letter)
    },
    leaves,
  )
}

export function keepsIdea(letter = letterNow()): void {
  const idea = letter && ideaOf(letter)
  if (!letter || !idea) return rest()
  opens(letter.id)
  letter.acceptIdea(idea.id)
  letter.open(true)
  note('You kept her idea')
  rest()
  says('They keep your idea: it is theirs now. Say one short sentence, no question.', 'Good, it stays.')
}

async function goes(letter: Letter, id: string, a: Going): Promise<void> {
  for (const word of letter.wordsOf(id).toReversed()) {
    word.classList.remove('on')
    herTo(by(word, 8))
    await pause(14, a)
  }
}
export function takesOut(id: string): void {
  const letter = letterNow()
  if (!letter) return
  if (paragraphsOf(letter).length < 2)
    return cant('That is all there is of it', 'Without it the letter would be empty.')
  opens(letter.id)
  orSays(
    'take it out',
    () => takesOut(id),
    async (a) => {
      hers('write', 'is taking that part out', { at: by(letter.wordsOf(id)[0]) })
      await goes(letter, id, a)
      letter.takeOut(id)
      letter.keep('sophia', 'Took out a part')
      set({ part: null })
      note('Took a part out of the letter')
      letter.open(true)
      rest()
      says(`That part is out. The text now:\n${textOf(letter)}\n\nSay in a few words that it is out.`, 'It’s out.')
    },
  )
}

async function comes(words: readonly HTMLElement[], a: Going): Promise<void> {
  for (const word of words) {
    word.classList.add('on')
    herTo(by(word, 14))
    await pause(44, a)
  }
}
async function puts(letter: Letter, { after, ...one }: Changed, a: Going): Promise<void> {
  if (after !== undefined) return comes(letter.takesIn(one, after), a)
  await goes(letter, one.id, a)
  await comes(letter.replace(one.id, one.parts, one.idea), a)
}
/** Changed as it was asked, in one part or wherever it takes it; the rest is as it was. */
export function changes(how: string, part: string | null): void {
  const letter = letterNow()
  if (!letter || letter.versions.length === 0) return rest()
  opens(letter.id)
  letter.turnTo('letter')
  letter.show(letter.versions.length - 1)
  const before = letter.versions.length
  orSays(
    'change it',
    () => changes(how, part),
    async (a) => {
      letter.open(false)
      set({ part })
      if (part) letter.changing(part, true)
      hers('write', part ? 'is changing that part' : 'is changing it', {
        timed: true,
        at: part ? by(letter.wordsOf(part)[0], 10) : null,
        acts: [{ label: 'Stop', quiet: true, run: () => stopsChange(letter) }],
      })
      const asked = { turns: turns(), lines: lines(), letter: paragraphsOf(letter), part, how }
      try {
        const { changes: all, out, said } = await waits(a, (signal) => ask('change', asked, signal))
        if (all.length + out.length === 0) return nothing(letter, said)
        for (const id of out) {
          await goes(letter, id, a)
          letter.takeOut(id)
        }
        for (const one of all) await puts(letter, one, a)
        letter.keep('sophia', said)
        note(`${said} The rest is as it was`)
        changed(letter, said)
      } finally {
        if (part) letter.changing(part, false)
        // Broken off on the way: it is as it was.
        if (letter.versions.length === before) letter.show(before - 1)
      }
    },
  )
}
function stopsChange(letter: Letter): void {
  doing(async () => {
    await Promise.resolve()
    letter.open(true)
    note('You stopped the change', 'stop')
    hers('stopped', 'stopped: you asked her to', {
      why: 'The letter is as it was.',
      acts: [{ label: 'OK', quiet: true, run: rest }],
    })
  })
}
function nothing(letter: Letter, said: string): void {
  letter.open(true)
  note(`Changed nothing. ${said}`, 'no')
  rest()
  says(`Nothing was changed, because: ${said} Say so in one sentence.`, said)
}
function changed(letter: Letter, said: string): void {
  letter.marksYours(true)
  letter.marksIdea(true)
  letter.open(true)
  set({ part: null })
  asks([
    { label: 'Yes', run: rest },
    { label: 'Put it back', run: undoes },
  ])
  says(
    `It is changed: ${said} The text now:\n${textOf(letter)}\n\nSay in one short sentence what is different, and ask whether this is closer.`,
    `${said} Is this closer?`,
  )
}
/** The last version goes, whoever made it. */
export function undoes(): void {
  const letter = letterNow()
  if (!letter || letter.versions.length < 2) return cant('There’s nothing to put back', 'It is as she first wrote it.')
  opens(letter.id)
  letter.undo()
  letter.open(true)
  set({ part: null, choices: [] })
  note('It’s as it was before the last change')
  rest()
  says(
    `The last change is taken back. The text now:\n${textOf(letter)}\n\nSay in a few words that it is as before.`,
    'It’s as it was before.',
  )
}
export const shows = act(async () => {
  await Promise.resolve()
  const letter = letterNow()
  if (!letter) return rest()
  rest()
  opens(letter.id)
  letter.open(letter.versions.length > 0)
})
