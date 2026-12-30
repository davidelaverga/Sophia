// Which pages are put to sleep, and what is said of all of them (docs/plans/she-goes-out.md). A page nobody looks at does nothing and uses nothing until one goes back to it;
// one that would lose something, or is still at something, stays awake, and it is said why. Nothing is ever closed by itself. Pure.
import type { Known } from './driver.ts'

export interface Stayed {
  id: string
  title: string
  is: Known
  /** When it was last seen, in milliseconds. */
  seen: number
}
/** So long unseen, or so many awake at once, before one is put to sleep. */
export const UNSEEN = 10 * 60_000
export const AWAKE = 6

/** Why it stays awake, as it is said; null where nothing keeps it. */
export function keptUp({ id, is }: Stayed, here: ReadonlySet<string>): string | null {
  if (here.has(id)) return 'you’re on it'
  if (is.isWritten) return 'you’ve written in it'
  if (is.sound === 'on') return 'it’s playing'
  if (is.asks !== '') return 'it asked you something'
  return is.loads ? 'it’s still loading' : null
}
/** Those that go to sleep now: the ones that weren't seen for long, and with too many awake the longest unseen. */
export function toSleep(all: readonly Stayed[], here: ReadonlySet<string>, now: number): readonly string[] {
  const awake = all.filter(({ is }) => !is.asleep).toSorted((a, b) => b.seen - a.seen)
  return awake
    .filter((one, nth) => keptUp(one, here) === null && (nth >= AWAKE || now - one.seen > UNSEEN))
    .map(({ id }) => id)
}

export const sizeOf = (mb: number): string =>
  mb < 1000 ? `${String(Math.round(mb))} MB` : `${(mb / 1000).toFixed(1)} GB`
export const pages = (n: number): string => (n === 1 ? '1 page' : `${String(n)} pages`)
/** More than this, and more than half of what all of them use, is said by itself. */
const HEAVY = 400
export function heaviest(all: readonly Stayed[]): Stayed | null {
  const most = all.toSorted((a, b) => b.is.uses - a.is.uses)[0]
  const sum = all.reduce((n, { is }) => n + is.uses, 0)
  return most && all.length > 1 && most.is.uses > HEAVY && most.is.uses > sum / 2 ? most : null
}
/** What there is, in a line. */
export function saysAll(all: readonly Stayed[]): string {
  const asleep = all.filter(({ is }) => is.asleep).length
  const uses = all.reduce((n, { is }) => n + is.uses, 0)
  const heavy = heaviest(all)
  const first = asleep === 0 ? `${pages(all.length)} open.` : `${pages(all.length)} open, ${String(asleep)} asleep.`
  const second =
    uses === 0 ? '' : heavy ? ` ${heavy.title} uses ${sizeOf(heavy.is.uses)}.` : ` They use ${sizeOf(uses)}.`
  return first + second
}
