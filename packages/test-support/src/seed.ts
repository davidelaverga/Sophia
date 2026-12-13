import { createHash, randomBytes, randomUUID } from 'node:crypto'
import pg from 'pg'

export interface SeededProject {
  projectId: string
  goalId: string
  sourceId: string
}

interface ProjectWithMembers {
  projectId: string
  title?: string
  admin: string
  editors?: string[]
  viewers?: string[]
}

/** Seed only the project and its memberships through a disposable database's owner connection. */
export async function seedProjectWithMembers(client: Pick<pg.Client, 'query'>, fixture: ProjectWithMembers) {
  const { projectId, title = 'Synthetic project', admin, editors = [], viewers = [] } = fixture
  await client.query('INSERT INTO sophia.projects(id, title, created_by) VALUES ($1, $2, $3)', [
    projectId,
    title,
    admin,
  ])
  const members: Array<[string, string]> = [
    [admin, 'admin'],
    ...editors.map((actor): [string, string] => [actor, 'editor']),
    ...viewers.map((actor): [string, string] => [actor, 'viewer']),
  ]
  for (const [actor, role] of members) {
    await client.query('INSERT INTO sophia.project_members(project_id, actor_id, role) VALUES ($1, $2, $3)', [
      projectId,
      actor,
      role,
    ])
  }
}

/**
 * Synthetic project with members and one ready goal, written through the migration owner because
 * membership invitation handlers do not exist yet (db README: "remaining product handlers").
 * Dev/test only; never a substitute for the product path.
 */
export async function seedProject(
  ownerUrl: string,
  opts: { title?: string; admin: string; editors?: string[]; viewers?: string[]; goalStatus?: string },
): Promise<SeededProject> {
  const c = new pg.Client({ connectionString: ownerUrl })
  await c.connect()
  const projectId = randomUUID()
  const goalId = randomUUID()
  const sourceId = randomUUID()
  try {
    await c.query('BEGIN')
    await seedProjectWithMembers(c, { ...opts, projectId })
    await c.query(
      `INSERT INTO sophia.project_revisions(project_id, revision, frame, accepted_by) VALUES ($1, 1, '{}', $2)`,
      [projectId, opts.admin],
    )
    await c.query(
      `INSERT INTO sophia.goals(project_id, id, title, outcome, criteria, mission_revision, status)
       VALUES ($1, $2, 'Admit and replay a command', 'Both members see the same admitted command', $3, 1, $4)`,
      [
        projectId,
        goalId,
        JSON.stringify([{ id: 'c1', description: 'Replay converges', required: true, verification: 'e2e' }]),
        opts.goalStatus ?? 'running',
      ],
    )
    await c.query(
      `INSERT INTO sophia.source_objects(project_id, id, owner_id, scope, sha256, mime, storage_key, byte_length, eligible, state)
       VALUES ($1, $2, $3, 'project', $4, 'text/markdown', $5, 42, true, 'ready')`,
      [projectId, sourceId, opts.admin, 'a'.repeat(64), `synthetic/${projectId}/brief.md`],
    )
    await c.query('COMMIT')
  } catch (err) {
    await c.query('ROLLBACK')
    throw err
  } finally {
    await c.end()
  }
  return { projectId, goalId, sourceId }
}

export interface RegisteredRuntime {
  runtimeId: string
  /** The capability the execution host would hold; only its SHA-256 is stored. */
  token: string
  runtimeUnitId: string
}

/**
 * Register a dsh runtime for a project through the operator function (db/migrations/0012), as
 * scripts/register-runtime.ts does with the migration owner. Dev/test only.
 */
export async function registerRuntime(
  ownerUrl: string,
  opts: { projectId: string; admin: string; runtimeUnitId?: string },
): Promise<RegisteredRuntime> {
  const token = randomBytes(32).toString('base64url')
  const runtimeUnitId = opts.runtimeUnitId ?? 'sophia-runtime-test'
  const c = new pg.Client({ connectionString: ownerUrl })
  await c.connect()
  try {
    const { rows } = await c.query<{ id: string }>(`SELECT sophia.register_runtime($1, $2, $3, $4) AS id`, [
      opts.projectId,
      opts.admin,
      runtimeUnitId,
      createHash('sha256').update(token, 'utf8').digest(),
    ])
    const row = rows[0]
    if (!row) throw new Error('register_runtime returned no row')
    return { runtimeId: row.id, token, runtimeUnitId }
  } finally {
    await c.end()
  }
}
