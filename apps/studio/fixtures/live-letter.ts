// The letter, written for real (live/ask.mjs) with what the person said: gone over, written word by word on the page, and changed a part at a
// time, each time another version. How it moves is the simulated evening's (self-letter.ts); what it says is nobody's script.
import { adds, asks, cant, hers, herTo, note, opens, removes, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now, set } from '../src/next/self/store.ts'
import { GOES, Letter, type LetterContent, type Paragraph } from '../src/next/self/things/letter.ts'
import { act, by, check, doing, pause, points, stopper, type Going } from './self-act.ts'
import { ask, whyOf } from './live-ask.ts'
import { forgets } from './live-later.ts'
import { lines, turns } from './live-lines.ts'

/** How she says it, aloud or in writing (live-self.ts): what there is to say, and the sentence itself for whoever reads. */
export type Says = (aloud: string, written: string) => void
let says: Says = () => undefined
export const saysIt: Says = (aloud, written) => says(aloud, written)
export const saysBy = (is: Says): void => {
  says = is
}

/** They have paused, and all they said was understood: nothing is changed under their voice. */
let isQuiet: () => boolean = () => true
export const quietBy = (is: () => boolean): void => {
  isQuiet = is
}
const LONGEST = 20_000
export async function untilQuiet(a: Going): Promise<void> {
  for (const since = performance.now(); !isQuiet() && performance.now() - since < LONGEST;) await pause(80, a)
}

/** What was settled beside it, such as a plan: its days and places may be told in the letter (live-memory.ts). */
let facts: () => string = () => ''
export const factsBy = (is: () => string): void => {
  facts = is
}
type Content = Omit<LetterContent, 'paragraphs'> & { paragraphs: readonly Paragraph[] }
const contents = new WeakMap<Letter, Content>()
/** What is made of a letter, by its id: with that open, it is that letter they are at. */
const madeOf = new Map<string, Letter>()
export const isMadeOf = (id: string, letter: Letter): unknown => madeOf.set(id, letter)
let lastAt: Letter | null = null
/** The one that is open, or the one they were at last. */
export const letterNow = (): Letter | null => {
  const { things, open } = now()
  const all = things.filter((one) => one instanceof Letter)
  const at = all.find((one) => one.id === open) ?? madeOf.get(open ?? '') ?? lastAt
  lastAt = at && all.includes(at) ? at : (all.at(-1) ?? null)
  return lastAt
}
/** What it says now, as it is told to whoever changes it. */
export const paragraphsOf = (letter: Letter | null): readonly Paragraph[] => letter?.versions.at(-1)?.is ?? []
/** From the top to the bottom, as it stands on the page: what she says of it is read from here. */
const textOf = (letter: Letter) =>
  paragraphsOf(letter)
    .map(
      ({ parts, idea }, i) => `${String(i + 1)}. ${idea ? '(your own idea) ' : ''}${parts.map(({ t }) => t).join(' ')}`,
    )
    .join('\n')
export const isUnfinished = (): boolean => {
  const letter = letterNow()
  return letter !== null && letter.versions.length === 0
}

/** Asked while it goes on; stopped, it is no longer waited for. */
export async function waits<Is>(a: Going, run: (signal: AbortSignal) => Promise<Is>): Promise<Is> {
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
  forgets()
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
  hers('write', 'is going over what you told her', { acts: [stop(letter)] })
  const done = { is: false }
  const asked = waits(a, (signal) =>
    ask('write', { turns: turns(), lines: lines(), wish, facts: facts() }, signal),
  ).finally(() => {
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
  hers('write', 'is writing it', { acts: [stop(letter)], at: by(letter.next()?.word, 14) })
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
    short: 'Nothing you said is lost.',
    why,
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
export const orSays = (what: string, again: () => void, run: (a: Going) => Promise<void>, leaves?: () => void): void =>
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

/** She is at it still, or was stopped, and hears more of what it should say: from its first word again, with all of it. */
function writesAnew(letter: Letter, words: string): void {
  const content = contents.get(letter)
  if (!content) return rest()
  wish = `${wish}\n${words}`
  content.paragraphs = []
  letter.restart()
  goesOn()
}
/** Emptied by hand: it goes, as they left it. */
function emptied(letter: Letter, id: string): void {
  if (paragraphsOf(letter).length < 2)
    return cant('That is all there is of it', 'Without it the letter would be empty.')
  letter.takeOut(id)
  byYou(letter, 'You took a line out')
}
function byYou(letter: Letter, what: string): void {
  letter.keep('you', what)
  set({ part: null })
  letter.open(true)
  space.changed(letter, what, 'It’s your version now. The one before is kept.')
}
/** One place up or down, by hand. */
export function moves(id: string, step: -1 | 1): void {
  const letter = letterNow()
  const ids = paragraphsOf(letter).map((one) => one.id)
  const at = ids.indexOf(id)
  if (!letter || at < 0 || at + step < 0 || at + step >= ids.length) return
  letter.arrange(ids.toSpliced(at, 1).toSpliced(at + step, 0, id))
  byYou(letter, step < 0 ? 'You moved a line up' : 'You moved a line down')
  set({ part: id })
}

function opensNew(is: Omit<Content, 'id'>): Letter {
  many += 1
  const content: Content = { ...is, id: `letter-${String(many)}` }
  const letter = new Letter(space, content)
  contents.set(letter, content)
  letter.emptied = (id) => emptied(letter, id)
  letter.sends = true
  adds(letter)
  return letter
}
/** The same letter as before the page was left (live-kept.ts). */
export function letterAgain(name: string, paragraphs: readonly Paragraph[]): Letter {
  const letter = opensNew({ name, file: `${name}.txt`, card: `${name}.png`, paragraphs })
  letter.named(name)
  letter.keep('sophia', 'As you left it')
  letter.show(0)
  return letter
}
/** Written from what was said until now; stopped on the way, it goes on from there. */
export function writesLetter(words: string): void {
  wish = words
  const letter = opensNew({ name: 'A letter', file: 'A letter.txt', card: 'A card.png', paragraphs: [] })
  // It is the one they are at from here on, whichever was open.
  opens(letter.id)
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
      await untilQuiet(a)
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
const said = ({ parts }: Paragraph) => parts.map(({ t }) => t).join(' ')
/** It becomes what it has to be: what goes, goes; what stays goes to its place; and what is new or different is written there. */
async function becomes(letter: Letter, is: readonly Paragraph[], a: Going): Promise<void> {
  const was = new Map(paragraphsOf(letter).map((one) => [one.id, one]))
  const ids = is.map(({ id }) => id)
  for (const id of was.keys()) {
    if (ids.includes(id)) continue
    await goes(letter, id, a)
    letter.takeOut(id)
  }
  const [before, after] = [[...was.keys()], ids].map((all) => all.filter((id) => was.has(id) && ids.includes(id)))
  if (before?.join() !== after?.join()) {
    letter.arrange(ids)
    await pause(GOES, a)
  }
  for (const [at, one] of is.entries()) {
    const old = was.get(one.id)
    if (!old) await comes(letter.takesIn(one, ids[at - 1] ?? null), a)
    else if (said(old) !== said(one)) {
      await goes(letter, one.id, a)
      await comes(letter.replace(one.id, one.parts, one.idea), a)
    }
  }
}
const isSame = (one: readonly Paragraph[], other: readonly Paragraph[]) =>
  one.map((p) => `${p.id} ${said(p)}`).join('\n') === other.map((p) => `${p.id} ${said(p)}`).join('\n')
/** What she is at, while none of it is seen yet: told more, it is one wish, and one change. */
let asking: { how: string; part: string | null } | null = null
export const isAsking = (): boolean => asking !== null
export const leavesWish = (): void => {
  asking = null
}
/** Changed as it was asked, in one part or wherever it takes it; the rest is as it was. */
export function changes(words: string, only: string | null): void {
  const letter = letterNow()
  if (!letter) return rest()
  const how = asking ? `${asking.how}\n${words}` : words
  const part = asking && asking.part !== only ? null : only
  // Told while it is still being written: it is written anew, with that in it.
  if (letter.versions.length === 0) return writesAnew(letter, how)
  opens(letter.id)
  letter.turnTo('letter')
  letter.show(letter.versions.length - 1)
  const before = letter.versions.length
  const whole = { how, part }
  orSays(
    'change it',
    () => changes(how, part),
    async (a) => {
      asking = whole
      letter.open(false)
      set({ part })
      if (part) letter.changing(part, true)
      hers('write', part ? 'is changing that part' : 'is changing it', {
        at: part ? by(letter.wordsOf(part)[0], 10) : null,
        acts: [{ label: 'Stop', quiet: true, run: () => stopsChange(letter) }],
      })
      const asked = { turns: turns(), lines: lines(), letter: paragraphsOf(letter), part, how, facts: facts() }
      try {
        const { paragraphs, done, said: what } = await waits(a, (signal) => ask('change', asked, signal))
        await untilQuiet(a)
        asking = null
        if (isSame(paragraphsOf(letter), paragraphs)) return nothing(letter, done)
        await becomes(letter, paragraphs, a)
        letter.keep('sophia', what)
        note(done ? `${what} The rest is as it was` : `${what} It may not be all you asked for`, done ? 'ok' : 'no')
        changed(letter, what, done)
      } finally {
        if (part) letter.changing(part, false)
        // Only what takes its place goes on with the wish.
        if (!a.over) asking = null
        // Broken off on the way: it is as it was.
        if (letter.versions.length === before) letter.show(before - 1)
      }
    },
  )
}
function stopsChange(letter: Letter): void {
  asking = null
  doing(async () => {
    await Promise.resolve()
    letter.open(true)
    note('You stopped the change', 'stop')
    hers('stopped', 'stopped: you asked her to', {
      short: 'The letter is as it was.',
      acts: [{ label: 'OK', quiet: true, run: rest }],
    })
  })
}
/** One line only has to stand elsewhere: it goes there at once, and that it is what they asked is looked at while it does. */
const isGreeting = (one: Paragraph | undefined) => one !== undefined && /^(?:\S+ ){0,4}\S+,$/u.test(said(one))
export function puts(id: string, wanted: number, how: string): void {
  const letter = letterNow()
  const was = paragraphsOf(letter)
  // First of all is after the greeting.
  const place = wanted === 0 && isGreeting(was[0]) ? 1 : wanted
  const [ids, from] = [was.map((one) => one.id), was.findIndex((one) => one.id === id)]
  const to = ids.toSpliced(from, 1).toSpliced(place > from ? place - 1 : place, 0, id)
  // It is there already, or a wish before it isn't done yet: that takes more than a move.
  if (!letter || from < 0 || asking || to.join() === ids.join()) return changes(how, null)
  opens(letter.id)
  letter.turnTo('letter')
  letter.show(letter.versions.length - 1)
  const before = letter.versions.length
  orSays(
    'move it',
    () => changes(how, null),
    async (a) => {
      letter.open(false)
      const looked = waits(a, (signal) => ask('moved', { letter: was, ids: to, how }, signal))
      hers('write', 'is moving that line', { at: by(letter.wordsOf(id)[0], 10) })
      letter.arrange(to)
      try {
        const [{ done, said: what }] = await Promise.all([looked, pause(GOES, a)])
        if (!done) {
          letter.show(before - 1)
          return changes(how, null)
        }
        letter.keep('sophia', what)
        note(`${what} The rest is as it was`)
        changed(letter, what, true)
      } finally {
        if (letter.versions.length === before) letter.show(before - 1)
      }
    },
  )
}
/** Nothing is different: because it was so already, or because she did not get it done. Either is said as it is. */
function nothing(letter: Letter, isSo: boolean): void {
  letter.open(true)
  note(isSo ? 'Changed nothing: it was like that already' : 'Couldn’t make that change: the letter is as it was', 'no')
  rest()
  const stands = `This is how it really stands, from the top:\n${textOf(letter)}`
  if (isSo)
    says(
      `Nothing was changed, for it seems to be like that already. ${stands}\n\nSay in one sentence which line stands where they wanted it, and ask what they see differently.`,
      'It looks to me as if it is like that already. What do you see differently?',
    )
  else
    says(
      `You did not get that change done: the text is as it was. ${stands}\n\nSay so honestly in one sentence, and ask which line should go where. Do not claim that it is done.`,
      'I didn’t get that done: the letter is as it was. Which line should go where?',
    )
}
function changed(letter: Letter, what: string, done: boolean): void {
  letter.marksYours(true)
  letter.marksIdea(true)
  letter.open(true)
  set({ part: null })
  asks([
    { label: 'Yes', run: rest },
    { label: 'Put it back', run: undoes },
  ])
  const stands = `This is how it really stands now, from the top:\n${textOf(letter)}`
  if (done)
    says(
      `It is changed: ${what} ${stands}\n\nSay in one short sentence what is different, and ask whether this is closer. Say nothing of it that is not so.`,
      `${what} Is this closer?`,
    )
  else
    says(
      `Something is changed, but it is not all they asked for: ${what} ${stands}\n\nSay honestly in one or two short sentences what is different and that it is not all of it yet, and ask what is still missing.`,
      `${what} I’m not sure that is all you asked for. What is still missing?`,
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
