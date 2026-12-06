import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type pg from 'pg'
import { pinnedGitHubContentsTarget, publicContentsProvider } from '../src/project-github-contents.ts'
import { publicContentsProjectTitle, publicContentsRoute } from '../src/public-github-contents.ts'
import { privateSessionPath, type SyntheticWorkSession } from './synthetic-work-session.ts'

export async function readPublicWorkBinding(db: pg.Pool, session: SyntheticWorkSession) {
  const pilot = session.publicGitHubContents
  const actorId = session.identities.find(({ role }) => role === 'editor')?.actorId
  if (!pilot || !session.connection || !actorId) throw new Error('Public GitHub pilot session required')
  const {
    project: { projectId },
    conversationId,
    connection: { connectionId },
  } = session
  const audit = privateSessionPath(join(pilot.auditDirectory, 'binding.json'))
  const recorded: unknown = JSON.parse(readFileSync(audit, 'utf8'))
  if (!hasBindingIdentity(recorded, { projectId, conversationId, connectionId, actorId }))
    throw new Error('Public pilot audit binding does not match the session')
  const source = pinnedGitHubContentsTarget
  const { rows } = await db.query<{ projectTitle: string; memberRole: string; connectionName: string }>(
    `SELECT p.title AS "projectTitle",m.role AS "memberRole", f.name AS "connectionName"
       FROM sophia.projects p
       JOIN sophia.conversations c ON c.project_id=p.id AND c.id=$2 AND c.state='open'
       JOIN sophia.project_members m ON m.project_id=p.id AND m.actor_id=$4 AND m.active AND m.role='editor'
       JOIN sophia.project_work_github_connections f ON f.project_id=p.id AND f.connection_id=$3 AND f.active
       JOIN sophia.conversation_settings s ON s.project_id=p.id AND s.state='enabled'
       JOIN sophia.conversation_grants g ON g.project_id=p.id AND g.current AND g.state='enabled'
         AND g.route_id=$7 AND g.expires_at>clock_timestamp()
       JOIN sophia.conversation_grant_subjects subject
         ON subject.project_id=p.id AND subject.lineage_id=g.lineage_id AND subject.actor_id=m.actor_id
      WHERE p.id=$1 AND p.title=$5 AND f.provider=$6 AND f.repository_id=$8 AND f.repository=$9
        AND f.commit_sha=$10 AND f.path=$11 AND f.start_line=$12 AND f.end_line=$13 AND f.blob_sha=$14`,
    [
      projectId,
      conversationId,
      connectionId,
      actorId,
      publicContentsProjectTitle,
      publicContentsProvider,
      publicContentsRoute,
      source.repositoryId,
      source.repository,
      source.commitSha,
      source.path,
      source.startLine,
      source.endLine,
      source.blobSha,
    ],
  )
  if (rows.length !== 1) throw new Error('No current exact public pilot project and grant binding')
  return {
    apiBuild: session.commit,
    environment: 'disposable-local',
    ...rows[0],
    projectId,
    conversationId,
    actorId,
    connectionId,
    provider: publicContentsProvider,
    route: publicContentsRoute,
    ...source,
    requestBudget: 2,
    purposes: ['retrieval', 'reopen'],
  }
}

function hasBindingIdentity(value: unknown, fields: Record<string, string>): boolean {
  if (value === null || typeof value !== 'object') return false
  return Object.entries(fields).every(
    ([key, expected]) => Object.getOwnPropertyDescriptor(value, key)?.value === expected,
  )
}
