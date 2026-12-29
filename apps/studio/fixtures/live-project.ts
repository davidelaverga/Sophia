// The real Sophia with the person in one of their projects (docs/plans/sophia-in-projects.md): the talk went there with them, or began there. She is told what
// the page they look at has of it, as they come and as it changes, and answers from that; she can look, explain and go to things, and changes nothing. What is
// said there begins no work of hers: it isn't their own space. Where she is as she speaks is known by the names she says (src/next/room/names.ts).
import { frontNow, onFront, type InFront } from '../src/features/map/hers.ts'
import type { Island, Piece } from '../src/features/map/map-model.ts'
import { answerTo, type Answer } from '../src/next/room/answers.ts'
import { asksAbout, goesFor } from '../src/next/room/names.ts'
import { isHere } from '../src/next/room/tells.ts'
import { opensNamed } from '../src/next/home/talk/does.ts'
import { hers, note, rest } from '../src/next/self/acts.ts'
import { isInRoom } from '../src/next/self/elsewhere.ts'
import { doing } from './self-act.ts'
import { ask, whyOf } from './live-ask.ts'
import * as said from './live-lines.ts'
import * as voice from './live-voice.ts'

const SECTIONS: Readonly<Record<string, string>> = {
  studio: 'the Studio, whose board says what matters now',
  map: 'its Map, where the goals lie on a table',
  goals: 'its Goals',
  work: 'its Tasks, on a board',
  knowledge: 'its Knowledge, where the reports stand on shelves',
  updates: 'its Updates',
}
/** How one thing of it stands, by its title as it is on the page. */
function wordsOf(piece: Piece): string {
  if (piece.kind !== 'task')
    return `“${piece.title}” (${piece.kind === 'report' ? `report, ${piece.note}` : 'you are researching it'})`
  const { state, doer, asks, standing, waits } = piece
  const how = standing === 'yours' ? `waits on them${asks ? `, asking: “${asks}”` : ''}` : (waits ?? state)
  return `“${piece.title}” (${[how, doer && `with ${doer === 'Sophia' ? 'you' : doer}`].filter(Boolean).join(', ')})`
}
const goalOf = ({ title, done, total, tasks, results, goal }: Island): string =>
  `${goal ? `Goal “${title}”, ${String(done)} of ${String(total)} tasks done` : title}: ${[...tasks, ...results].map(wordsOf).join('; ')}.`

const RULES =
  'Nobody else hears you or sees this. Here you only look and explain: you change nothing, begin nothing, and write or plan nothing. What they want changed they press themselves, and you go to where that is. Your light goes to each thing as you say its title, so name things by the main words of their titles. Where there are more than two, say how many there are and name the first two; a number you say is always that of all of them. Speak in one or two short sentences. What is not in the project’s records you do not know: say so.'
/** What of the project she knows: only what the page before them has. */
export function projectWords(front: InFront): string {
  const where = `They are with you in their project “${front.title}”, and look at ${SECTIONS[front.view] ?? 'it'}.`
  const own = front.islands.flatMap(({ tasks }) => tasks.filter(({ standing }) => standing === 'yours'))
  const waits = `What waits on them, all of it: ${own.length === 0 ? 'nothing' : `${String(own.length)}, namely ${own.map(({ title }) => `“${title}”`).join(', ')}`}.`
  return [where, RULES, waits, ...front.islands.map(goalOf)].join('\n')
}

/** So much of it can be told at once. */
const MOST = 1500
function inParts(text: string): readonly string[] {
  const parts: string[] = []
  for (const line of text.split('\n')) {
    const last = parts.at(-1)
    if (last !== undefined && last.length + line.length < MOST) parts[parts.length - 1] = `${last}\n${line}`
    else parts.push(line)
  }
  return parts
}
let told = ''
/** She knows of it as they come, and again where it is another; the section by itself is one line. */
function tellsHer(): void {
  const front = frontNow()
  if (!front || !isInRoom() || !voice.isTalking() || !front.whole) return
  const all = projectWords(front)
  const [where = '', ...others] = all.split('\n')
  const is = others.join('\n')
  if (all === told) return
  const isKnown = told.endsWith(is)
  told = all
  for (const part of isKnown ? [where] : inParts(all)) voice.tells('knows', part)
}
/** It is told as soon as it is there, and once more as the voice begins. */
export function startProject(): void {
  let waits = 0
  onFront(() => {
    window.clearTimeout(waits)
    waits = window.setTimeout(tellsHer, 400)
  })
}
export function voiceBegins(): void {
  told = ''
  tellsHer()
}

const titlesOf = ({ stops }: Answer): string => {
  const all = (frontNow()?.islands ?? []).flatMap(({ id, title, tasks, results }) => [
    { key: id, title },
    ...tasks,
    ...results,
  ])
  return stops
    .flatMap((key) => all.find((one) => one.key === key)?.title ?? [])
    .map((title) => `“${title}”`)
    .join(', ')
}
/** While they still speak: as soon as it is known what they ask about she goes where that is, for she answers in the same moment. */
const SOON = 260
let hears = 0
export function hearsWords(latest: string): void {
  window.clearTimeout(hears)
  hears = window.setTimeout(() => goesWhere(latest), SOON)
}
function goesWhere(latest: string): Answer | null {
  const front = frontNow()
  const answer = front && answerTo(latest, front)
  if (!answer) return null
  asksAbout(answer.stops[0] ?? null)
  if (!isHere(answer)) goesFor(answer.view)
  return answer
}
/** What they said there, aloud, once it is all said; `id`: she handed it over, and waits to be told. */
export function hearsInProject(latest: string, id: string | null): void {
  const answer = goesWhere(latest)
  if (id === null) return
  if (!answer)
    return voice.tells(
      'says',
      'Nothing is begun for that here. Answer from the project’s records, briefly; or say plainly that you can’t do it here, and that you can go to where they do it themselves.',
      id,
    )
  const titles = titlesOf(answer)
  const is = answer.says === '' ? 'They see that section now.' : `The project’s records say: ${answer.says}`
  voice.tells(
    'says',
    `${is}${titles === '' ? '' : ` It is about: ${titles}.`} Say it in your own words, briefly, naming the first of them.`,
    id,
  )
}

/** «Open the onboarding pilot», on Home: she goes along, and says so before. */
export function opensProject(latest: string, id: string | null): boolean {
  const name = opensNamed(latest)
  if (name === null) return false
  note(`Opened “${name}”, because you asked`)
  if (voice.isTalking())
    voice.tells(
      'says',
      `They go into their project “${name}” now, and you go with them. Say so in one short sentence, and that only they will hear you there.`,
      id,
    )
  return true
}

/** What she writes comes a word after another, and she is at what it names meanwhile. */
const THINKS = 'is thinking'
export function writesInProject(text: string, writes: (text: string) => Promise<void>): void {
  said.wasSaid('you', text)
  if (voice.isTalking())
    return voice.tells('says', `They wrote this to you instead of saying it: “${text}” Answer it aloud, briefly.`)
  doing(async () => {
    hers('think', THINKS)
    const front = frontNow()
    try {
      const is = await ask('answer', { lines: said.lines(), letter: [], memory: front ? projectWords(front) : '' })
      hers('speak', 'is answering')
      await writes(is.text)
      rest()
    } catch (e) {
      const why = whyOf(e)
      note(`Couldn’t answer: ${why}`, 'no')
      hers('stuck', 'couldn’t answer', {
        short: why,
        acts: [
          { label: 'Try again', run: () => writesInProject(text, writes) },
          { label: 'Leave it', quiet: true, run: rest },
        ],
      })
    }
  })
}
