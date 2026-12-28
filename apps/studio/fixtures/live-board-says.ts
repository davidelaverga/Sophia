// Where a piece of the board's stands, in few words: under it, by its name while it is put away, and for whoever decides what was meant. Only what was
// really tried is said to work (live-board-types.ts). Pure.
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
/** Until it has a name of its own it is called what it is. */
export const nameOf = (p: Piece): string => p.title || PLAIN[kindOf(p)]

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
  return p.state in AT ? (p.reading ?? AT[p.state] ?? '') : null
}
/** What does not work of it, as it was found when it was tried. */
export const faultOf = (broken: readonly string[]): string | null => broken[0] ?? null
function triedOf({ plan, ways }: PieceVersion): string {
  if (plan?.works === 'model') return 'Everything in it works'
  const good = (ways ?? []).filter(({ ok }) => ok).length
  if (good < 3) return good === 1 ? 'The way through it works' : 'Both ways through it work'
  return `All ${countOf(good).toLowerCase()} ways through it work`
}
function builtSays(p: Piece, v: PieceVersion | null, broken: readonly string[]): string {
  if (p.lost) return `The next version couldn’t be built. ${p.lost.why}`
  if (!v) return ''
  if (v.fresh) return 'You can try it already. I’m trying everything in it.'
  if (v.unchecked) return 'You can try it. I couldn’t finish checking it.'
  const fault = faultOf(broken)
  if (fault !== null) return `Something doesn’t work yet: ${fault}`
  return (v.ways ?? []).length > 0 ? `${triedOf(v)}.` : ''
}
/** What is true of it now, said under it. */
export function footOf(p: Piece, v: PieceVersion | null, broken: readonly string[]): string {
  if (p.state === 'stopped') return p.why.startsWith('while ') ? `It stopped ${p.why}` : p.why
  const at = atOf(p)
  if (at !== null && !v?.fresh) return `${at}…`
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
