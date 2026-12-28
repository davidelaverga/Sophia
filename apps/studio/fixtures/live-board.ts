// She builds, designs, teaches and explains here with the board's own program (live-board-loads.ts): what was meant is understood by it, and what it
// makes lies on the same table as the letter and the trip, each a sheet (live-board-card.ts). Nothing of it is a script: what is not running on this
// computer is not there, and is said not to be.
import { adds, asks, note, opens, removes, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now, set, type Act } from '../src/next/self/store.ts'
import type { Point } from '../src/next/self/types.ts'
import { isThere, loads, type Voice } from './live-board-loads.ts'
import { LiveBoard, type Hands } from './live-board-card.ts'
import { atOf, kindOf, nameOf, type BoardKind } from './live-board-says.ts'
import type { Board, Piece, Round } from './live-board-types.ts'
import type * as said from './live-lines.ts'
import { begins, type AtWork } from './live-work.ts'

type Line = ReturnType<typeof said.lines>[number]
export interface Around extends Voice {
  /** She says it in writing, to whoever writes. */
  writes: (text: string) => void
  /** She answers what was said last in her own words, from what she is told here. */
  answers: (known: string) => void
  lines: () => readonly Line[]
}
let board: Board | null = null
let around: Around | null = null
/** How much of the talk it has heard of already. */
let heard = 0

export const hasBoard = (): boolean => board !== null
const cardOf = (p: Piece | null): LiveBoard | null => {
  const thing = p ? thingOf(`board-${p.id}`) : undefined
  return thing instanceof LiveBoard ? thing : null
}
const pieceOf = (id: string | null): Piece | null => {
  const thing = id === null ? undefined : thingOf(id)
  return thing instanceof LiveBoard ? thing.piece : null
}
export const isBoards = (id: string | null): boolean => pieceOf(id) !== null

/* ── What it makes lies here ── */
const hands: Hands = {
  picks: (p, n) => {
    const { mind } = board ?? {}
    mind?.chose(p, n, mind.choose(p, n))
  },
  repairs: (p) => {
    board?.pieces.repair(p, 'Please repair this.')
    board?.mind.pressed(`You are repairing “${p.title}”.`, p)
  },
  again: (p) => {
    board?.pieces.again(p)
    board?.mind.pressed(`You are trying again with “${nameOf(p)}”.`, p)
  },
  stops: (p) => board?.pieces.stop(p),
}
/** What runs for each, by what she is at with it: in her light and by her name, like all she does here. */
const works = new Map<string, AtWork>()
function working(p: Piece): void {
  const [at, is] = [atOf(p), works.get(p.id)]
  if (at !== null && !is) works.set(p.id, begins(nameOf(p)))
  if (at !== null) return works.get(p.id)?.step(at)
  is?.ends()
  works.delete(p.id)
}
/** Where her light is on the one that is open. */
const hand = (): Point | null => cardOf(pieceOf(now().open))?.place ?? null
let asked = 0
function sees(): void {
  asked = 0
  if (!board) return
  const { pieces } = board.pieces
  // Tried again from the start, it is another one: that one takes its place.
  for (const { id } of now().things) {
    const p = pieceOf(id)
    if (p && !pieces.includes(p)) removes(id)
  }
  for (const p of pieces) {
    if (!cardOf(p)) adds(new LiveBoard(space, board, p, hands, before.has(p.id)))
    cardOf(p)?.sees(now().open === `board-${p.id}`)
    working(p)
  }
  goesAlong()
  wonders()
  if (now().hand !== hand) set({ hand })
}
const soon = (): void => {
  asked ||= requestAnimationFrame(sees)
}
/** What it waits to be told is asked where everything is asked here. */
let wondered: unknown = null
let offered: readonly Act[] = []
function offers(choices: readonly Act[]): void {
  offered = choices
  asks(choices)
}
/** What a lesson asks before it is there: it can be answered already. */
function guesses(p: Piece, { answers }: Round): readonly Act[] {
  const guess = (n: number | 'skip') => () => void board?.mind.guessed(p, n)
  return [
    ...answers.map(({ text }, i) => ({ label: text, equal: true, run: guess(i) })),
    { label: 'Just show me', quiet: true, run: guess('skip') },
  ]
}
/** How many designs it shall be, where they have not said. */
const MANY: readonly Act[] = ['One direction', 'Three to choose from'].map((label) => ({
  label,
  equal: true,
  run: () => void board?.mind.type(`${label}.`),
}))
const isAsking = (p: Piece): boolean => p.lesson === true && p.versions.length === 0 && p.guess === undefined
function wonders(): void {
  if (!board) return
  const { mind, pieces } = board
  const lesson = pieces.pieces.find(isAsking)
  const round = lesson?.flow?.round ?? null
  const is = mind.inside.asked ?? round
  if (is === wondered) return
  wondered = is
  if (is !== null) return offers(lesson && round && is === round ? guesses(lesson, round) : MANY)
  // It is asked where it is by now, or it was answered.
  if (now().choices === offered) set({ choices: [] })
}

/* ── What is looked at ── */
let isHers = false
/** She brings it to the front. */
function brings(): void {
  if (!board) return
  sees()
  const id = `board-${String(board.pieces.at.focus)}`
  if (now().open === id || !thingOf(id)) return
  isHers = true
  opens(id)
  isHers = false
}
/** What she goes on to with it, such as the page built from a design, comes to the front in its place. */
let front: string | null = null
function goesAlong(): void {
  const { at } = board?.pieces ?? {}
  if (!at || at.focus === front) return
  front = at.focus
  if (at.view === 'open') brings()
}
let was: string | null = null
/** Opened by hand, it goes on where it was; and with anything else open, none of its pieces is before them. */
function follows(): void {
  const { open } = now()
  if (!board || open === was) return
  was = open
  const p = pieceOf(open)
  board.pieces.at.view = p ? 'open' : 'wall'
  if (p && !isHers && board.pieces.at.focus !== p.id) board.mind.went(p)
  soon()
}
const card = (p: Piece): LiveBoard => {
  const is = cardOf(p)
  if (!is) throw new Error('it is not on the table')
  return is
}

/* ── What was said ── */
const nameOfWho = ({ who }: Line): string => (who === 'you' ? 'Person' : 'Sophia')
/** All that was said before, so that “this” and “it” mean there what they mean here. */
function tellsBefore(): void {
  const lines = around?.lines() ?? []
  // The last one is what is asked now.
  if (!around?.talking())
    for (const line of lines.slice(heard, -1))
      board?.mind.said.push({ who: nameOfWho(line), text: line.text, end: 0, done: true, typed: true })
  heard = lines.length
}
/** It is the board's to understand, and to do. */
export function boardTakes(latest: string, id: string | null): void {
  if (!board) return
  tellsBefore()
  if (around?.talking()) void board.mind.handle(id, latest)
  else void board.mind.type(latest)
}
/** Some words of either, as they came: what she explains goes on by what was heard of it. */
export function boardHears(who: 'you' | 'sophia', delta: string, from: number, to: number): void {
  board?.mind.inside.on.words(who === 'you' ? 'Person' : 'Sophia', { delta, start_ms: from, end_ms: to })
}

/* ── What there is of it ── */
export interface BoardOn {
  kind: BoardKind
  name: string
  says: string
}
export function boardLies(id: string): BoardOn | null {
  const p = pieceOf(id)
  return p && board ? { kind: kindOf(p), name: nameOf(p), says: board.pieces.stateOf(p) } : null
}
/** What she is at with any of it, for whoever says “stop” or asks how far she is. */
export function boardWorks(): string | null {
  const p = board?.pieces.pieces.find((one) => board?.pieces.busy(one))
  return p ? `is at “${nameOf(p)}”: ${atOf(p) ?? ''}` : null
}

const THOUGHT = new Set(['decide', 'split', 'aim', 'program'])
function thinks(what: string, run: Promise<Response>): void {
  if (!THOUGHT.has(what)) return
  const is = begins('Taking in what you said', true)
  void run.then((r) => r.clone().text()).finally(is.ends)
}
/** The board it speaks of is this table, and what is done meanwhile waits by its name, under what is open. */
const here = (says: string): string =>
  says.replace('waits in the project', 'waits below').replaceAll(/\b(on|to|from|at) the board\b/gu, '$1 the table')
/** Written to, the board only makes things: what one asks about them is answered from what is known of the one that is open. */
const ASKS_ALOUD = 'I answer questions by voice'
function knownOf(p: Piece | null): string {
  if (!p || !board) return 'Answer what they said yourself, briefly.'
  const { pieces, tells } = board
  const all = [pieces.stateOf(p), pieces.facts(p), tells.know(p)?.words ?? p.text ?? ''].filter(Boolean).join('\n')
  return `Before them is “${nameOf(p)}”. This is all that is known of it, and nothing else may be claimed:\n${all.slice(0, 5000)}`
}
interface Last {
  pieces: readonly { id: string; next?: unknown }[]
  said: readonly object[]
  project?: object
}
const isLast = (is: unknown): is is Last =>
  typeof is === 'object' && is !== null && 'pieces' in is && Array.isArray(is.pieces) && 'said' in is
/** What it made before stays on the table, put away, for whoever comes back: the board keeps it on this computer. */
let before: ReadonlySet<string> = new Set()
async function wasThere({ ui, mind, pieces }: Board): Promise<void> {
  const last = await ui.ask('last', {}).catch(() => null)
  if (!isLast(last) || last.pieces.length === 0) return
  before = new Set(last.pieces.map(({ id }) => id))
  // What was still to come then is no thought of today's: she takes it up again only where they do.
  const quiet = last.pieces.map((one) => ({ ...one, next: [], settled: true, seen: true }))
  mind.goBackTo({ ...last, pieces: quiet, project: { ...last.project, planned: [] } })
  pieces.at.view = 'wall'
  front = pieces.at.focus
  soon()
}
/** It is there from here on, where it runs on this computer. */
export async function startBoard(is: Around): Promise<void> {
  if (!(await isThere())) return
  around = is
  board = await loads({ ...is, tell: (says, id, aloud) => is.tell(here(says), id, aloud) }, thinks)
  const { mind, pieces } = board
  const tells = pieces.io.news
  // What there is to say of what was done in it is told to her, and not to whoever reads.
  pieces.io.news = (p, text, kind) => {
    if (!is.talking() && (kind === 'said' || kind === 'changed'))
      is.answers(`This is what there is to say now: ${text}`)
    else tells(p, text, kind)
  }
  pieces.at.view = 'wall'
  pieces.io.changed = soon
  Object.assign(mind.io, {
    say: (text: string, who?: string) => {
      if (who !== undefined || is.talking()) return
      if (text.startsWith(ASKS_ALOUD)) is.answers(knownOf(pieceOf(now().open)))
      else is.writes(here(text))
    },
    view: brings,
    use: (p: Piece, steps: Parameters<LiveBoard['operates']>[0]) => card(p).operates(steps),
    round: (p: Piece, what: object) => card(p).round(what),
    fresh: (p: Piece) => card(p).fresh(),
  })
  await wasThere(board)
  window.setInterval(follows, 120)
  note('She can build, design and explain here')
  set({})
}
