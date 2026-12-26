// What waits on the person and is none of the service's needs (docs/plans/what-sophia-knows.md), pure: an invitation to a project,
// and what someone proposed for a project's brief. In the same words the invitation's email and the Brief have. New words, to be
// approved.
import type { MissionContext, MissionDecision, PendingInvitation, ProjectSummary } from '@sophia/contracts'
import type { Waits } from '../../features/home/given.ts'
import { inviterName } from '../../features/access/pending-invitations.ts'
import { citesLine, pendingFocus, PROPOSAL_KIND } from '../../features/mission/mission-view.ts'
import { shortName } from '../../features/voice/room-view.ts'

export const ASKED = {
  // «Join» was read as going into a call.
  join: 'Accept the invitation',
  joining: 'Accepting it…',
  joined: 'Joined',
  joinedSays: 'Joined. It’s among your projects now.',
  // As the service has it: only an admin adds members (0010).
  editor: 'You’ll be an editor: you can change what’s in the project. Only its admins can add people to it.',
  viewer: 'You’ll be a viewer: you can see what’s in the project, but not change it.',
  accept: 'Accept it for everyone',
  unsure: 'We couldn’t confirm it was accepted. Try again: it’s safe.',
  unsureOf: 'We couldn’t confirm your answer was saved. Try again: it’s safe.',
  accepting: 'Accepting it…',
  accepted: 'Accepted',
  acceptedSays: 'Accepted. Everyone in the project sees it.',
  refusing: 'Sending your answer…',
  refused: 'Not accepted',
  refusedSays: 'Not accepted. Nothing in the brief changed.',
  read: 'See the brief',
  reads: 'You can accept this proposal in the brief, where you see what it’s based on.',
  stale: 'The brief changed after this was proposed, so it can’t be accepted any more.',
} as const

/** What it is from then on, by what was proposed; and what every one of them has in common. */
const BECOMES: Readonly<Record<MissionDecision['kind'], string>> = {
  mission: 'It becomes the project’s brief: what the project is for.',
  constraint: 'It becomes a limit for everyone who works on the project.',
  lesson: 'It is kept with what the team has learned.',
}
export const meansOf = (kind: MissionDecision['kind']): string =>
  `${BECOMES[kind]} Everyone in the project sees it right away, and it can be changed later.`

/** The other answer, by what comes of it. `instead`: there is something it would take the place of. */
export const refusesOf = (kind: MissionDecision['kind'], instead: boolean): string =>
  kind !== 'mission' ? 'Don’t add it' : instead ? 'Keep the current one' : 'Don’t accept it'

const DAY = 86_400_000
const HOUR = 3_600_000
/** «Accept within 6 days»: that it «expires» was read as being let in for that long. */
export function acceptWithin(at: string, now: number): string {
  const left = Date.parse(at) - now
  if (left >= 2 * DAY) return `Accept within ${String(Math.floor(left / DAY))} days`
  if (left >= DAY) return 'Accept by tomorrow'
  return left >= HOUR ? `Accept within ${String(Math.floor(left / HOUR))} h` : 'Accept within the hour'
}

export const invitationOf = (is: PendingInvitation, now: number): Waits => ({
  id: `invitation:${is.id}`,
  hers: false,
  words: is.inviter
    ? `${inviterName(is.inviter)} invited you to “${is.projectTitle}”`
    : `You’re invited to “${is.projectTitle}”`,
  where: 'Invitation',
  about: null,
  state: { tone: 'wait', words: acceptWithin(is.expiresAt, now) },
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
  proposal: Pick<MissionDecision, 'id' | 'revision' | 'kind'>
  may: May
  /** The press that doesn't take it. */
  refuse: string
  /** What there is to know before one answers: what it takes the place of, and what it is based on. */
  facts: readonly string[]
}

const mayOf = (brief: Pick<MissionContext, 'entries'>, is: MissionDecision): May => {
  if (is.stale) return 'stale'
  const cites = brief.entries.some((e) => e.roomOrigin !== undefined && is.supportingEntryIds.includes(e.id))
  return cites ? 'sources' : 'accept'
}

/** With both at hand it is answered where it is shown. */
function factsOf(brief: MissionContext, is: MissionDecision): string[] {
  const now = is.kind === 'mission' ? brief.mission?.statement : undefined
  const rests = citesLine(brief, is)
  return [...(now ? [`${is.stale ? 'The brief says now' : 'It replaces'}: “${now}”`] : []), ...(rests ? [rests] : [])]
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
  const who = by === null ? 'Not accepted yet' : `Proposed by ${by}`
  return {
    projectId,
    proposal,
    may: mayOf(brief, proposal),
    refuse: refusesOf(proposal.kind, brief.mission !== null),
    facts: factsOf(brief, proposal),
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
