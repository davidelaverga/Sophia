// CF-04's owner-scoped selection calls use the identity set by withActor.
import type pg from 'pg'
import type { CreativeFlowResourceChange, CreativeFlowResourceView } from '@sophia/contracts'
import { classifyDbError } from './errors.ts'
import { onlyRow } from './rows.ts'

export async function readCreativeFlowResources(
  client: pg.PoolClient,
  projectId: string,
): Promise<CreativeFlowResourceView | null> {
  try {
    const { rows } = await client.query<{ view: CreativeFlowResourceView | null }>(
      'SELECT sophia.read_creative_flow_resource_selection($1) AS view',
      [projectId],
    )
    return onlyRow(rows, 'read_creative_flow_resource_selection').view
  } catch (error) {
    throw classifyDbError(error)
  }
}

type Change =
  { result: 'changed'; view: CreativeFlowResourceView } | { result: 'missing' | 'stale' | 'ineligible'; view: null }

export async function changeCreativeFlowResource(
  client: pg.PoolClient,
  projectId: string,
  intent: CreativeFlowResourceChange,
): Promise<Change> {
  try {
    const { rows } = await client.query<Change>(
      'SELECT * FROM sophia.change_creative_flow_resource_selection($1,$2,$3,$4)',
      [projectId, intent.resourceId, intent.action, intent.selectionRevision],
    )
    return onlyRow(rows, 'change_creative_flow_resource_selection')
  } catch (error) {
    throw classifyDbError(error)
  }
}
