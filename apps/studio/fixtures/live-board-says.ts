// Where a piece of the board's stands, in few words: under it, by its name while it is put away, and for whoever decides what was meant. Only what was
// really tried is said to work (live-board-types.ts). Pure.
import { checkSays } from '../src/next/self/things/check.ts'
import type { CheckIs } from '../src/next/self/things/record.ts'
import { asSaid } from './live-draft-says.ts'
import type { Piece, PieceVersion } from './live-board-types.ts'

const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six']
const countOf = (n: number): string => COUNT[n] ?? String(n)
/** What it is, for whoever has to tell it from the others (live/table.mjs). */
export type BoardKind = 'prototype' | 'lesson' | 'designs' | 'explanation' | 'report' | 'package'
export function kindOf({ kind, lesson }: Pick<Piece, 'kind' | 'lesson'>): BoardKind {
  if (kind === 'proto') return lesson ? 'lesson' : 'prototype'
  if (kind === 'explain') return 'explanation'
  return kind === 'report' || kind === 'package' ? kind : 'designs'
}
const PLAIN: Readonly<Record<BoardKind, string>> = {
  prototype: 'A prototype',
  lesson: 'A lesson',
  designs: 'A design',
  explanation: 'An explanation',
  report: 'A report',
  package: 'A package',
}
/** Until it has a name of its own it is called what it is built from, or what it is. */
export const nameOf = (p: Piece): string => p.title || p.design?.name || PLAIN[kindOf(p)]

/** What she is at with it. */
const AT: Readonly<Record<string, string>> = {
  reading: 'Reading what it needs',
  brief: 'Writing down what it has to be',
  painting: 'Painting it',
  planning: 'Working out what it has to do',
  building: 'Building it',
  testing: 'Trying everything in it',
  working: 'Looking into it',
  packing: 'Putting it together',
  explaining: 'Writing the page',
}
export function atOf(p: Piece): string | null {
  if (p.changing.length > 0) return 'Changing it'
  return p.state in AT ? (p.reading ? asSaid(p.reading) : (AT[p.state] ?? '')) : null
}
/** A piece as it was kept (live-board.ts): only what tells whether there is anything of it. */
export interface KeptPiece {
  id: string
  kind?: string
  state?: string
  versions?: readonly unknown[]
  directions?: readonly unknown[]
  text?: string
  pages?: { pages?: readonly unknown[] } | null
}
/** The page was left before there was anything of it. Nothing of that comes back: the board could say nothing of it, and would then fail at all that is asked. */
export function hasAny({ kind, state, versions = [], directions = [], text = '', pages }: KeptPiece): boolean {
  if (kind === 'explain') return (pages?.pages?.length ?? 0) > 0
  return state !== 'stopped' || versions.length > 0 || directions.length > 0 || text !== ''
}
/** What went wrong inside a program is no reason anyone understands; and what a service says of itself names accounts and models, which are nobody's to read. */
const INSIDE =
  /undefined|\bnull\b|is not (?:a function|defined|iterable)|JSON|token|Failed to fetch|NetworkError|reading '/iu
const REASONS: readonly (readonly [RegExp, string])[] = [
  [/\b401\b/u, 'OpenAI didn’t accept the key. Start the test again and type the key once more.'],
  [/quota|billing/iu, 'The account at OpenAI has no credit left.'],
  [/\b(?:429|5\d\d)\b/u, 'The service I use is too busy just now. Try it once more in a minute.'],
  [/\b400\b/u, 'The service I use refused this one. Said another way it may work.'],
  [/broke off|gave no answer/iu, 'It broke off before it was finished. Try it once more.'],
  [INSIDE, 'Nothing was changed. Try it once more, or say it another way.'],
]
export const plainWhy = (why: string): string => REASONS.find(([is]) => is.test(why))?.[1] ?? why
const FAILED = 'That did not work. '
const plainly = (says: string): string =>
  says.startsWith(FAILED) ? `That didn’t work. ${plainWhy(says.slice(FAILED.length))}` : says
const SPECIALIST =
  'A specialist works on it in the background, here a stand-in. The report comes in two or three minutes; go on with anything else.'
/**
 * What the board says, as it is said here: the board it speaks of is this table; who of her helpers does it is nothing the person has to know; and what is done
 * meanwhile waits by its name under what is open, unless it is that.
 */
export function told(says: string, open: string | null): string {
  const here = plainly(says)
    .replace(SPECIALIST, 'I’m working on it, and it takes a minute or two. We can go on with anything else meanwhile.')
    .replace(' In this test page a stand-in does it, not the real one.', '')
    .replace('waits in the project', 'waits below')
    .replaceAll(/\b(on|to|from|at) the board\b/gu, '$1 the table')
  return open !== null && here.includes(`“${open}”`) ? here.replace(' and waits below', '') : here
}
/** What it was at came out as it was meant to: only of that is she glad. */
export function wentWell(p: Piece): boolean {
  if (p.state === 'stopped' || p.lost) return false
  const v = p.versions[p.now]
  if (p.state === 'pick') return p.directions.some(({ picture64 }) => picture64 !== null)
  // What isn't built has no ways to be tried: it is there, or it isn't.
  if (!v) return p.state === 'ready' && p.kind !== 'proto'
  return !v.unchecked && (v.ways ?? []).every(({ ok }) => ok)
}
function triedOf({ plan, ways }: PieceVersion): string {
  if (plan?.works === 'model') return 'Everything in it works'
  const good = (ways ?? []).filter(({ ok }) => ok).length
  if (good < 3) return good === 1 ? 'The way through it works' : 'Both ways through it work'
  return `All ${countOf(good).toLowerCase()} ways through it work`
}
/** Whether it was tried, as a service would keep it (next/self/things/record.ts); null where there was nothing to try. */
export function checkOf(p: Piece, v: PieceVersion | null, broken: readonly string[]): CheckIs | null {
  if (!v) return null
  const tried = (v.ways ?? []).filter(({ ok }) => ok).map(({ name }) => name)
  if (v.fresh || p.state === 'testing') return { state: 'running', tried, left: [] }
  if (v.unchecked) return { state: 'partial', tried, left: [v.unchecked] }
  // What it is she has said already: it isn't said twice.
  if (broken.length > 0) return { state: 'failed', tried, left: [] }
  return (v.ways ?? []).length > 0 ? { state: 'passed', tried, left: [] } : null
}
function builtSays(p: Piece, v: PieceVersion | null, broken: readonly string[]): string {
  if (p.lost) return `The next version couldn’t be built. ${plainWhy(p.lost.why)}`
  const check = checkOf(p, v, broken)
  return v && check?.state === 'passed' ? `${triedOf(v)}.` : checkSays(check)
}
/** What is true of it now, said under it. */
export function footOf(p: Piece, v: PieceVersion | null, broken: readonly string[]): string {
  if (p.state === 'stopped') return p.why.startsWith('while ') ? `It stopped ${p.why}` : plainWhy(p.why)
  // What she is at stands by her name.
  if (atOf(p) !== null && p.state !== 'testing') return ''
  if (p.kind === 'proto') return builtSays(p, v, broken)
  if (p.state === 'pick')
    return p.directions.length > 1 ? 'Press the one you want, or tell me.' : 'Press it to have it built.'
  if (p.kind === 'package') return 'Nothing was sent. You take it along yourself.'
  return ''
}
/** By its name, while it is put away. */
export function newsOf(p: Piece, wasSeen: boolean): { says: string; isReady: boolean } | null {
  const at = atOf(p)
  if (at !== null) return { says: at, isReady: false }
  if (p.state === 'stopped') return { says: 'It stopped', isReady: false }
  return wasSeen ? null : { says: 'Ready', isReady: true }
}
/** Built, it looks as it did where it was tried; painted, it is the one they took, or the first. */
export function pictureIn(p: Piece, v: PieceVersion | null): string | null {
  if (v?.shot) return v.shot
  return p.versions.length > 0 ? null : (p.directions[p.picked ?? 0]?.picture64 ?? null)
}
/** What it is for, in a few words. */
export function goalOf(p: Piece, v: PieceVersion | null): readonly string[] {
  const goal = v?.plan?.goal ?? p.flow?.goal ?? p.directions[p.picked ?? 0]?.idea
  return goal ? [goal] : []
}
/** As a file may be called on any computer. */
export const nameFor = (name: string): string =>
  name
    .replaceAll(/[\\/:*?"<>|]+/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim() || 'From Sophia'
