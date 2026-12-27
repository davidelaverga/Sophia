// How someone begins with Sophia (docs/plans/first-minute.md), pure: what they are working on, who with, and when they first meet.
// One thing at a time, each a record of theirs, and each seen on their Home as it is made. Where they are is known from the
// records and from one line this device keeps; whoever leaves in the middle finds it as they left it.
import type { ProjectSummary, SessionCreate } from '@sophia/contracts'
import { clock, dayLabel } from '../../app/time-words.ts'

const KEY = 'sophia.home.begin.v1.'

export interface Kept {
  projectId: string
  title: string
  step: 'people' | 'meets'
}
export type Begin = { step: 'project' } | Kept

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const store = (): Store | null => {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null
  } catch {
    return null
  }
}

export function readKept(account: string, on = store()): Kept | null {
  try {
    const is: unknown = JSON.parse(on?.getItem(KEY + account) ?? 'null')
    if (typeof is !== 'object' || is === null) return null
    const [projectId, title, step] = ['projectId', 'title', 'step'].map((k): unknown => Reflect.get(is, k))
    if (typeof projectId !== 'string') return null
    // What it is called is the list's to say, and stays off the device.
    const named = typeof title === 'string' ? title : ''
    return step === 'people' || step === 'meets' ? { projectId, title: named, step } : null
  } catch {
    return null
  }
}

export function keep(account: string, kept: Kept | null, on = store()): void {
  try {
    if (kept) on?.setItem(KEY + account, JSON.stringify({ projectId: kept.projectId, step: kept.step }))
    else on?.removeItem(KEY + account)
  } catch {
    // It lasts as long as the page.
  }
}

/** Where they are: with nothing yet, at the beginning; with what they made here, at what comes after it. */
export function beginOf(projects: readonly ProjectSummary[], kept: Kept | null): Begin | null {
  // Just made on this page, and not in the list that was read before it.
  if (projects.length === 0) return kept && kept.title !== '' ? kept : { step: 'project' }
  const project = projects.find((p) => p.projectId === kept?.projectId)
  if (!kept || !project) return null
  return kept.step === 'meets' && project.nextSession ? null : { ...kept, title: project.title }
}

const MINUTE = 60_000
const HOURS = [10, 16] as const
/** Nobody is called to meet sooner than this. */
const AHEAD = 45 * MINUTE
const LASTS = 45 * MINUTE

export interface Slot {
  label: string
  session: SessionCreate
}

const labelOf = (from: Date, now: Date) => `${dayLabel(from, now.getTime())}, ${clock(from)}`

/** The next times people usually meet at, on days they work: a press each. */
export function slotsFrom(now: Date, timeZone: string, title: string, most = 3): readonly Slot[] {
  const slots: Slot[] = []
  for (let day = 0; slots.length < most; day += 1)
    for (const hour of HOURS) {
      const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour)
      const works = from.getDay() !== 0 && from.getDay() !== 6
      if (!works || from.getTime() < now.getTime() + AHEAD || slots.length === most) continue
      const endsAt = new Date(from.getTime() + LASTS).toISOString()
      slots.push({
        label: labelOf(from, now),
        session: { title, startsAt: from.toISOString(), endsAt, timeZone },
      })
    }
  return slots
}

/** Those, and the one that was asked for and nobody has heard of: it stays, first, also once it is too near to be offered. */
export function slotsWith(slots: readonly Slot[], open: SessionCreate | null, now: Date): readonly Slot[] {
  if (!open || slots.some(({ session }) => session.startsAt === open.startsAt)) return slots
  return [{ label: labelOf(new Date(open.startsAt), now), session: open }, ...slots.slice(0, -1)]
}

/** New words, to be approved. */
export const BEGIN = {
  project: {
    title: 'What are you working on?',
    more: 'A project keeps your team’s meetings, tasks and reports in one place.',
    field: 'Name it, for example “Spring launch”',
    go: 'Create this project',
    going: 'Creating it…',
  },
  people: {
    title: 'Who works on it with you?',
    another: 'Anyone else?',
    more: 'They get an email right away, with a link to join the project.',
    field: 'teammate@company.com',
    label: 'Their email',
    go: 'Email them an invitation',
    going: 'Sending the invitation…',
    alone: 'I’m on my own for now',
    all: 'No one else',
    copy: 'Copy the link',
    copied: 'Link copied',
  },
  meets: {
    title: 'When is your first meeting?',
    more: 'Press a time to schedule it. Everyone in the project sees it on their Home. No email is sent, and you can cancel it afterwards.',
    session: 'First meeting',
    going: 'Scheduling it…',
    later: 'Skip for now',
  },
  /** With no reply: what isn't known, and that asking again is safe. */
  unsure: {
    project: 'We couldn’t confirm your project was created. Try again: it won’t make a duplicate.',
    people: 'We couldn’t confirm the invitation was sent. Try again: it won’t be sent twice.',
    meets: 'We couldn’t confirm the meeting was scheduled. Try again: it won’t make a duplicate.',
  },
  again: 'Try again',
} as const
/** What a project is for, once there is one and nobody said it. */
export const SAYS_FOR = {
  title: (title: string) => `Say what “${title}” is for`,
  more: 'Everyone in the project reads it, and so does Sophia. You can change it later.',
  field: 'For example: a new home page that brings us 50 trials a month',
  go: 'Save it for everyone',
  going: 'Saving it…',
  unsure: 'We couldn’t confirm it was saved. Try again: it won’t make a duplicate.',
  /** Beside its words, once it is. */
  done: 'Saved in the brief',
} as const
export const welcomes = (name: string) => `Welcome, ${name}`
export const isReady = (title: string) => `“${title}” is ready`
export const invited = (email: string) => `Invited ${email}`
export const unsentTo = (email: string) => `The email to ${email} wasn’t sent. Copy the link and send it yourself.`
