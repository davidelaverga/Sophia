// The private aside on Home's leading card (design 02 section 2: a team fact plus something only this person is told).
// Pure, and built from the person's own list of needs only: what else waits on them in the same project. That list is
// theirs alone, so the line is private however shared the card's own record is. No model writes it and nothing is
// inferred: it counts kinds.
import type { Candidate, CandidateKind } from './candidates.ts'

const NOUN: Partial<Record<CandidateKind, readonly [string, string]>> = {
  decision: ['a decision', 'decisions'],
  permission: ['a permission', 'permissions'],
  guest: ['a guest at the door', 'guests at the door'],
  mention: ['a mention', 'mentions'],
}

const listed = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`

const counted = (count: number, [one, many]: readonly [string, string]): string =>
  count === 1 ? one : `${count} ${many}`

/**
 * What else waits on the person in the lead's own project, in one line: "Two more things wait on you in Finch: a
 * permission and a mention." Null when the lead is private, when nothing else waits there, or when it is not theirs.
 */
export function asideFor(lead: Candidate, all: readonly Candidate[]): string | null {
  if (lead.scope.kind !== 'project' || !lead.signals.mine) return null
  const project = lead.ref.projectId
  const others = all.filter((c) => c.id !== lead.id && c.signals.mine && c.ref.projectId === project && NOUN[c.kind])
  if (project === null || others.length === 0) return null
  const kinds = [...new Set(others.map((c) => c.kind))]
  const words = kinds.flatMap((kind) => {
    const noun = NOUN[kind]
    return noun ? [counted(others.filter((c) => c.kind === kind).length, noun)] : []
  })
  const lead_in = others.length === 1 ? 'One more thing waits' : `${others.length} more things wait`
  return `${lead_in} on you in ${lead.scope.title}: ${listed(words)}.`
}
