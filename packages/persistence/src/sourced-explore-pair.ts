import type { ManagedExploreDirection, NativeInteractiveBrief } from '@sophia/contracts'
import type pg from 'pg'

interface ExplorePreviewSubject {
  versionId: string
  number: number
  parentVersionId: string | null
  entrySha256: string
  manifestSha256: string
}

interface SourcedExploreDirection extends ManagedExploreDirection {
  research: {
    taskId: string
    artifactId: string
    versionId: string
    sourceId: string
    sha256: string
    citationSourceId?: string
  }
  preview: ExplorePreviewSubject | null
}

export interface SourcedExplorePair {
  projectId: string
  sessionId: string
  sessionRevision: number
  brief: Omit<NativeInteractiveBrief, 'sources'>
  selectedDirectionId: string | null
  directions: readonly [SourcedExploreDirection, SourcedExploreDirection]
}

export async function readSourcedExplorePair(
  client: pg.PoolClient,
  projectId: string,
  sessionId: string,
): Promise<SourcedExplorePair | null> {
  const { rows } = await client.query<{ result: SourcedExplorePair | null }>(
    'SELECT sophia.read_sourced_explore_pair($1,$2) AS result',
    [projectId, sessionId],
  )
  return rows[0]?.result ?? null
}
