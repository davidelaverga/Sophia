// What changed in a project since this person last had it open (docs/plans/what-sophia-knows.md): what was decided, the reports that
// came out, the tasks that were finished and what was written in its room, by others where that is theirs to do. Only from the
// records and their own dates. Pure. New words, to be approved.
import type { MissionContext, Snapshot } from '@sophia/contracts'
import type { ProjectTask } from '../../api/vision.ts'
import { shortName } from '../voice/room-view.ts'

export interface Records {
  snapshot: Pick<Snapshot, 'artifacts' | 'discussion'> | undefined
  brief: Pick<MissionContext, 'decided'> | undefined
  tasks: readonly ProjectTask[]
}

type Kind = 'decision' | 'report' | 'done' | 'message'
export interface Change {
  kind: Kind
  /** What it is, said by itself. */
  words: string
}

/** Before what is counted: «New» was read as what there is to do. */
export const SINCE = 'Since your last visit: '

/** How many of a kind, one and more. */
const COUNTED: Readonly<Record<Kind, readonly [one: string, more: string]>> = {
  decision: ['1 decision', 'decisions'],
  report: ['1 report', 'reports'],
  done: ['1 task done', 'tasks done'],
  message: ['1 message', 'messages'],
}
const KINDS: readonly Kind[] = ['decision', 'report', 'done', 'message']

const after = (at: string | null | undefined, last: number) => at !== null && at !== undefined && Date.parse(at) > last

/** `me`: what one did oneself is no news. */
export function changedSince(last: number, me: string | null, { snapshot, brief, tasks }: Records): Change[] {
  const decided = (brief?.decided ?? []).filter(
    (d) => d.state === 'accepted' && after(d.decidedAt, last) && d.decidedBy !== me,
  )
  const reports = (snapshot?.artifacts ?? []).filter((v) => after(v.createdAt, last))
  const done = tasks.filter((t) => after(t.doneAt, last) && t.doneBy !== me)
  const messages = (snapshot?.discussion ?? []).filter((m) => after(m.createdAt, last) && m.actorId !== me)
  return [
    ...decided.map((d): Change => ({ kind: 'decision', words: `Decided: “${d.statement}”` })),
    ...reports.map((v): Change => {
      const title = `“${v.title?.trim() || 'Untitled report'}”`
      return { kind: 'report', words: (v.versionNumber ?? 1) > 1 ? `New version of ${title}` : `New report: ${title}` }
    }),
    ...done.map((t): Change => ({ kind: 'done', words: `Done: “${t.text}”` })),
    ...messages.map((m): Change => ({
      kind: 'message',
      words: m.authorName ? `New message from ${shortName(m.authorName)}` : 'New message',
    })),
  ]
}

/** One is said for what it is; more are counted, by what they are. Null with nothing new. */
export function changedWords(changes: readonly Change[]): string | null {
  const [only, ...others] = changes
  if (!only) return null
  if (others.length === 0) return only.words
  const counts = KINDS.flatMap((kind) => {
    const n = changes.filter((c) => c.kind === kind).length
    const [one, more] = COUNTED[kind]
    return n === 0 ? [] : [n === 1 ? one : `${String(n)} ${more}`]
  })
  return `${SINCE}${counts.join(', ')}`
}
