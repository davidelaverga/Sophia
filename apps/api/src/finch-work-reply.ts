import type { ConversationList, CreativeFlowPilotScope } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import type { ConversationReceipt } from '@sophia/persistence'
import type pg from 'pg'

export const FINCH_WORK_REPLY_SCHEMA = `WITH required_functions(signature, result_type, volatility) AS (VALUES
  ('sophia.conversation_finch_reply_capability(uuid,uuid)', 'text'::regtype, 's'::"char"),
  ('sophia.send_finch_conversation_message(uuid,text,text,text)', 'jsonb'::regtype, 'v'::"char"),
  ('sophia.recover_finch_conversation_message(uuid,text,text,text)', 'jsonb'::regtype, 'v'::"char")
), protected_relations(name) AS (VALUES
  ('sophia.conversation_finch_scope'), ('sophia.conversation_finch_admissions')
), required_triggers(relation, name, routine, type) AS (VALUES
  ('sophia.conversation_finch_scope', 'conversation_finch_scope_kept', 'sophia.conversation_finch_binding_kept()', 27),
  ('sophia.conversation_finch_scope', 'conversation_finch_scope_not_truncated', 'sophia.conversation_finch_binding_kept()', 34),
  ('sophia.conversation_finch_admissions', 'conversation_finch_admission_kept', 'sophia.conversation_finch_binding_kept()', 27),
  ('sophia.conversation_finch_admissions', 'conversation_finch_admission_not_truncated', 'sophia.conversation_finch_binding_kept()', 34),
  ('sophia.conversation_reply_allowances', 'conversation_finch_reservation_scope', 'sophia.conversation_finch_reservation_scope()', 7)
)
SELECT NOT EXISTS (
  SELECT FROM required_functions expected
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(expected.signature)
  LEFT JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE (p.prosecdef AND p.proowner = n.nspowner AND p.prorettype = expected.result_type
    AND p.provolatile = expected.volatility AND p.proconfig = ARRAY['search_path=pg_catalog, sophia']
    AND has_function_privilege(p.oid, 'EXECUTE')
    AND EXISTS (
      SELECT FROM aclexplode(p.proacl) acl
      WHERE acl.privilege_type = 'EXECUTE' AND acl.grantee = to_regrole('sophia_api')::oid
        AND acl.grantor = p.proowner AND NOT acl.is_grantable
    )
    AND NOT EXISTS (
      SELECT FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
      WHERE acl.privilege_type = 'EXECUTE' AND acl.grantee <> p.proowner
        AND (acl.is_grantable OR acl.grantee IS DISTINCT FROM to_regrole('sophia_api')::oid)
    )) IS DISTINCT FROM true
) AND NOT EXISTS (
  SELECT FROM protected_relations expected
  LEFT JOIN pg_class c ON c.oid = to_regclass(expected.name)
  LEFT JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE (c.relkind = 'r' AND c.relrowsecurity AND c.relowner = n.nspowner
    AND coalesce(c.relacl, acldefault('r', c.relowner)) = acldefault('r', c.relowner)
    AND NOT EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attacl IS NOT NULL)) IS DISTINCT FROM true
) AND NOT EXISTS (
  SELECT FROM required_triggers expected
  LEFT JOIN pg_trigger t ON t.tgrelid = to_regclass(expected.relation) AND t.tgname = expected.name
  WHERE (NOT t.tgisinternal AND t.tgenabled = 'O' AND t.tgtype = expected.type
    AND t.tgfoid = to_regprocedure(expected.routine)) IS DISTINCT FROM true
) AS ok`

async function capabilityInstalled(c: pg.PoolClient) {
  return (await c.query<{ ok: boolean }>(FINCH_WORK_REPLY_SCHEMA)).rows[0]?.ok === true
}

/** Project-wide capability cannot advertise a reply that can only be sent in one saved Work. */
export async function finchReplyList(
  c: pg.PoolClient,
  list: ConversationList,
  pilot: CreativeFlowPilotScope | undefined,
  actorId: string,
  anonymous: boolean,
): Promise<ConversationList> {
  if (!pilot || list.projectId !== pilot.projectId) return list
  let available = false
  if (!anonymous && actorId === pilot.actorId && list.capability.write && (await capabilityInstalled(c))) {
    const { rows } = await c.query<{ reason: unknown }>(
      'SELECT sophia.conversation_finch_reply_capability($1, $2) AS reason',
      [pilot.projectId, pilot.conversationId],
    )
    available = rows[0]?.reason === null
  }
  return {
    ...list,
    capability: {
      ...list.capability,
      ask: 'unavailable',
      askReason: available ? 'finch_work_reply_ready' : 'finch_work_reply_only',
    },
  }
}

export function refuseFinchReply(): never {
  throw new DomainError('forbidden', 'Sophia replies aren’t enabled for you here.')
}

/** The installed SQL independently guards the same existing writer and revalidates the live grant under its locks. */
export async function requireFinchReplyAddress(
  c: pg.PoolClient,
  pilot: CreativeFlowPilotScope,
  actorId: string,
  anonymous: boolean,
  conversationId: string,
) {
  const { rows } = await c.query<{ project_id: string }>('SELECT project_id FROM sophia.conversations WHERE id = $1', [
    conversationId,
  ])
  if (rows[0]?.project_id !== pilot.projectId) return false
  if (
    anonymous ||
    actorId !== pilot.actorId ||
    conversationId !== pilot.conversationId ||
    !(await capabilityInstalled(c))
  )
    refuseFinchReply()
  return true
}

/** Use the SQL transaction's scoped writer so replay and current-grant checks share stock serialization. */
export async function sendFinchWorkReply(
  c: pg.PoolClient,
  conversationId: string,
  key: string,
  text: string,
  name: string | null,
): Promise<ConversationReceipt> {
  const { rows } = await c.query<{ receipt: ConversationReceipt }>(
    'SELECT sophia.send_finch_conversation_message($1, $2, $3, $4) AS receipt',
    [conversationId, key, text, name],
  )
  const receipt = rows[0]?.receipt
  if (!receipt) throw new DomainError('unavailable', 'The Finch Work reply receipt is unavailable')
  return receipt
}

/** Keep the original display name and other effects intact during receipt lookup. */
export async function recoverFinchWorkReply(
  c: pg.PoolClient,
  conversationId: string,
  key: string,
  text: string,
): Promise<ConversationReceipt> {
  const { rows } = await c.query<{ receipt: ConversationReceipt | null }>(
    'SELECT sophia.recover_finch_conversation_message($1, $2, $3, NULL) AS receipt',
    [conversationId, key, text],
  )
  const receipt = rows[0]?.receipt
  if (!receipt) throw new DomainError('invalid_state', 'No saved Finch message was found for this request')
  return receipt
}
