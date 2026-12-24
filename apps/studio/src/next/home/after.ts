// What comes after a meeting (docs/plans/what-sophia-knows.md), pure but for one line this device keeps: the service says when one
// meets next and forgets it once it is over, so Home keeps what it had there. It is told only where the project's own records have
// something of that time: a meeting nobody came to left nothing, and nothing is said of it. New words, to be approved.
import type { MissionContext, ProjectSummary, RoomSession, Snapshot } from '@sophia/contracts'

const KEY = 'sophia.home.met.v1.'
const MINUTE = 60_000
/** For so long after it, it is what one goes on from. */
export const LASTS = 3 * 24 * 60 * MINUTE
/** People come a little before it, and go on after it. */
const AROUND = { before: 15 * MINUTE, after: 90 * MINUTE }

export interface Met extends Pick<RoomSession, 'id' | 'title' | 'startsAt' | 'endsAt'> {
  projectId: string
}

type Store = Pick<Storage, 'getItem' | 'setItem'>
const store = (): Store | null => {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null
  } catch {
    return null
  }
}

const isMet = (v: unknown): v is Met =>
  typeof v === 'object' &&
  v !== null &&
  ['id', 'title', 'startsAt', 'endsAt', 'projectId'].every((k) => typeof Reflect.get(v, k) === 'string')

export function readMet(account: string, on = store()): readonly Met[] {
  try {
    const read: unknown = JSON.parse(on?.getItem(KEY + account) ?? '[]')
    return Array.isArray(read) ? read.filter(isMet) : []
  } catch {
    return []
  }
}

export function keepMet(account: string, met: readonly Met[], on = store()): void {
  try {
    on?.setItem(KEY + account, JSON.stringify(met))
  } catch {
    // Nothing is told of it once it is over.
  }
}

/** What there is to keep: each project's next one; and of those before, the ones that are over and not for long. One that isn't in
 * the list any more before its end was called off. */
export function meetsKept(was: readonly Met[], projects: readonly ProjectSummary[], now: number): readonly Met[] {
  const next = projects.flatMap(({ projectId, nextSession: s }): Met[] =>
    s ? [{ id: s.id, title: s.title, startsAt: s.startsAt, endsAt: s.endsAt, projectId }] : [],
  )
  const over = was.filter((m) => {
    const ended = Date.parse(m.endsAt)
    return !next.some((n) => n.projectId === m.projectId) && ended <= now && now - ended < LASTS
  })
  return [...next, ...over]
}

/** The last that is over, in a project of theirs that meets no more yet and where they may call the next. */
export function metLast(
  met: readonly Met[],
  projects: readonly ProjectSummary[],
  now: number,
): { met: Met; project: ProjectSummary } | null {
  const over = met
    .filter((m) => Date.parse(m.endsAt) <= now)
    .toSorted((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))
  for (const one of over) {
    const project = projects.find((p) => p.projectId === one.projectId)
    if (project && project.nextSession === null && project.role !== 'viewer') return { met: one, project }
  }
  return null
}

export interface Left {
  notes: number
  decisions: number
  messages: number
}

/** What the project's records have of that time; null where they have nothing of it. */
export function leftBy(
  { startsAt, endsAt }: Pick<Met, 'startsAt' | 'endsAt'>,
  brief: Pick<MissionContext, 'entries' | 'decided'> | undefined,
  snapshot: Pick<Snapshot, 'discussion'> | undefined,
): Left | null {
  const [from, to] = [Date.parse(startsAt) - AROUND.before, Date.parse(endsAt) + AROUND.after]
  const then = (at: string | null) => at !== null && Date.parse(at) >= from && Date.parse(at) <= to
  const left = {
    notes: (brief?.entries ?? []).filter((e) => e.state === 'current' && then(e.recordedAt)).length,
    decisions: (brief?.decided ?? []).filter((d) => d.state === 'accepted' && then(d.decidedAt)).length,
    messages: (snapshot?.discussion ?? []).filter((m) => then(m.createdAt)).length,
  }
  return left.notes + left.decisions + left.messages > 0 ? left : null
}

const some = (n: number, one: string, more: string) => (n === 0 ? [] : [n === 1 ? `1 ${one}` : `${String(n)} ${more}`])
/** «“First meeting” is over: 3 notes and 1 decision are saved.» What was only written is still in the project's chat. */
export function leftWords(title: string, { notes, decisions, messages }: Left): string {
  const kept = [...some(notes, 'note', 'notes'), ...some(decisions, 'decision', 'decisions')]
  const many = notes + decisions
  const over = `“${title}” is over:`
  if (many > 0) return `${over} ${kept.join(' and ')} ${many === 1 ? 'is' : 'are'} saved.`
  return `${over} ${some(messages, 'message', 'messages').join('')} ${messages === 1 ? 'is' : 'are'} in the chat.`
}

/** What is read, by what there is of it. */
export const readWords = ({ notes, decisions }: Left): string => {
  const [note, decision] = [notes === 1 ? 'note' : 'notes', decisions === 1 ? 'decision' : 'decisions']
  if (notes > 0 && decisions > 0) return `Read the ${note} and the ${decision}`
  return `Read the ${notes > 0 ? note : decision}`
}

export const AFTER = {
  title: 'When is the next one?',
  more: 'Press a time to schedule it. Everyone in the project sees it on their Home. No email is sent, and you can cancel it afterwards.',
  session: 'Team meeting',
  later: 'Skip for now',
} as const
