import type pg from 'pg'
import type { SourcedExploreInput } from './native-interactive.ts'
import { onlyRow } from './rows.ts'

/** Read an exact known selection inside withActor(..., 'read'). B1 independently revalidates it. */
export async function readNativeSourcedExploreEligibility(
  client: pg.PoolClient,
  projectId: string,
  grantId: string,
  input: SourcedExploreInput,
): Promise<boolean> {
  const { rows } = await client.query<{ eligible: boolean | null }>(
    'SELECT sophia.read_native_sourced_explore_eligibility($1,$2,$3,$4,$5,$6,$7) AS eligible',
    [projectId, grantId, input.versionId, input.sourceId, input.sha256, input.citationA, input.citationB],
  )
  return onlyRow(rows, 'native sourced Explore eligibility').eligible === true
}
