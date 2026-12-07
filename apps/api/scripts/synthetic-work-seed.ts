// Private synthetic test data. API calls use the restricted pool and the ordinary verified actor.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { SignJWT } from 'jose'
import type pg from 'pg'
import {
  acceptRoomInvitation,
  createRoomInvitation,
  readMembership,
  removeMember,
  startAddressedConversationInput,
  withActor,
} from '@sophia/persistence'
import { seedProject } from '@sophia/test-support'
import { createActorVerifier } from '../src/auth.ts'
import { syntheticGitHubTarget } from '../src/synthetic-github-source.ts'
import {
  loopbackContentsProvider,
  pinnedGitHubContentsTarget,
  publicContentsProvider,
} from '../src/project-github-contents.ts'
import { publicContentsProjectTitle, publicContentsRoute } from '../src/public-github-contents.ts'

export const workTitle = 'Synthetic report delivery'
export const reportTitle = 'Synthetic Studio report turnaround'
export const sampleQuestion =
  'How does a Studio request become a rendered report, and which commit contains the change?'
export const sampleLocator = { block: 2, word: 0, count: 10 }
const issuer = 'http://127.0.0.1/synthetic-work-auth'
const editorEmail = 'synthetic-work-editor@sophia.test'

export async function syntheticWorkAuth() {
  const secret = randomBytes(40).toString('hex')
  const actors = {
    admin: randomUUID(),
    editor: randomUUID(),
    viewer: randomUUID(),
    outsider: randomUUID(),
    guest: randomUUID(),
  }
  const identities = await Promise.all(
    Object.entries(actors).map(async ([role, actor]) => ({
      name: role === 'editor' ? 'Synthetic Member' : `Synthetic ${role}`,
      role,
      actorId: actor,
      token: await new SignJWT({
        role: 'authenticated',
        is_anonymous: role === 'guest',
        ...(role === 'editor' ? { email: editorEmail } : {}),
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer(issuer)
        .setSubject(actor)
        .setAudience('authenticated')
        .setExpirationTime('2h')
        .sign(new TextEncoder().encode(secret)),
    })),
  )
  return { actors, identities, verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }) }
}

type FixtureActors = Awaited<ReturnType<typeof syntheticWorkAuth>>['actors']
type Project = Awaited<ReturnType<typeof seedProject>>

export const fixtureMarkdown = (number: 1 | 2): string =>
  `# ${reportTitle}\n\n## Turnaround\n\nA Studio request becomes a rendered report in ${number === 1 ? 'two' : 'five'} days.\n`

async function seedVersions(owner: pg.Pool, project: Project, admin: string) {
  const artifactId = randomUUID()
  const v1 = randomUUID()
  const v2 = randomUUID()
  const { projectId, goalId } = project
  await owner.query("INSERT INTO sophia.artifacts(project_id,id,title,format) VALUES($1,$2,$3,'markdown')", [
    projectId,
    artifactId,
    reportTitle,
  ])
  const { rows } = await owner.query<{ id: string; sourceId: string; sha256: string }>(
    `INSERT INTO sophia.artifact_versions(project_id,id,artifact_id,parent_id,source_id,source_hash,goal_id,
        goal_revision,authority_epoch,state,version_number)
      SELECT $1,id,$2,parent,(src).id,(src).sha256,$3,1,1,state,number
      FROM (VALUES ($4::uuid,NULL::uuid,'stable',1,$6::text),($5::uuid,$4::uuid,'candidate',2,$7::text)) v(id,parent,state,number,body)
      CROSS JOIN LATERAL (SELECT sophia.put_text_source($1,$8,'text/markdown',body) AS src) s
      RETURNING id,source_id AS "sourceId",source_hash AS sha256`,
    [projectId, artifactId, goalId, v1, v2, fixtureMarkdown(1), fixtureMarkdown(2), admin],
  )
  const first = rows.find((v) => v.id === v1)
  const second = rows.find((v) => v.id === v2)
  if (!first || !second) throw new Error('Synthetic Work report versions were not created')
  await owner.query('UPDATE sophia.artifacts SET stable_version_id=$2 WHERE project_id=$1 AND id=$3', [
    projectId,
    v1,
    artifactId,
  ])
  return { artifactId, first, second }
}

type ContentsMode = boolean | 'public-https'

async function seedContentsConnection(owner: pg.Pool, projectId: string, publicHttps: boolean) {
  const { repositoryId, repository, commitSha, path, startLine, endLine, blobSha } = pinnedGitHubContentsTarget
  const connectionId = randomUUID()
  const provider = publicHttps ? publicContentsProvider : loopbackContentsProvider
  const name = publicHttps ? 'Sophia public source (anonymous HTTPS P7)' : 'Sophia public source (loopback P7)'
  await owner.query(
    `INSERT INTO sophia.project_work_github_connections
     (project_id, connection_id, name, repository_id, repository, commit_sha, path, start_line, end_line, blob_sha, provider)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [projectId, connectionId, name, repositoryId, repository, commitSha, path, startLine, endLine, blobSha, provider],
  )
  return { connectionId, name }
}

async function enableWork(owner: pg.Pool, projectId: string, actors: FixtureActors, useGitHubContents: ContentsMode) {
  const { repositoryId, commitSha } = syntheticGitHubTarget
  await owner.query("SELECT sophia.set_conversation_settings($1, 'enabled', 'Synthetic Work rehearsal')", [projectId])
  await owner.query('SELECT sophia.conversation_new_lineage($1,$2::jsonb)', [
    projectId,
    {
      unit: 'calls_tokens',
      routeId:
        useGitHubContents === 'public-https'
          ? publicContentsRoute
          : useGitHubContents
            ? 'local-github-contents-work'
            : 'local-synthetic-work',
      credentialRef: 'fixture-no-credential',
      ownerResourceRef: 'fixture-no-provider',
      approvalRef: `synthetic-work-${randomUUID()}`,
      expiresAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
      maxCallsPerReply: 1,
      totalCallCap: 10,
      replyTokenCap: 1000,
      totalTokenCap: 10000,
      subjects: [actors.admin, actors.editor],
    },
  ])
  if (useGitHubContents) return seedContentsConnection(owner, projectId, useGitHubContents === 'public-https')
  await owner.query(
    "INSERT INTO sophia.synthetic_work_repositories(project_id,repository_id,commit_sha,mode) VALUES($1,$2,$3,'normal')",
    [projectId, repositoryId, commitSha],
  )
  return null
}

export async function seedSyntheticWork(
  owner: pg.Pool,
  apiPool: pg.Pool,
  ownerUrl: string,
  actors: FixtureActors,
  useGitHubContents: ContentsMode = false,
) {
  const project = await seedProject(ownerUrl, {
    title:
      useGitHubContents === 'public-https'
        ? publicContentsProjectTitle
        : useGitHubContents
          ? 'P7 GitHub Contents project'
          : 'Synthetic Work project',
    admin: actors.admin,
    editors: [actors.editor],
    viewers: [actors.viewer],
  })
  const foreign = await seedProject(ownerUrl, { title: 'Separate synthetic project', admin: actors.outsider })
  const connection = await enableWork(owner, project.projectId, actors, useGitHubContents)
  const report = await seedVersions(owner, project, actors.admin)
  const foreignReport = await seedVersions(owner, foreign, actors.outsider)
  const conversation = await withActor(apiPool, actors.editor, 'write', (client) =>
    startAddressedConversationInput(
      client,
      project.projectId,
      randomUUID(),
      {
        interactionContract: 'automatic_v1',
        addressingVersion: 1,
        title: workTitle,
        mentions: [],
        text: 'Discuss how the selected report was rendered.',
      },
      'Synthetic Member',
    ),
  )
  return {
    project: { projectId: project.projectId },
    conversationId: conversation.conversationId,
    report,
    foreignReport,
    foreignProjectId: foreign.projectId,
    ...(connection ? { connection } : {}),
  }
}

export type SyntheticWorkFixture = Awaited<ReturnType<typeof seedSyntheticWork>>

export async function setWorkGitHubConnection(owner: pg.Pool, projectId: string, active: boolean): Promise<void> {
  await owner.query(
    `UPDATE sophia.project_work_github_connections SET active=$2,connection_id=gen_random_uuid()
     WHERE project_id=$1 AND active<>$2`,
    [projectId, active],
  )
}

/** Remove as the seeded admin, or invite as the admin and accept as the original editor. No invitation is delivered. */
export async function setSyntheticWorkMembership(
  pool: pg.Pool,
  { projectId, adminId, editorId }: { projectId: string; adminId: string; editorId: string },
  active: boolean,
): Promise<void> {
  const membership = await withActor(pool, editorId, 'read', (client) => readMembership(client, projectId))
  if (membership && membership.role !== 'editor') throw new Error('Synthetic editor has a different project role')
  if (Boolean(membership) === active) return
  if (!active) {
    await withActor(pool, adminId, 'write', (client) => removeMember(client, projectId, editorId, randomUUID()))
    return
  }

  const tokenSha256 = createHash('sha256').update(randomBytes(32)).digest()
  await withActor(pool, adminId, 'write', (client) =>
    createRoomInvitation(client, {
      projectId,
      id: randomUUID(),
      idempotencyKey: randomUUID(),
      tokenSha256,
      request: {
        kind: 'member',
        role: 'editor',
        email: editorEmail,
        sessionId: null,
        expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
        maxUses: 1,
        inviterName: 'Synthetic admin',
      },
    }),
  )
  await withActor(pool, editorId, 'write', (client) => acceptRoomInvitation(client, tokenSha256, editorEmail))
}

/** One transaction publishes the contradictory candidate. The same ordinary project feed drives the viewer's reread. */
export async function publishWorkV2(owner: pg.Pool, fixture: SyntheticWorkFixture): Promise<void> {
  const {
    report,
    project: { projectId },
  } = fixture
  const client = await owner.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT 1 FROM sophia.projects WHERE id=$1 FOR UPDATE', [projectId])
    await client.query(
      "UPDATE sophia.artifact_versions SET state='superseded' WHERE project_id=$1 AND id=$2 AND state='stable'",
      [projectId, report.first.id],
    )
    await client.query(
      "UPDATE sophia.artifact_versions SET state='stable' WHERE project_id=$1 AND id=$2 AND state='candidate'",
      [projectId, report.second.id],
    )
    await client.query('UPDATE sophia.artifacts SET stable_version_id=$3 WHERE project_id=$1 AND id=$2', [
      projectId,
      report.artifactId,
      report.second.id,
    ])
    await client.query(
      "SELECT sophia.emit_service_event($1,'artifact.published','artifact',$2,2,'artifact.published','[]'::jsonb)",
      [projectId, report.artifactId],
    )
    await client.query('COMMIT')
  } catch (error: unknown) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
