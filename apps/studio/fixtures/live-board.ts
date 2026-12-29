// She builds, designs, teaches and explains here with the board's own program (live-board-loads.ts): what was meant is understood by it, and what it
// makes lies on the same table as the letter and the trip, each a sheet (live-board-card.ts). Nothing of it is a script: what is not running on this
// computer is not there, and is said not to be.
import { adds, asks, glad, note, opens, removes, thingOf } from '../src/next/self/acts.ts'
import { isElsewhere } from '../src/next/self/elsewhere.ts'
import { space } from '../src/next/self/made.ts'
import { now, set, type Act } from '../src/next/self/store.ts'
import { isThere, loads, type Voice } from './live-board-loads.ts'
import { asItIs, canBeUsed, drawsCue, isFocus } from './live-board-cues.ts'
import type { Drawn } from './live-drawing.ts'
import { LiveBoard, type Hands } from './live-board-card.ts'
import { buildsFrom, isBuildSaid } from './live-build-said.ts'
import { atOf, hasAny, kindOf, nameOf, told, wentWell, type BoardKind, type KeptPiece } from './live-board-says.ts'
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
  if (!is) return
  is.ends()
  works.delete(p.id)
  if (wentWell(p)) glad()
}
/** What was thrown away: the board has it still, and it lies here no more. */
const away = new Set<string>()
export const boardAway = (): readonly string[] => [...away]
export function shows(id: string, isHere: boolean): void {
  const its = id.replace(/^board-/u, '')
  if (its === id) return
  if (isHere) away.delete(its)
  else away.add(its)
  soon()
}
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
  for (const p of pieces.filter(({ id }) => !away.has(id))) {
    if (!cardOf(p)) adds(new LiveBoard(space, board, p, hands, before.has(p.id)))
    cardOf(p)?.sees(now().open === `board-${p.id}`)
    working(p)
  }
  goesAlong()
  comesUp()
  wonders()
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
/**
 * What takes her a while and has the table to itself is seen from its first line; beside anything else it waits below, as the board means it to. On
 * Home there is no below.
 */
function comesUp(): void {
  const { pieces, at } = board?.pieces ?? {}
  const p = pieces?.findLast((one) => works.has(one.id))
  if (!p || !at || seen.has(p.id) || (now().open !== null && !isElsewhere())) return
  seen.add(p.id)
  at.focus = front = p.id
  brings()
}
/** Put away while she is at it, it stays there. */
const seen = new Set<string>()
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
/** «Build it», with a design before them. */
function builds(latest: string): boolean {
  const p = pieceOf(now().open)
  const nth = p && isBuildSaid(latest) ? buildsFrom(p) : null
  if (!p || nth === null) return false
  hands.picks(p, nth)
  return true
}
/** It is the board's to understand, and to do. */
export function boardTakes(latest: string, id: string | null): void {
  if (!board) return
  tellsBefore()
  if (builds(latest)) return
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
const here = (says: string): string => {
  const p = pieceOf(now().open)
  return told(says, p && nameOf(p))
}
/** Written to, the board only makes things: what one asks about them is answered from what is known of the one that is open. */
const ASKS_ALOUD = 'I answer questions by voice'
/** A sentence builds nothing: what she says she does has to be so. */
const NOTHING_BEGUN =
  'Nothing is begun by this answer: never say that you do, make, build or use something now, or that you will. If they want it done, say in a few words how they can say it.'
function knownOf(p: Piece | null): string {
  if (!p || !board) return `Answer what they said yourself, briefly. ${NOTHING_BEGUN}`
  const { pieces, tells } = board
  const all = [pieces.stateOf(p), pieces.facts(p), tells.know(p)?.words ?? p.text ?? ''].filter(Boolean).join('\n')
  return `Before them is “${nameOf(p)}”. This is all that is known of it, and nothing else may be claimed. ${NOTHING_BEGUN}\n${all.slice(0, 5000)}`
}
interface Last {
  pieces: readonly (KeptPiece & { next?: unknown })[]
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
  const quiet = last.pieces.filter(hasAny).map((one) => ({ ...one, next: [], settled: true, seen: true }))
  mind.goBackTo({ ...last, pieces: quiet, project: { ...last.project, planned: [] } })
  pieces.at.view = 'wall'
  front = pieces.at.focus
  soon()
}
/* ── As she draws ── */
/** She says something of it as she draws, and leaves some room between: so long after either of them was heard, and after she did last. */
const [QUIET, BETWEEN, MOST] = [2600, 6500, 5]
class Draws {
  private was: Drawn | null = null
  private said = { at: -Infinity, of: '', many: 0 }
  /** What of the page was told her was before them, last. */
  private focus: string | null = null
  private readonly is: Around
  constructor(is: Around) {
    this.is = is
  }
  /** What the board has her told, as it is here. */
  tell(says: string, id: string | null, aloud: boolean): void {
    if (isFocus(says)) this.focus = says
    const cue = asItIs(says, this.now)
    if (cue !== null) this.is.tell(here(cue), id, aloud)
  }
  private get now(): Drawn | null {
    return cardOf(pieceOf(now().open))?.drawing ?? null
  }
  /** Looked at every now and then. */
  goes(): void {
    const [drawn, last] = [this.now, this.was]
    this.was = drawn
    if (drawn?.isWhole && last && !last.isWhole) this.is.tell(canBeUsed(this.focus), null, false)
    if (!drawn || drawn.has.length === 0) this.said = { ...this.said, many: 0, of: '' }
    else if (!drawn.isWhole && drawn.before === 0 && this.is.talking()) this.speaks(drawn)
  }
  private speaks(drawn: Drawn): void {
    const [t, of, { at, many, of: last }] = [performance.now(), drawn.at ?? drawn.has.at(-1) ?? '', this.said]
    const spoke = board?.tells.io.sound().last ?? 0
    if (of === last || many >= MOST || t - at < BETWEEN || t - spoke < QUIET) return
    this.said = { at: t, of, many: many + 1 }
    this.is.tell(drawsCue(drawn), null, true)
  }
}
/** It is there from here on, where it runs on this computer. */
export async function startBoard(is: Around): Promise<void> {
  if (!(await isThere())) return
  around = is
  const draws = new Draws(is)
  board = await loads({ ...is, tell: (says, id, aloud) => draws.tell(says, id, aloud) }, thinks)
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
  window.setInterval(() => draws.goes(), 300)
  note('She can build, design and explain here')
  set({})
}
