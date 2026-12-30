// Sample needs and projects for the tests of this folder: fictional people (Mara, Ines) and the project Finch.
import type { ProjectSummary } from '@sophia/contracts'
import type { NeedFacts } from './to-candidates.ts'

export const NOW = Date.parse('2026-12-17T12:00:00.000Z')
export const at = (minutes: number): string => new Date(NOW + minutes * 60_000).toISOString()
export const FINCH = '00000000-0000-4000-8000-0000000000aa'
export const PRIVATE_TEXT = 'PRIVATE-MARKER'

export const project = (over: Partial<ProjectSummary> = {}): ProjectSummary => ({
  projectId: FINCH,
  title: 'Finch',
  role: 'editor',
  members: 3,
  room: null,
  nextSession: null,
  releases: [],
  ...over,
})

const ref = (kind: string, id: string, within: string | null = null, resourceId: string | null = null) => ({
  kind,
  id,
  within,
  resourceId,
})

export function need(over: Partial<NeedFacts> & Pick<NeedFacts, 'id' | 'kind'>): NeedFacts {
  return {
    title: 'Something',
    projectId: FINCH,
    projectTitle: 'Finch',
    expiresAt: null,
    detail: null,
    at: at(-5),
    ref: ref('work_decision', 'x'),
    ...over,
  }
}

/** One of each kind the service sends. */
export const FIVE: NeedFacts[] = [
  need({
    id: 'permission:w1',
    kind: 'permission',
    title: 'Claude Code asks to run the export tests',
    ref: ref('work_wait', 'req-1', 'task-1', 'res-1'),
  }),
  need({
    id: 'guest:g1',
    kind: 'guest',
    title: 'Mara Quinn is in the lobby',
    at: at(-3),
    ref: ref('lobby_entry', 'g1'),
  }),
  need({
    id: 'decision:d1',
    kind: 'decision',
    title: 'Ship the retry with the hotfix?',
    expiresAt: at(20),
    ref: ref('work_decision', 'd1', 'task-3'),
  }),
  need({
    id: 'reply:t9',
    kind: 'reply',
    title: 'Sophia replied about the launch date',
    projectId: null,
    projectTitle: null,
    ref: ref('personal_turn', 't9'),
  }),
  need({
    id: 'mention:m1',
    kind: 'mention',
    title: 'Can you check the door plan before Friday?',
    detail: 'Ines mentioned you',
    ref: ref('contribution', 'msg-1', '2.1'),
  }),
]
