// These calls run in the same actor transaction as the addressed writer. Its project lock serializes identical sends.
import type pg from 'pg'
import type { WorkKnowledgeSourceReceipt, WorkSourceReceipts } from '@sophia/contracts'
import { onlyRow } from './rows.ts'

export type SourceBoundFailure = 'denied' | 'source_unavailable' | 'source_changed' | 'retryable'
export type SyntheticWorkMode =
  'normal' | 'instruction' | 'provider_denied' | 'timeout' | 'rate_limited' | 'no_supporting_lines'

export interface GitHubContentsWorkSource {
  provider: 'github_contents_loopback_v1' | 'github_contents_public_https_v1'
  connectionId: string
  repositoryId: string
  repository: string
  commitSha: string
  path: string
  startLine: number
  endLine: number
  blobSha: string
}

type SourceBoundPreparation =
  | { status: SourceBoundFailure }
  | {
      status: 'ready'
      projectId: string
      markdown: string
      mode: SyntheticWorkMode
      knowledge: WorkKnowledgeSourceReceipt
      github?: GitHubContentsWorkSource
    }

export type SourceBoundResult =
  { status: SourceBoundFailure } | { status: 'answered'; body: string; receipts: WorkSourceReceipts }

export async function prepareSourceBoundWork(
  client: pg.PoolClient,
  inputId: string,
  repositoryId: string,
  commitSha: string,
  provider?: GitHubContentsWorkSource['provider'],
): Promise<SourceBoundPreparation | null> {
  const args = [inputId, repositoryId, commitSha]
  const sql =
    provider === 'github_contents_public_https_v1'
      ? 'SELECT sophia.prepare_source_bound_work($1,$2,$3,$4::text) AS result'
      : provider === 'github_contents_loopback_v1'
        ? 'SELECT sophia.prepare_source_bound_work($1,$2,$3,true) AS result'
        : 'SELECT sophia.prepare_source_bound_work($1,$2,$3) AS result'
  if (provider === 'github_contents_public_https_v1') args.push(provider)
  const { rows } = await client.query<{ result: SourceBoundPreparation | null }>(sql, args)
  return onlyRow(rows, 'prepare_source_bound_work').result
}

export async function lockWorkGitHubConnection(client: pg.PoolClient, projectId: string, connectionId: string) {
  const { rows } = await client.query<{ source: GitHubContentsWorkSource | null }>(
    'SELECT sophia.lock_work_github_connection($1,$2) AS source',
    [projectId, connectionId],
  )
  return onlyRow(rows, 'lock_work_github_connection').source
}

export async function markSourceBoundRead(client: pg.PoolClient, inputId: string): Promise<void> {
  await client.query('SELECT sophia.mark_source_bound_read($1)', [inputId])
}

export async function finishSourceBoundWork(
  client: pg.PoolClient,
  inputId: string,
  result: SourceBoundResult,
): Promise<void> {
  await client.query('SELECT sophia.finish_source_bound_work($1,$2,$3,$4::jsonb)', [
    inputId,
    result.status,
    result.status === 'answered' ? result.body : null,
    result.status === 'answered' ? JSON.stringify(result.receipts) : null,
  ])
}

/** One saved answer already filtered through current source, grant, and actor authorization. */
export async function readWorkCodeReceipt(client: pg.PoolClient, conversationId: string, answerId: string) {
  const { rows } = await client.query<{ projectId: string; github: WorkSourceReceipts['github'] }>(
    `SELECT m.project_id AS "projectId", b.receipts->'github' AS github
       FROM sophia.conversation_messages m JOIN sophia.conversation_replies r
         ON r.project_id=m.project_id AND r.id=m.reply_id AND r.answer_id=m.id
       JOIN LATERAL sophia.read_source_bound_work(m.project_id,m.reply_id) b ON b.receipts IS NOT NULL
       WHERE m.conversation_id=$1 AND m.id=$2 AND m.author='sophia' AND m.withdrawn_at IS NULL`,
    [conversationId, answerId],
  )
  return rows[0] ?? null
}
