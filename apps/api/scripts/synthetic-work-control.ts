#!/usr/bin/env node
// Change only the named, isolated synthetic session. Controls live outside the browser-facing API.
import { lstatSync, readFileSync } from 'node:fs'
import pg from 'pg'
import { checkRoleSafety, createPool } from '@sophia/persistence'
import {
  fixtureMarkdown,
  publishWorkV2,
  setSyntheticWorkMembership,
  setWorkGitHubConnection,
} from './synthetic-work-seed.ts'
import { localFixtureDatabase, privateSessionPath, type SyntheticWorkSession } from './synthetic-work-session.ts'
import { syntheticGitHubTarget } from '../src/synthetic-github-source.ts'
import { readPublicWorkBinding } from './public-work-binding.ts'

const modes = ['normal', 'instruction', 'provider_denied', 'timeout', 'rate_limited', 'no_supporting_lines']

function readSession(path: string): SyntheticWorkSession {
  const full = privateSessionPath(path)
  const stats = lstatSync(full)
  if (!stats.isFile() || (stats.mode & 0o077) !== 0 || stats.uid !== process.getuid?.())
    throw new Error('Invalid private synthetic session')
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- validated private output of synthetic-work-served
  const session = JSON.parse(readFileSync(full, 'utf8')) as SyntheticWorkSession
  const url = localFixtureDatabase(session.ownerUrl, /^sophia_t_[0-9a-f]{12}$/)
  if (url.pathname.slice(1) !== session.databaseName) throw new Error('Mismatched fixture database')
  return session
}

async function evidence(db: pg.Pool, projectId: string): Promise<void> {
  const { rows } = await db.query(
    `SELECT b.input_id AS "inputId",r.message_id AS "messageId",r.id AS "replyId",r.answer_id AS "answerId",
       b.retrieval_count AS "retrievals",r.state,r.reason,b.receipts AS "sourceReceipts"
      FROM sophia.conversation_source_bound_replies b JOIN sophia.conversation_replies r
        ON r.project_id=b.project_id AND r.id=b.reply_id
      WHERE b.project_id=$1 ORDER BY r.created_at,r.id`,
    [projectId],
  )
  const counts = await db.query<{ outbox: number; reservations: number; nativeAttempts: number }>(
    `SELECT (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox,
       (SELECT count(*)::int FROM sophia.conversation_reservations WHERE project_id=$1) AS reservations,
       (SELECT count(*)::int FROM sophia.work_attempts WHERE project_id=$1) AS "nativeAttempts"`,
    [projectId],
  )
  console.log(JSON.stringify({ work: rows, counts: counts.rows[0] }))
}

/** Probe the formatter used by native Work context, without admitting or launching a native attempt. */
async function context(db: pg.Pool, projectId: string, answerId: string): Promise<void> {
  const { rows } = await db.query<{
    sawNeutralMarker: boolean
    sawDerivedAnswer: boolean
    assemblerCanReadSidecar: boolean
  }>(
    `SELECT position('Source-bound Work reply.' in native.o_text)>0 AS "sawNeutralMarker",
       coalesce(position(sophia.conversation_context_quoted(b.body) in native.o_text)>0,false) AS "sawDerivedAnswer",
       has_table_privilege('sophia_conversation_assembler','sophia.conversation_source_bound_replies','SELECT')
        OR has_function_privilege('sophia_conversation_assembler','sophia.read_source_bound_work(uuid,uuid)','EXECUTE') AS "assemblerCanReadSidecar"
      FROM sophia.conversation_source_bound_replies b JOIN sophia.conversation_replies r
        ON r.project_id=b.project_id AND r.id=b.reply_id
      JOIN sophia.conversation_messages m ON m.project_id=r.project_id AND m.id=r.answer_id AND m.body IS NOT NULL
      CROSS JOIN LATERAL sophia.conversation_context_message(
        jsonb_populate_record(r,jsonb_build_object('cutoff_seq',m.seq+1)),m.id,false
      ) native
      WHERE b.project_id=$1 AND m.id=$2`,
    [projectId, answerId],
  )
  if (!rows[0]) throw new Error('Synthetic Work answer unavailable for the context probe')
  console.log(JSON.stringify(rows[0]))
}

async function mode(db: pg.Pool, projectId: string, arg: string | undefined): Promise<void> {
  if (!arg || !modes.includes(arg)) throw new Error('Unknown synthetic provider mode')
  await db.query('UPDATE sophia.synthetic_work_repositories SET mode=$2 WHERE project_id=$1', [projectId, arg])
}

async function setMembership(session: SyntheticWorkSession, active: boolean): Promise<void> {
  const adminId = session.identities.find(({ role }) => role === 'admin')?.actorId
  const editorId = session.identities.find(({ role }) => role === 'editor')?.actorId
  if (!adminId || !editorId) throw new Error('Synthetic Project admin or editor missing')
  const ownerUrl = new URL(session.ownerUrl)
  const apiUrl = localFixtureDatabase(session.apiUrl, /^sophia_t_[0-9a-f]{12}$/)
  if (apiUrl.host !== ownerUrl.host || apiUrl.pathname !== ownerUrl.pathname || apiUrl.search !== ownerUrl.search)
    throw new Error('Mismatched fixture API database')
  const pool = createPool(apiUrl.href)
  try {
    await checkRoleSafety(pool)
    await setSyntheticWorkMembership(pool, { projectId: session.project.projectId, adminId, editorId }, active)
  } finally {
    await pool.end()
  }
}

async function changeScope(db: pg.Pool, session: SyntheticWorkSession, action: string, allow: boolean) {
  const projectId = session.project.projectId
  switch (action) {
    case 'github':
      if (session.connection) return setWorkGitHubConnection(db, projectId, allow)
      return db.query(
        'UPDATE sophia.synthetic_work_repositories SET active=$2,binding_id=gen_random_uuid() WHERE project_id=$1 AND active<>$2',
        [projectId, allow],
      )
    case 'repo':
      return db.query('UPDATE sophia.synthetic_work_repositories SET repository_id=$2 WHERE project_id=$1', [
        projectId,
        allow ? syntheticGitHubTarget.repositoryId : '42',
      ])
    case 'ref':
      return db.query('UPDATE sophia.synthetic_work_repositories SET commit_sha=$2 WHERE project_id=$1', [
        projectId,
        allow ? syntheticGitHubTarget.commitSha : '0'.repeat(40),
      ])
    case 'grant':
      return db.query(
        'UPDATE sophia.conversation_grants SET state=$2,grant_revision=grant_revision+1 WHERE project_id=$1 AND current AND state<>$2',
        [projectId, allow ? 'enabled' : 'disabled'],
      )
    case 'knowledge':
      return db.query('UPDATE sophia.source_objects SET eligible=$3 WHERE project_id=$1 AND id=$2', [
        projectId,
        session.report.first.sourceId,
        allow,
      ])
    case 'digest':
      return db.query('UPDATE sophia.source_texts SET body=$3 WHERE project_id=$1 AND source_id=$2', [
        projectId,
        session.report.first.sourceId,
        allow ? fixtureMarkdown(1) : 'Synthetic digest mismatch',
      ])
    default:
      throw new Error('Unknown synthetic scope')
  }
}

const [path, action, arg] = process.argv.slice(2)
if (!path || !action)
  throw new Error(
    'Usage: synthetic-work-control.ts <session> <binding|evidence|context|contents-requests|publish-v2|mode|member|github|repo|ref|grant|knowledge|digest> [value]',
  )
const session = readSession(path)
const db = new pg.Pool({ connectionString: session.ownerUrl })
const projectId = session.project.projectId
try {
  const scope = await db.query<{ ok: boolean }>(
    session.githubContents || session.publicGitHubContents
      ? 'SELECT EXISTS(SELECT 1 FROM sophia.project_work_github_connections WHERE project_id=$1) AS ok'
      : 'SELECT EXISTS(SELECT 1 FROM sophia.synthetic_work_repositories WHERE project_id=$1) AS ok',
    [projectId],
  )
  if (!scope.rows[0]?.ok) throw new Error('Synthetic Work fixture not found')
  if (action === 'binding') console.log(JSON.stringify(await readPublicWorkBinding(db, session)))
  else if (action === 'evidence') await evidence(db, projectId)
  else if (action === 'contents-requests' && session.githubContents)
    process.stdout.write(readFileSync(privateSessionPath(session.githubContents.requests), 'utf8'))
  else if (action === 'context' && arg) await context(db, projectId, arg)
  else if (action === 'publish-v2') await publishWorkV2(db, session)
  else if (action === 'mode') await mode(db, projectId, arg)
  else if ((arg === 'allow' || arg === 'deny') && action === 'member') await setMembership(session, arg === 'allow')
  else if (arg === 'allow' || arg === 'deny') await changeScope(db, session, action, arg === 'allow')
  else throw new Error('Expected allow or deny for a scope control')
} finally {
  await db.end()
}
