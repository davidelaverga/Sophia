// What the Home fixture page's API answers beyond the repository's own needs answer (fixture-api.ts `needsAnswer`):
// the pilot's query flags. Fictional people and the fixture project; nothing here reaches an account.
import type { ProjectSummary } from '@sophia/contracts'
import type { NeedFacts } from '../src/next/home/to-candidates.ts'
import { needsAnswer } from './fixture-api.ts'
import { PROJECT } from './data.ts'
import { PROJECT_NAME } from './demo.ts'

export interface HomeFlags {
  slow: boolean
  refuse: 401 | 403 | null
  empty: boolean
  unknown: boolean
  expired: boolean
  /** The mention's title is a web address. */
  url: boolean
  /** A private marker in a reply and a project marker in a decision (the I-5 check). */
  markers: boolean
  /** Fifteen seconds after the page opened, one more need (a mention) has arrived. */
  arrive: boolean
  /** The decision's deadline is fixed ninety seconds after the page opened, so it passes while Home is open. */
  ticking: boolean
  /** A second project whose room has people in it now. */
  room: boolean
  /** Nothing expires soon, and the guest waits in the second project (`projects=two`): each project has a possible lead. */
  split: boolean
  /** Ids of needs left out of the answer, so a page can show fewer. */
  without: readonly string[]
}

export function flagsOf(query: URLSearchParams): HomeFlags {
  const refuse = query.get('refuse')
  return {
    slow: query.get('slow') === '1',
    refuse: refuse === '401' ? 401 : refuse === '403' ? 403 : null,
    empty: query.get('empty') === '1',
    unknown: query.get('unknown') === '1',
    expired: query.get('expired') === '1',
    url: query.get('url') === '1',
    markers: query.get('markers') === '1',
    arrive: query.get('arrive') === '1',
    ticking: query.get('ticking') === '1',
    room: query.get('room') === '1',
    split: query.get('split') === '1',
    without: query.getAll('without'),
  }
}

export const FIXTURE_PROJECTS: ProjectSummary[] = [
  { projectId: PROJECT, title: PROJECT_NAME, role: 'editor', members: 3, room: null, nextSession: null, releases: [] },
]

/** A second fictional project with a room that is live: three people by name, and two more. */
export const LIVE_PROJECT: ProjectSummary = {
  projectId: '00000000-0000-4000-8000-0000000000ab',
  title: 'Atlas launch',
  role: 'editor',
  members: 6,
  room: { people: ['Ana Ruiz', 'Marco Pereira', 'Li Wei', 'Noor Haddad', 'Sam Okafor'], sophia: true },
  nextSession: null,
  releases: [],
}

/** The projects the page gives Home. */
export const projectsFor = (flags: HomeFlags): ProjectSummary[] =>
  flags.room ? [...FIXTURE_PROJECTS, LIVE_PROJECT] : FIXTURE_PROJECTS

const need = (id: string, title: string, expiresAt: string): Record<string, unknown> => ({
  id,
  kind: 'decision',
  title,
  projectId: PROJECT,
  projectTitle: PROJECT_NAME,
  expiresAt,
  detail: null,
  at: new Date(Date.parse(expiresAt) - 86_400_000).toISOString(),
  ref: { kind: 'work_decision', id: id.replace('decision:', ''), within: null, resourceId: null },
})

/** What the I-5 check seeds: a private word in Sophia's reply, and a project word in a decision of the project. */
export const PRIVATE_MARKER = 'PRIVATE-MARKER-7f3a'
export const PROJECT_MARKER = 'PROJECT-MARKER-91c2'

const START = Date.now()

const mention = (id: string, title: string, at: string): Record<string, unknown> => ({
  id,
  kind: 'mention',
  title,
  projectId: PROJECT,
  projectTitle: PROJECT_NAME,
  expiresAt: null,
  detail: 'Marco mentioned you',
  at,
  ref: { kind: 'contribution', id: id.replace('mention:', ''), within: '2.1', resourceId: null },
})

/** The needs the flags add to the repository's own answer. */
function added(flags: HomeFlags, now: number): Record<string, unknown>[] {
  const at = (ms: number) => new Date(now + ms).toISOString()
  return [
    ...(flags.expired
      ? [
          need('decision:two-hours', 'Is the launch copy final?', at(-2 * 3_600_000)),
          need('decision:five-days', 'Book the venue for Friday?', at(-5 * 86_400_000)),
        ]
      : []),
    ...(flags.arrive && now - START >= 15_000
      ? [mention('mention:late', 'A late arrival for the review', at(-1_000))]
      : []),
  ]
}

/** The second project the app's fixture page serves with `projects=two` (app.tsx). */
const SECOND = { projectId: '00000000-0000-4000-8000-00000000009a', projectTitle: 'Research notes' }

/** The repository's needs, with the flags' changes to them: a fixed deadline, the I-5 markers. */
function changed(flags: HomeFlags, needs: Record<string, unknown>[]): Record<string, unknown>[] {
  if (flags.split) return needs.map((n) => ({ ...n, expiresAt: null, ...(n['kind'] === 'guest' && SECOND) }))
  return needs.map((n) => {
    if (flags.url && typeof n['id'] === 'string' && n['id'].startsWith('mention:'))
      return { ...n, title: 'Read https://www.figma.com/file/abc?x=1 before Friday' }
    if (flags.ticking && n['id'] === 'decision:d1') return { ...n, expiresAt: new Date(START + 90_000).toISOString() }
    if (flags.markers && n['id'] === 'reply:t9') return { ...n, title: `Sophia replied: ${PRIVATE_MARKER}` }
    if (flags.markers && n['id'] === 'decision:d1') return { ...n, title: `Ship the retry ${PROJECT_MARKER}` }
    return n
  })
}

/** The needs answer for the wire, as the service would give it, with the flags that change it applied. */
export function answerFor(flags: HomeFlags, now: number, seen: ReadonlySet<string>) {
  const base = needsAnswer(now, true)
  if (flags.empty) return { ...base, needs: [] }
  const needs = [...changed(flags, base.needs), ...added(flags, now)]
  return {
    ...base,
    needs: needs.filter((n) => typeof n['id'] !== 'string' || !(seen.has(n['id']) || flags.without.includes(n['id']))),
  }
}

/**
 * A need of a kind the Studio does not know. The Studio's validator refuses such a need on the wire (the whole read
 * fails), so the page adds it after the validated read: this shows what Home does with one past the types.
 */
export const UNKNOWN_NEED: NeedFacts = {
  id: 'poll:p1',
  kind: 'poll',
  title: 'Pick a date for the review',
  projectId: PROJECT,
  projectTitle: PROJECT_NAME,
  expiresAt: null,
  detail: null,
  at: new Date().toISOString(),
  ref: { kind: 'poll', id: 'p1', within: null, resourceId: null },
}
