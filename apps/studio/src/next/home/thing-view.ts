// What is drawn on a thing on Home, from its record (Thing.tsx): the two ways a decision forks into, the command a tool
// asks to run, who stands at the door. Pure. It draws only what the record says, and nothing when it says nothing.
import type { Candidate } from './candidates.ts'

/** How many ways of a decision are drawn on its card; the larger view has them all. */
export const MOST_WAYS = 3
/** How tall each is, and the air between two: on the card, and as presses in the larger view. */
export const ON_CARD = { row: 38, between: 8 }
export const AS_PRESS = { row: 50, between: 10 }
/** The longest choice that is said whole on one line of the larger view. */
const LINE = 48
const TURN = 30
/** Where the ways begin, and how far the line runs before each. */
export const FORK = 46

export interface Way {
  label: string
  /** The line from where they part to this one. */
  d: string
}

export interface Ways {
  ways: Way[]
  /** How tall they are together. */
  h: number
  /** How many more there are. */
  more: number
}

/** Whether a decision's choices can stand at the ends of a line in the larger view: each said whole, on one line. */
export const parts = (labels: readonly string[]): boolean =>
  labels.length >= 2 && labels.length <= 5 && labels.every((label) => label.length <= LINE)

/** The ways a decision forks into: one line that parts, and arrives level at each. */
export function waysOf(labels: readonly string[], { row, between } = ON_CARD, most = MOST_WAYS): Ways {
  const shown = labels.slice(0, most)
  const h = shown.length * (row + between) - between
  const middle = h / 2
  const ways = shown.map((label, i) => {
    const y = i * (row + between) + row / 2
    const mid = FORK - TURN / 2 - 2
    return {
      label,
      d: `M5 ${String(middle)}H${String(FORK - TURN - 4)}C${String(mid)} ${String(middle)} ${String(mid)} ${String(y)} ${String(FORK)} ${String(y)}`,
    }
  })
  return { ways, h: Math.max(0, h), more: labels.length - shown.length }
}

/** What a tool asked, as the record says it: what it would do, and the very words it would run. */
export function askedOf(detail: string): { does: string | null; runs: string } {
  const cut = detail.indexOf(': ')
  if (cut <= 0 || cut > 40) return { does: null, runs: detail }
  return { does: detail.slice(0, cut), runs: detail.slice(cut + 2).trim() }
}

/** A person's initials, from the words that begin with their name; null when they don't begin with one. */
export function initialsOf(candidate: Pick<Candidate, 'sentence'>): string | null {
  const { sentence } = candidate
  // Where the sentence says which part is their name, that is it.
  const words = (sentence.filter((part) => part.strong).length > 0 ? sentence.filter((part) => part.strong) : sentence)
    .map((part) => part.text)
    .join('')
    .trim()
    .split(/\s+/)
  const named: string[] = []
  for (const word of words.slice(0, 2)) {
    if (!/^\p{Lu}/u.test(word)) break
    named.push(word)
  }
  // One word alone could begin any sentence: it is a name when what follows is what someone does.
  return named.length === 0 ? null : named.map((word) => String.fromCodePoint(word.codePointAt(0) ?? 32)).join('')
}
