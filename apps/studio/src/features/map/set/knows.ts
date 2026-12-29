// What the room knows of its project, in the order it matters to whoever is in it (docs/plans/room-knows.md): what waits on
// them, what is held up, what is new since they were here, and what is under way; and before all of it whatever is being
// talked of. Only what the records say, each with the way to it. Pure; MeetingBoard.tsx has it on the board.
import { WAITS_ON_YOU } from '../../../app/yours.ts'
import { aboutIt, topicsOf } from '../../../app/about.ts'
import type { Came, CameLine, Opens } from '../../../app/came.ts'
import type { Stood } from '../map-changes.ts'
import type { Island, Piece, TaskPiece } from '../map-model.ts'
import type { Doing } from './board.ts'

export type Why = 'yours' | 'kept' | 'held' | 'done' | 'new' | 'moving' | 'rest'

/** Where a line goes: to what someone came for, or to what stays of what they said to Sophia (voice/Stays.tsx). */
export type Leads = Opens | { is: 'stays' }

export interface Known {
  key: string
  text: string
  /** What there is to say of it, in a word or two. */
  says: string
  why: Why
  /** It is what is being talked of. */
  about: boolean
  /** Where it is: a task on its board, or a report. */
  taskId: string | null
  artifactId: string | null
  /** It is answered here. */
  decisionId: string | null
  /** What someone came for, and where that is opened. */
  opens?: Leads
}

const ORDER: readonly Why[] = ['yours', 'kept', 'held', 'done', 'new', 'moving', 'rest']

/** What is otherwise than when this person last looked, by its key; nothing where that isn't known. */
export function newSince(stood: Stood | null, islands: readonly Island[]): ReadonlyMap<string, string> {
  if (!stood) return new Map()
  const said = (piece: Piece): string | null => {
    const was = stood[piece.key]
    if (piece.kind === 'report')
      return was === undefined ? 'New report' : was === `v${String(piece.versionNumber)}` ? null : 'New version'
    return piece.kind === 'task' && piece.standing === 'done' && was !== undefined && was !== 'done' ? 'Done' : null
  }
  return new Map(
    islands
      .flatMap((i) => [...i.tasks, ...i.results])
      .flatMap((piece) => {
        const says = said(piece)
        return says === null ? [] : [[piece.key, says] as const]
      }),
  )
}

const whyOf = (piece: Piece, done: ReadonlySet<string>, fresh: ReadonlyMap<string, string>): Why => {
  if (piece.kind === 'task' && piece.standing === 'yours') return 'yours'
  if (done.has(piece.key)) return 'done'
  if (piece.kind === 'task' && piece.standing === 'waiting') return 'held'
  if (fresh.has(piece.key)) return 'new'
  return piece.standing === 'moving' ? 'moving' : 'rest'
}

function saysOf(piece: Piece, why: Why, fresh: ReadonlyMap<string, string>): string {
  if (why === 'rest') return 'Being discussed'
  if (piece.kind !== 'task') return fresh.get(piece.key) ?? 'Under way'
  const { state, doer } = piece
  if (why === 'yours') return WAITS_ON_YOU
  if (why === 'moving') return doer ?? state
  if (why === 'new') return fresh.get(piece.key) ?? state
  // Whose it is, and not who is to look at it: «Ready for review, Sophia» was read both ways.
  if (state === 'Ready for review' && doer) return `${state}, by ${doer}`
  return [state, doer].filter(Boolean).join(', ')
}

/** A decision by its question; a plan that is only proposed by what it is for: they all ask the same, whether to begin. */
const textOf = (piece: Piece): string =>
  (piece.kind === 'task' && piece.decisionId && !piece.proposed && piece.asks) || piece.title

/** The piece that has most of what was said last; what was said before that is asked only where that is about none. */
function talkedOf(pieces: readonly Piece[], said: readonly string[]): string | null {
  for (const words of said) {
    const topics = topicsOf(words)
    const scored = pieces.map((p) => ({ key: p.key, of: aboutIt(topics, `${textOf(p)} ${p.title}`) }))
    const best = scored.toSorted((a, b) => b.of - a.of)[0]
    if (best && best.of > 0) return best.key
  }
  return null
}

export interface Told {
  /** What was under way in this call and is done now. */
  doing: readonly Doing[]
  fresh: ReadonlyMap<string, string>
  /** What was said a moment ago, the last first. */
  said: readonly string[]
  /** What was decided here, by this person, and what Sophia noted from them. */
  decided: readonly Known[]
}

const isTask = (piece: Piece): piece is TaskPiece => piece.kind === 'task'

export function knownIn(islands: readonly Island[], { doing, fresh, said, decided }: Told): Known[] {
  const pieces = islands.flatMap((i) => [...i.tasks, ...i.results])
  const done = new Set(doing.filter((d) => d.standing === 'done').map((d) => d.key))
  const talked = talkedOf(pieces, said)
  const all = pieces.map((piece): Known => {
    const why = whyOf(piece, done, fresh)
    return {
      key: piece.key,
      text: textOf(piece),
      says: saysOf(piece, why, fresh),
      why,
      about: piece.key === talked,
      taskId: isTask(piece) ? piece.id : null,
      artifactId: piece.kind === 'report' ? piece.artifactId : null,
      decisionId: isTask(piece) ? piece.decisionId : null,
      // One that somebody gave them is no part of a plan, and has an address of its own.
      ...(isTask(piece) && piece.todo && { opens: { is: 'task' as const, todoId: piece.id } }),
    }
  })
  return [...decided, ...all.filter((k) => k.why !== 'rest' || k.about)].toSorted(
    (a, b) => Number(b.about) - Number(a.about) || ORDER.indexOf(a.why) - ORDER.indexOf(b.why),
  )
}

/** What she noted from what this person said, or that she noted nothing. */
export const staysKnown = (text: string): Known => ({
  key: 'stays',
  text,
  says: 'See what she keeps',
  why: 'kept',
  about: false,
  taskId: null,
  artifactId: null,
  decisionId: null,
  opens: { is: 'stays' },
})

const lineOf = ({ key, text, says, opens }: CameLine): Known => ({
  key: `came:${key}`,
  text,
  says,
  why: 'new',
  about: false,
  taskId: null,
  artifactId: opens.is === 'report' ? opens.artifactId : null,
  decisionId: null,
  opens,
})

/** What someone came for has the board by itself: under its head nothing else would be true. */
export const cameLines = ({ lines }: Came): Known[] => lines.map(lineOf)

const SAID: Partial<Record<Why, readonly [one: string, more: string]>> = {
  yours: ['One thing waits on you', 'things wait on you'],
  held: ['One thing is held up', 'things are held up'],
  new: ['One thing is new', 'things are new'],
  moving: ['One thing is under way', 'things are under way'],
}

/** What matters most of all that, said before it; null with nothing to say. */
export function headOf(all: readonly Known[]): string | null {
  const why = ORDER.find((w) => SAID[w] && all.some((k) => k.why === w))
  const says = why && SAID[why]
  if (!says) return null
  const many = all.filter((k) => k.why === why).length
  return many === 1 ? says[0] : `${String(many)} ${says[1]}`
}
