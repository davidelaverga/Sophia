// What changed in a project since this person last had it open (docs/plans/what-sophia-knows.md): what was decided, the reports that
// came out, the tasks that were finished and what was written in its room, by others where that is theirs to do. Only from the
// records and their own dates. Pure. New words, to be approved.
import type { MissionContext, Snapshot } from '@sophia/contracts'
import type { ProjectTask } from '../../api/vision.ts'
import { SINCE as SINCE_THEN, type CameLine } from '../../app/came.ts'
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
  /** The same on the board of its project's room, for whoever comes for it. */
  line: CameLine
}

/** Before what is counted: «New» was read as what there is to do. */
export const SINCE = `${SINCE_THEN}: `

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
    ...decided.map((d): Change => {
      const says = d.decidedByName ? `Decided by ${shortName(d.decidedByName)}` : 'Decided'
      const line: CameLine = { key: d.id, text: d.statement, says, opens: { is: 'brief' } }
      return { kind: 'decision', words: `Decided: “${d.statement}”`, line }
    }),
    ...reports.map((v): Change => {
      const [text, again] = [v.title?.trim() || 'Untitled report', (v.versionNumber ?? 1) > 1]
      const opens = { is: 'report', artifactId: v.artifactId } as const
      return {
        kind: 'report',
        words: again ? `New version of “${text}”` : `New report: “${text}”`,
        line: { key: v.artifactId, text, says: again ? 'New version' : 'New report', opens },
      }
    }),
    ...done.map((t): Change => {
      const line: CameLine = { key: t.taskId, text: t.text, says: 'Done', opens: { is: 'task', todoId: t.taskId } }
      return { kind: 'done', words: `Done: “${t.text}”`, line }
    }),
    ...messages.map((m): Change => {
      const says = m.authorName ? `Message from ${shortName(m.authorName)}` : 'Message'
      const line: CameLine = { key: m.id, text: m.text, says, opens: { is: 'message', messageId: m.id } }
      return { kind: 'message', words: `New ${says.charAt(0).toLowerCase()}${says.slice(1)}`, line }
    }),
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

/** All of it on the board of the room; what was written there is one line, from the first of it. */
export function linesOf(changes: readonly Change[]): CameLine[] {
  const wrote = changes.filter((c) => c.kind === 'message').map((c) => c.line)
  const [first] = wrote
  if (!first || wrote.length === 1) return changes.map((c) => c.line)
  const all: CameLine = { ...first, text: `${String(wrote.length)} new messages`, says: 'In the chat' }
  return [...changes.filter((c) => c.kind !== 'message').map((c) => c.line), all]
}
