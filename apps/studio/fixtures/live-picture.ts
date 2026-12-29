// The picture, painted for real for what the person wants to see: thought out from the talk and the letter, painted while they go on talking,
// looked at before anything is said of it, and put on the other side of the letter, so that the two are a card.
import { adds, asks, cant, hers, note, opens, removes, rest, turned } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now, set } from '../src/next/self/store.ts'
import type { Letter } from '../src/next/self/things/letter.ts'
import { ask, paints, whyOf, type Lettering, type Scene, type Seen } from './live-ask.ts'
import { letterNow, paragraphsOf, saysIt, waits } from './live-letter.ts'
import { isAwaited } from './live-later.ts'
import { lines } from './live-lines.ts'
import { isNewPicture } from './live-list-said.ts'
import { imageOf, Still, type Shot } from './live-still.ts'
import { handOf } from './live-words.ts'
import { by, doing, pause, stopper, type Going } from './self-act.ts'

/** On the letter that is there, or by itself: the one that is open, or the last. */
export function pictureNow(): Still | null {
  const all = now().things.filter((one) => one instanceof Still)
  const on = letterNow()?.picture
  return all.find((one) => one.id === now().open) ?? (on instanceof Still ? on : null) ?? all.at(-1) ?? null
}
const cardOf = (still: Still): Letter | null => (letterNow()?.picture === still ? letterNow() : null)

/** They want these apart: it isn't offered again. */
const keptApart = new WeakSet<Still>()
/** A picture that is there and not on the letter, and nobody said that it should not be. */
export function besideNow(letter: Letter | null): Still | null {
  const still = pictureNow()
  if (!letter || letter.two || !still || still.versions.length === 0 || keptApart.has(still)) return null
  return still
}
export function keepsApart(): void {
  const still = pictureNow()
  if (still) keptApart.add(still)
}

/* ── What is being painted, and what waits for it ── */
interface Job {
  still: Still
  wish: string
  /** It goes on the letter as soon as it is there. */
  on: boolean
}
let job: Job | null = null
/** She is at it, and it wasn't stopped. */
let paintsNow = false
let many = 0
export const isPainting = (): boolean => paintsNow
export const isStopped = (): boolean => job !== null && !paintsNow
function isDone(): void {
  job = null
  paintsNow = false
}

/** How a version of the letter came about where it was no word of it: so it is taken back as well. */
const made = new WeakMap<object, { how: 'on' | 'off' | 'painted'; still: Still }>()
function keeps(letter: Letter, how: 'on' | 'off' | 'painted', still: Still, what: string): void {
  letter.keep('sophia', what)
  const version = letter.versions.at(-1)
  if (version) made.set(version, { how, still })
}

/* ── Painted ── */
const brush = (still: Still) => () => {
  const r = still.picture.getBoundingClientRect()
  if (r.width === 0) return null
  const along = 0.5 + 0.42 * Math.sin(performance.now() / 420)
  return { x: r.left + r.width * along, y: r.top + r.height * Math.min(0.94, still.down) }
}
/** Before she paints she is over the paper already, and looks where what will be. */
const over = (still: Still) => () => {
  const r = still.picture.getBoundingClientRect()
  const t = performance.now() / 1000
  const [x, y] = [0.5 + 0.26 * Math.sin(t * 0.8), 0.46 + 0.2 * Math.sin(t * 1.3)]
  return r.width === 0 ? null : { x: r.left + r.width * x, y: r.top + r.height * y }
}
const stop = (still: Still) =>
  stopper(
    'the picture',
    'Nothing else was changed.',
    [
      { label: 'Paint it after all', run: () => goesOnPainting() },
      { label: 'Leave it', quiet: true, run: () => leaves(still) },
    ],
    () => {
      still.leaves()
      paintsNow = false
    },
  )
/** Asked aloud to stop, it is as if it had been pressed. */
export function stopsPainting(): void {
  if (job) stop(job.still).run()
}
/** Without a version of it there is nothing to see. */
function leaves(still: Still): void {
  still.leaves()
  if (still.versions.length === 0) removes(still.id)
  isDone()
  const letter = letterNow()
  if (now().open === null && letter) opens(letter.id)
  if (!isPainting()) rest()
}

/** They went on to something else after it was stopped: an empty paper isn't kept for it. */
export function dropsStopped(): void {
  if (!job || paintsNow) return
  if (job.still.versions.length === 0) removes(job.still.id)
  job = null
}

/** What is written on it, and how; the hand that writes it is there. */
async function lettered(still: Still, wish: string, a: Going): Promise<Lettering> {
  const { words } = still
  const asked = { lines: lines(), letter: paragraphsOf(letterNow()), picture: still.painted, now: words, wish }
  const is = await waits(a, (signal) => ask('lettering', asked, signal))
  await handOf(is.hand)
  return is
}
/** On the picture that is there: only the words change, and it takes a moment, not a new painting. */
export function wantsWords(wish: string): void {
  const still = pictureNow()
  if (!still || still.versions.length === 0) return wantsPicture(wish, true)
  const card = cardOf(still)
  opens(card?.id ?? still.id)
  card?.turnTo('picture')
  doing(async (a) => {
    try {
      hers('write', 'is writing on the picture', { at: brush(still) })
      const had = still.words !== null
      const is = await lettered(still, wish, a)
      const words = is.text.trim() === '' ? null : is
      if (!words && !had) {
        rest()
        return saysIt(
          'Nothing is written on the picture. Say so in a few words, and ask what it should say.',
          'Nothing is written on it. What should it say?',
        )
      }
      still.writesOn(words)
      await pause(1700, a)
      const what = words ? `“${words.text}” is on the picture` : 'Took the words off the picture'
      still.keep('sophia', what)
      if (card) keeps(card, 'painted', still, what)
      note(`${what}. The painting is as it was`)
      rest()
      saysIt(
        `${words ? `It is done: ${is.said}` : 'The words are off the picture.'} The painting itself was not touched. Say in one short sentence what is different, and nothing of the painting.`,
        words ? is.said : 'The words are off it.',
      )
    } catch (e) {
      if (a.over) throw e
      const why = whyOf(e)
      still.leaves()
      note(`Couldn’t write on the picture: ${why}`, 'no')
      hers('stuck', 'couldn’t write on it', {
        short: 'The picture is as it was.',
        why,
        acts: [
          { label: 'Try again', run: () => wantsWords(wish) },
          { label: 'Leave it', quiet: true, run: rest },
        ],
      })
      saysIt(`You could not write on the picture. The reason: ${why} Say so plainly in one sentence.`, '')
    }
  })
}

async function paintsOut({ still, wish }: Job, a: Going): Promise<{ scene: Scene; seen: Seen | null }> {
  hers('think', 'is thinking out the picture', { acts: [stop(still)], at: over(still) })
  const letter = paragraphsOf(letterNow())
  const asked = { lines: lines(), letter, wish, picture: still.painted || null }
  const scene = await waits(a, (signal) => ask('scene', asked, signal))
  if (scene.anew || still.versions.length === 0) still.named(scene.name)
  // Words are no part of the painting: they are thought out meanwhile, and written over it.
  const words =
    scene.words === '' ? null : lettered(still, `${wish}\nTo be written on it: ${scene.words}`, a).catch(() => null)
  hers('write', 'is painting it', { acts: [stop(still)], at: brush(still) })
  const was = scene.anew ? null : still.data
  // A half of it may be read later than the whole.
  let isWhole = false
  const comes = (half: string) => {
    void imageOf(half).then((image) => {
      if (!a.over && !isWhole) still.comes(image)
    })
  }
  const data = await waits(a, (signal) => paints({ paint: scene.paint, was: was ?? null }, comes, signal))
  isWhole = true
  hers('check', 'is looking at it once more', { at: brush(still) })
  // That nobody could look at it is no reason to throw it away: then she says what was meant to be in it.
  const [image, seen] = await Promise.all([
    imageOf(data),
    waits(a, (signal) => ask('seen', { picture: data, scene: scene.says }, signal)).catch((e: unknown) => {
      if (a.over) throw e
      return null
    }),
  ])
  still.is({ image, data, says: seen?.says ?? scene.says, words: still.words, parts: seen?.parts ?? [] })
  await pause(1300, a)
  const on = await words
  if (on) {
    still.writesOn(on.text === '' ? null : on)
    await pause(1700, a)
  }
  return { scene, seen }
}
/** The picture goes over to the letter, and is its other side. */
async function lands(letter: Letter, still: Still, a: Going): Promise<void> {
  opens(letter.id)
  hers('write', 'is putting the picture on the letter', { at: by(still.picture, -40) })
  set({ lands: still.id })
  await pause(760, a).finally(() => set({ lands: null }))
  removes(still.id)
  opens(letter.id)
  letter.join(still)
  keeps(letter, 'on', still, 'Made a card: the picture and the letter')
  note('Put the picture on the letter: it’s a card with two sides')
  await pause(900, a)
  letter.peeks()
}

const isLacking = (seen: Seen | null): string =>
  seen ? [seen.asked ? '' : seen.missing, seen.faults].filter(Boolean).join('; ') : ''
function told(still: Still, seen: Seen | null, isCard: boolean): void {
  const lacks = isLacking(seen)
  const where = isCard
    ? 'It is on the other side of their letter now, and they can turn the card over.'
    : 'It is beside them now.'
  if (lacks !== '') {
    note(`Painted it, but not all is as you asked: ${lacks}`, 'no')
    asks([
      { label: 'Paint it once more', run: () => wantsPicture(`Put this right: ${lacks}`, isCard) },
      { label: 'It’s fine like that', quiet: true, run: rest },
    ])
    return saysIt(
      `The picture is painted, and you looked at it. ${where} What is really in it: ${still.says} What is not as they asked: ${lacks}. Say both honestly in one or two short sentences, and ask whether you should paint it once more.`,
      `Here it is: ${still.says} But not all is as you asked: ${lacks}. Shall I paint it once more?`,
    )
  }
  const letter = letterNow()
  if (!isCard && letter && letter.versions.length > 0 && !letter.two) {
    asks([
      { label: 'Yes, put it on', run: () => joinsBoth() },
      {
        label: 'Keep them apart',
        quiet: true,
        run: () => {
          keepsApart()
          rest()
        },
      },
    ])
    return saysIt(
      `The picture is painted, and you looked at it. ${where} What is really in it: ${still.says} Say in one short sentence that it is there, and ask whether it should go on the other side of the letter.`,
      `Here it is: ${still.says} Shall I put it on the other side of the letter?`,
    )
  }
  rest()
  saysIt(
    `The picture is painted, and you looked at it. ${where} What is really in it: ${still.says} Say in one or two short sentences that it is there and what it shows, and ask whether they like it.`,
    `${isCard ? 'It’s a card now, and you can turn it over.' : 'Here it is.'} ${still.says} Do you like it?`,
  )
}

export function goesOnPainting(): void {
  const is = job
  if (!is) return rest()
  const { still } = is
  paintsNow = true
  const card = cardOf(still)
  if (card) {
    opens(card.id)
    card.turnTo('picture')
  } else {
    if (!now().things.includes(still)) adds(still)
    opens(still.id)
  }
  saysIt(
    'You are painting the picture now, beside them; it takes about half a minute. Say so in a few words, and that they can go on talking meanwhile.',
    '',
  )
  doing(async (a) => {
    try {
      const { seen } = await paintsOut(is, a)
      const letter = letterNow()
      const goesOnIt = !card && is.on && letter !== null && letter.versions.length > 0 && !letter.two
      still.keep('sophia', still.says)
      if (card) keeps(card, 'painted', still, 'Another picture on it')
      note(`Painted a picture: ${still.says}`)
      if (goesOnIt) await lands(letter, still, a)
      isDone()
      // What was asked for meanwhile comes now: no question of hers stands before it.
      if (isAwaited()) rest()
      else told(still, seen, card !== null || goesOnIt)
    } catch (e) {
      if (a.over) throw e
      const why = whyOf(e)
      still.leaves()
      note(`Couldn’t paint it: ${why}`, 'no')
      hers('stuck', 'couldn’t paint it', {
        short: 'The letter is as it was.',
        why,
        acts: [
          { label: 'Try again', run: goesOnPainting },
          { label: 'Leave it', quiet: true, run: () => leaves(still) },
        ],
      })
      saysIt(
        `You could not paint the picture. The reason: ${why} Say so plainly in one sentence. They can have you try again.`,
        '',
      )
      paintsNow = false
    }
  })
}
/** What they want to see. Told more of it while she is at it, she begins once more, with all of it. */
export function wantsPicture(words: string, on: boolean): void {
  if (job && paintsNow) {
    job.wish = `${job.wish}\n${words}`
    job.on ||= on
    return goesOnPainting()
  }
  // Of something else it is another one: the first stays as it is.
  let still = !on && isNewPicture(words) ? null : pictureNow()
  if (!still) {
    many += 1
    still = new Still(space, `picture-${String(many)}`)
  }
  job = { still, wish: words, on }
  goesOnPainting()
}

/* ── One thing of two, and two of one ── */
/** `then`: what goes on with the card, instead of only saying that it is one. */
export function joinsBoth(then: (() => void) | null = null): void {
  const [letter, still] = [letterNow(), pictureNow()]
  if (!letter || !still || letter.versions.length === 0 || still.versions.length === 0)
    return cant('There’s nothing to put together yet', 'It takes a letter and a picture.')
  if (letter.two) return cant('It is a card already', 'Say what the picture should show instead.')
  doing(async (a) => {
    keptApart.delete(still)
    await lands(letter, still, a)
    rest()
    if (then) return then()
    saysIt(
      'The picture is on the other side of the letter now: it is a card, and they can turn it over. Say so in one short sentence.',
      'It’s a card now. Turn it over.',
    )
  })
}
function apart(letter: Letter, still: Still): void {
  letter.apart()
  still.offCard()
  adds(still)
}
export function takesOff(): void {
  const [letter, still] = [letterNow(), pictureNow()]
  if (!letter || !still || letter.picture !== still) {
    if (!still) return rest()
    removes(still.id)
    note('Took the picture away')
    rest()
    return saysIt('The picture is gone. Say so in a few words.', 'It’s gone.')
  }
  opens(letter.id)
  keptApart.add(still)
  apart(letter, still)
  keeps(letter, 'off', still, 'Took the picture off')
  note('Took the picture off the letter')
  letter.open(true)
  rest()
  saysIt(
    'The picture is off the letter, and is kept by itself below. Say so in a few words.',
    'It’s only the letter again. The picture is kept below.',
  )
}
export function turnsOver(): void {
  const letter = letterNow()
  if (!letter?.two) return cant('It has only one side', 'With a picture on it, it can be turned over.')
  opens(letter.id)
  letter.turnTo(letter.faces ? 'letter' : 'picture')
  turned()
  rest()
  saysIt('The card is turned over, and they see its other side. Say so in two or three words.', 'There.')
}
/** The last thing that was done was to the picture: that is taken back; whether it was so. */
export function undoesPicture(): boolean {
  const still = pictureNow()
  if (still && now().open === still.id && still.versions.length > 1) {
    still.undo()
    note('It’s the picture from before again')
  } else {
    const letter = letterNow()
    const last = letter?.versions.at(-1)
    const was = last && made.get(last)
    if (!letter || !was) return false
    opens(letter.id)
    if (was.how === 'on') apart(letter, was.still)
    letter.undo()
    if (was.how === 'off') {
      removes(was.still.id)
      letter.join(was.still)
    }
    letter.open(true)
    note(was.how === 'painted' ? 'It’s the picture from before again' : 'It’s as it was before the last change')
  }
  set({ choices: [] })
  rest()
  saysIt(
    'The last change to the picture is taken back. Say in a few words that it is as before.',
    'It’s as it was before.',
  )
  return true
}

/** The same picture as before the page was left, by itself or on the other side of that letter (live-kept.ts). */
export async function pictureAgain(name: string, shot: Omit<Shot, 'image'>, letter: Letter | null): Promise<Still> {
  many += 1
  const still = new Still(space, `picture-${String(many)}`)
  const [image] = await Promise.all([imageOf(shot.data), shot.words && handOf(shot.words.hand)])
  still.named(name)
  still.is({ ...shot, image })
  still.keep('sophia', still.says)
  if (letter) {
    letter.join(still)
    letter.keep('sophia', 'As you left it')
  } else adds(still)
  return still
}
