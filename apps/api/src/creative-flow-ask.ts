// The simulation joins the existing saved Work send and receipt. Its optional precondition is accepted only in the
// expressly composed local fixture and always keeps the Sophia recipient on a refusal.
import type { FastifyRequest } from 'fastify'
import type pg from 'pg'
import type { ConversationSend } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { sendConversationMessage, type ConversationReceipt } from '@sophia/persistence'
import { UUID_PATTERN } from './routes/schemas.ts'

interface WorkSend {
  Params: { conversationId: string }
  Headers: { 'idempotency-key': string }
  Body: ConversationSend
}

const uuid = UUID_PATTERN.slice(1, -1)
const selection = new RegExp(`^"(${uuid}/${uuid}/[1-9][0-9]{0,18}:(?:0|[1-9][0-9]{0,18}))"$`, 'u')

function requireSimulationSelection(revision: string | string[] | undefined): string {
  const observed = typeof revision === 'string' ? selection.exec(revision)?.[1] : undefined
  if (!observed) throw new DomainError('invalid_state', 'Check the simulated binding before sending')
  return observed
}

export function knowledgeSimulationSelection(
  revision: string | string[] | undefined,
  simulate: boolean,
  passage: boolean,
): string | undefined {
  if (simulate && passage) return requireSimulationSelection(revision)
  if (revision !== undefined) throw new DomainError('invalid_state', 'The simulated Knowledge Ask is unavailable here')
  return undefined
}

export async function savedWorkSend(
  client: pg.PoolClient,
  request: FastifyRequest<WorkSend>,
  name: string | null,
  simulation: boolean,
): Promise<ConversationReceipt> {
  const { conversationId } = request.params
  const key = request.headers['idempotency-key']
  const revision = request.headers['x-sophia-simulation-selection']
  if (revision === undefined && (!simulation || !request.body.askSophia))
    return sendConversationMessage(client, conversationId, key, request.body, name)

  if (!simulation || !request.body.askSophia)
    throw new DomainError('invalid_state', 'The simulated Ask is unavailable here')
  const observed = requireSimulationSelection(revision)

  const { rows } = await client.query<{ receipt: ConversationReceipt }>(
    'SELECT sophia.send_creative_flow_simulated_ask($1,$2,$3,$4,$5) AS receipt',
    [conversationId, key, request.body.text, name, observed],
  )
  const receipt = rows[0]?.receipt
  if (!receipt) throw new DomainError('unavailable', 'The simulated Ask receipt is unavailable')
  return receipt
}
