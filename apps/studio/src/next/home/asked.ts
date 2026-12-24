// What waits on the person and is none of the service's needs (docs/plans/what-sophia-knows.md), pure: an invitation to a project,
// and what someone proposed for a project's brief. In the same words the invitation's email and the Brief have. New words, to be
// approved.
import type { MissionContext, MissionDecision, PendingInvitation, ProjectSummary } from '@sophia/contracts'
import type { Waits } from '../../features/home/given.ts'
import { inviterName } from '../../features/access/pending-invitations.ts'
import { pendingFocus, PROPOSAL_KIND } from '../../features/mission/mission-view.ts'
import { shortName } from '../../features/voice/room-view.ts'
import { PRIVATE } from './board-view.ts'

export const ASKED = {
  join: 'Join this project',
  joining: 'Joining…',
  joined: 'Joined',
  editor: 'You join as an editor: you can change its work and invite others.',
  viewer: 'You join as a viewer: you can see its work, but not change it.',
  accept: 'Accept it',
  accepting: 'Accepting it…',
  accepted: 'Accepted',
  read: 'Read it in the brief',
  means: 'Once accepted it is part of the project’s brief, for everyone in it.',
  reads: 'Its sources have to be checked first, in the project’s brief.',
  stale: 'The brief changed since this was proposed. Read both before you decide.',
} as const

const DAY = 86_400_000
const HOUR = 3_600_000
/** «Expires in 6 days», «Expires in 3 h». */
export function expiresIn(at: string, now: number): string {
  const left = Date.parse(at) - now
  if (left >= 2 * DAY) return `Expires in ${String(Math.floor(left / DAY))} days`
  if (left >= DAY) return 'Expires tomorrow'
  return left >= HOUR ? `Expires in ${String(Math.floor(left / HOUR))} h` : 'Expires within the hour'
}

export const invitationOf = (is: PendingInvitation, now: number): Waits => ({
  id: `invitation:${is.id}`,
  hers: false,
  words: is.inviter
    ? `${inviterName(is.inviter)} invited you to “${is.projectTitle}”`
    : `You’re invited to “${is.projectTitle}”`,
  where: PRIVATE,
  about: null,
  state: { tone: 'wait', words: expiresIn(is.expiresAt, now) },
  until: is.expiresAt,
  isNew: false,
})

const MOST = 150
/** As much of it as is read at once; all of it is in the brief. */
export function shortened(words: string, most = MOST): string {
  const all = words.trim().replace(/\s+/gu, ' ')
  if (all.length <= most) return all
  const cut = all.slice(0, most)
  const at = cut.lastIndexOf(' ')
  return `${cut.slice(0, at > most / 2 ? at : most).replace(/[\s,.;:]+$/u, '')}…`
}

/** Whether it can be accepted where it is shown, or why it is read in the brief first: as the Brief itself has it. */
export type May = 'accept' | 'stale' | 'sources'

export interface Proposed {
  waits: Waits
  projectId: string
  proposal: Pick<MissionDecision, 'id' | 'revision'>
  may: May
}

const mayOf = (brief: Pick<MissionContext, 'entries'>, is: MissionDecision): May => {
  if (is.stale) return 'stale'
  const cites = brief.entries.some((e) => e.roomOrigin !== undefined && is.supportingEntryIds.includes(e.id))
  return cites ? 'sources' : 'accept'
}

/** The newest proposal of a project's brief, for whoever may decide it; null with none. */
export function proposedIn(
  { projectId, title }: Pick<ProjectSummary, 'projectId' | 'title'>,
  brief: MissionContext | undefined,
  me: string | null,
): Proposed | null {
  const focus = brief?.capabilities.decide.available ? pendingFocus(brief) : null
  if (!brief || !focus) return null
  const { proposal, alternatives } = focus
  const by = proposal.proposedBy === me ? 'you' : proposal.proposedByName ? shortName(proposal.proposedByName) : null
  const who = by === null ? 'Waits for a yes' : `Proposed by ${by}`
  return {
    projectId,
    proposal,
    may: mayOf(brief, proposal),
    waits: {
      id: `proposal:${proposal.id}`,
      hers: false,
      words: `${PROPOSAL_KIND[proposal.kind]}: “${shortened(proposal.statement)}”`,
      where: title,
      about: projectId,
      state: { tone: 'wait', words: alternatives > 0 ? `${who}, 1 of ${String(alternatives + 1)}` : who },
      until: null,
      isNew: false,
    },
  }
}

/** After what runs out and whoever is waiting right now, and before what only waits to be read. */
export function among(waits: readonly Waits[], asked: readonly Waits[]): readonly Waits[] {
  const at = waits.findLastIndex(({ until, state }) => until !== null || state !== null) + 1
  return [...waits.slice(0, at), ...asked, ...waits.slice(at)]
}
