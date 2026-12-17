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
}

export function flagsOf(query: URLSearchParams): HomeFlags {
  const refuse = query.get('refuse')
  return {
    slow: query.get('slow') === '1',
    refuse: refuse === '401' ? 401 : refuse === '403' ? 403 : null,
    empty: query.get('empty') === '1',
    unknown: query.get('unknown') === '1',
    expired: query.get('expired') === '1',
  }
}

export const FIXTURE_PROJECTS: ProjectSummary[] = [
  { projectId: PROJECT, title: PROJECT_NAME, role: 'editor', members: 3, room: null, nextSession: null, releases: [] },
]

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

/** The needs answer for the wire, as the service would give it, with the flags that change it applied. */
export function answerFor(flags: HomeFlags, now: number, seen: ReadonlySet<string>) {
  const base = needsAnswer(now, true)
  if (flags.empty) return { ...base, needs: [] }
  const at = (ms: number) => new Date(now + ms).toISOString()
  const extra = flags.expired
    ? [
        need('decision:two-hours', 'Is the launch copy final?', at(-2 * 3_600_000)),
        need('decision:five-days', 'Book the venue for Friday?', at(-5 * 86_400_000)),
      ]
    : []
  return { ...base, needs: [...base.needs, ...extra].filter((n) => typeof n.id !== 'string' || !seen.has(n.id)) }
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
