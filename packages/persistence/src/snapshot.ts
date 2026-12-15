import type pg from 'pg'
import type { Goal, Resource, Snapshot } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { readLobby, readUpcomingSessions } from './access.ts'
import { safeInt } from './bigint.ts'
import { readCurrentArtifacts } from './artifacts.ts'
import { readSophia } from './exchange.ts'
import { readNativeInteractiveSnapshot } from './native-interactive.ts'
import { readDiscussion, readNativeTasks, readRevisedDiscussion } from './native-tasks.ts'
import { onlyRow } from './rows.ts'

interface ProjectRow {
  id: string
  title: string
  event_sequence: string
  mission_revision: string
  audience_revision: string
  eligibility_revision: string
}

interface GoalRow {
  id: string
  title: string
  revision: string
  authority_epoch: string
  status: Goal['status']
  outcome: string
  criteria: Goal['criteria']
  state_revision: string
}

interface ResourceRow {
  id: string
  owner_id: string
  label: string
  harness: Resource['harness']
  state: Resource['authorityState']
  allowed_operations: string[]
  /** A registered dsh runtime's bridge readiness (0012); null for any other resource. */
  ready_state: 'ready' | 'not_ready' | null
  ready_at: Date | null
  /** Its last hello, ready report or command poll. */
  seen_at: Date | null
  /** Ready on its current lease and seen within 90 s: what dispatch requires (0012 runtime_unavailable). */
  available: boolean | null
  running: boolean
}

interface RoomRow {
  id: string
  revision: string
  input_actor_id: string | null
  guide_actor_id: string | null
  shared_focus_version_id: string | null
  mode: Snapshot['room']['mode']
}

/**
 * Consistent snapshot + cursor. Call inside withActor(..., "read"): RLS limits every table
 * to the actor's projects, so a non-member gets `null` (the API answers 403). With `revisions` (A36), the discussion's
 * entries carry their revisions and its withdrawn messages come as tombstones; without, the shape before A36.
 */
export async function readSnapshot(
  c: pg.PoolClient,
  projectId: string,
  { revisions = false }: { revisions?: boolean } = {},
): Promise<Snapshot | null> {
  const project = await readProject(c, projectId)
  if (!project) return null
  await refuseUnprojectedRecords(c, projectId)
  // Sequential on purpose: one connection, one REPEATABLE READ snapshot.
  const interactive = await readNativeInteractiveSnapshot(c, projectId)
  const goals = await readGoals(c, projectId, interactive.goalIds)
  const resources = await readResources(c, projectId)
  const room = await readRoom(c, projectId)
  const lobby = await readLobby(c, projectId)
  const sessions = await readUpcomingSessions(c, projectId)
  const discussion = revisions ? await readRevisedDiscussion(c, projectId) : await readDiscussion(c, projectId)
  const work = await readNativeTasks(c, projectId)
  const artifacts = await readCurrentArtifacts(c, projectId)
  const sophia = await readSophia(c, room.id)
  return {
    projectId: project.id,
    title: project.title,
    cursor: project.event_sequence,
    missionRevision: safeInt(project.mission_revision, 'missionRevision'),
    audienceRevision: safeInt(project.audience_revision, 'audienceRevision'),
    eligibilityRevision: safeInt(project.eligibility_revision, 'eligibilityRevision'),
    goals,
    resources,
    humanActions: [],
    artifacts,
    sharedFocus: sharedFocusOf(room),
    room: {
      id: room.id,
      revision: safeInt(room.revision, 'room.revision'),
      inputActorId: room.input_actor_id,
      mode: room.mode,
      sophia,
    },
    lobby,
    sessions,
    ...(Array.isArray(discussion)
      ? { discussion }
      : { discussion: discussion.entries, discussionWithdrawn: discussion.withdrawn }),
    work,
    ...(interactive.runs.length ? { nativeInteractiveRuns: interactive.runs } : {}),
  }
}

async function readProject(c: pg.PoolClient, projectId: string): Promise<ProjectRow | undefined> {
  const { rows } = await c.query<ProjectRow>(
    `SELECT id, title, event_sequence, mission_revision, audience_revision, eligibility_revision
       FROM sophia.projects WHERE id = $1`,
    [projectId],
  )
  return rows[0]
}

async function readGoals(c: pg.PoolClient, projectId: string, internalGoalIds: string[]): Promise<Goal[]> {
  const { rows } = await c.query<GoalRow>(
    // A source review's execution goal (0042) is the work item's own fence, shown on the work board, not a goal.
    `SELECT id, title, revision, authority_epoch, status, outcome, criteria, state_revision
       FROM sophia.goals g WHERE project_id = $1 AND g.id <> ALL ($2::uuid[])
        AND NOT EXISTS (SELECT 1 FROM sophia.work_items w WHERE w.project_id = g.project_id AND w.execution_goal_id = g.id)
      ORDER BY created_at, id`,
    [projectId, internalGoalIds],
  )
  // A completed goal's latest session retirement, with each admitted target's own result (0075, A41): the function
  // answers only for a current project admin, deciding on this read; anyone else gets none.
  const { rows: retired } = await c.query<{ r: Record<string, Goal['retirement']> }>(
    'SELECT sophia.goal_retirements($1) AS r',
    [projectId],
  )
  const retirements = retired[0]?.r ?? {}
  return rows.map((g) => {
    const retirement = retirements[g.id]
    return {
      id: g.id,
      projectId,
      title: g.title,
      revision: safeInt(g.revision, 'goal.revision'),
      authorityEpoch: safeInt(g.authority_epoch, 'goal.authorityEpoch'),
      status: g.status,
      outcome: g.outcome,
      criteria: g.criteria,
      stateRevision: safeInt(g.state_revision, 'goal.stateRevision'),
      ...(retirement ? { retirement } : {}),
    }
  })
}

/**
 * External resources (S1-09) have no live observation yet, so they report unknown. A dsh runtime reports what
 * its bridge last said (0012): online only while its ready report stands and it was seen within 90 s (the rule
 * dispatch uses), running while one of its bindings runs. A ready bridge that stopped being seen, or one that
 * said not_ready, is offline; a bridge that never said ready is unknown.
 */
function runtimeStates(r: ResourceRow): Pick<Resource, 'hostState' | 'nativeState' | 'observedAt'> {
  const seen = r.seen_at ?? r.ready_at
  const observedAt = seen ? seen.toISOString() : null
  if (r.ready_state === 'ready' && r.available) {
    return { hostState: 'online', nativeState: r.running ? 'running' : 'idle', observedAt }
  }
  const offline = r.ready_state === 'ready' || (r.ready_state === 'not_ready' && r.ready_at !== null)
  return { hostState: offline ? 'offline' : 'unknown', nativeState: 'unknown', observedAt }
}

async function readResources(c: pg.PoolClient, projectId: string): Promise<Resource[]> {
  const { rows } = await c.query<ResourceRow>(
    `SELECT r.id, r.owner_id, r.label, r.harness, r.state, r.allowed_operations, rs.ready_state, rs.ready_at,
            rs.seen_at, rs.available,
            EXISTS (SELECT 1 FROM sophia.execution_bindings b WHERE b.project_id = r.project_id AND b.resource_id = r.id
                      AND b.state IN ('launching', 'running')) AS running
       FROM sophia.executor_resources r
       LEFT JOIN sophia.runtime_status($1) rs ON rs.resource_id = r.id
      WHERE r.project_id = $1 ORDER BY r.label, r.id`,
    [projectId],
  )
  return rows.map((r) => ({
    id: r.id,
    projectId,
    ownerId: r.owner_id,
    label: r.label,
    harness: r.harness,
    ...runtimeStates(r),
    model: null,
    effort: null,
    authorityState: r.state,
    capabilities: r.allowed_operations,
  }))
}

/** Projections that later goals implement: refuse rather than return a false empty list. */
async function refuseUnprojectedRecords(c: pg.PoolClient, projectId: string): Promise<void> {
  const { rows } = await c.query<{ human_actions: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM sophia.human_actions WHERE project_id = $1) AS human_actions`,
    [projectId],
  )
  if (rows[0]?.human_actions) {
    throw new DomainError('projection_unavailable', 'HumanAction projection arrives with S1-09')
  }
}

/** Every project has one room (migration 0009); a missing row is a broken invariant, not an empty room. */
async function readRoom(c: pg.PoolClient, projectId: string): Promise<RoomRow> {
  const { rows } = await c.query<RoomRow>(
    `SELECT id, revision, input_actor_id, guide_actor_id, shared_focus_version_id, mode
       FROM sophia.room_state WHERE project_id = $1`,
    [projectId],
  )
  return onlyRow(rows, 'room_state')
}

function sharedFocusOf(room: RoomRow): Snapshot['sharedFocus'] {
  if (!room.shared_focus_version_id || !room.guide_actor_id) return null
  return {
    artifactVersionId: room.shared_focus_version_id,
    revision: safeInt(room.revision, 'room.revision'),
    guideId: room.guide_actor_id,
  }
}
