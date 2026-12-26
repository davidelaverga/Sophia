import { X509Certificate } from 'node:crypto'
import pg from 'pg'
import {
  MANAGED_FINCH_EXTENSION_VIEW_SQL,
  PRIVATE_FINCH_MEMBERSHIP_SQL,
} from '../../packages/persistence/src/creative-flow-private-membership.ts'

export const viewerRole = 'sophia_creative_flow_viewer'
const sessionEndpoint = 'aws-0-us-west-1.pooler.supabase.com'
const sessionRole = `${viewerRole}.ikigawvpaxnvdjzzzhws`
const supavisorRoot = '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA'

type ViewerTransport = 'direct' | 'supavisor-session-v1'

export function viewerTransport(value: string | undefined): ViewerTransport {
  if (value === undefined || value === 'direct') return 'direct'
  if (value === 'supavisor-session-v1') return value
  throw new Error('Viewer database transport unavailable')
}

const resolve = 'sophia.resolve_managed_explore_preview(text)'
const mark = 'sophia.mark_managed_explore_preview_served(text)'

// Effective privileges include PUBLIC. Refuse inherited roles, ownership, direct data access and any extra
// application routine. Standard PostgreSQL catalog functions remain available for the attestation itself.
const qualifySql = `
 WITH app_schema AS (
   SELECT oid FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema'
 ), expected(oid) AS (
   VALUES (to_regprocedure($2)::oid), (to_regprocedure($3)::oid)
 )
 SELECT EXISTS (
   SELECT FROM pg_roles r
   WHERE r.rolname = $1 AND r.rolname = current_user AND r.rolname = session_user
     AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
     AND ${PRIVATE_FINCH_MEMBERSHIP_SQL}
     AND NOT EXISTS (SELECT FROM pg_shdepend d WHERE d.refclassid = 'pg_authid'::regclass
       AND d.refobjid = r.oid AND d.deptype = 'o')
 )
 AND (NOT $4 OR EXISTS (SELECT FROM pg_stat_ssl WHERE pid = pg_backend_pid() AND ssl))
 AND coalesce(nullif(current_setting('sophia.actor_id', true), ''), '') = ''
 AND NOT has_database_privilege(current_database(), 'CREATE, CONNECT WITH GRANT OPTION, TEMP WITH GRANT OPTION')
 AND has_schema_privilege(to_regnamespace('sophia'), 'USAGE')
 AND (SELECT count(*) FROM expected e JOIN pg_proc p USING (oid)
      WHERE p.prokind = 'f' AND p.prosecdef AND cardinality(p.proconfig) = 1
        AND replace(p.proconfig[1], ' ', '') = 'search_path=pg_catalog,sophia'
        AND has_function_privilege(p.oid, 'EXECUTE')
        AND NOT has_function_privilege(p.oid, 'EXECUTE WITH GRANT OPTION')) = 2
 AND NOT EXISTS (SELECT FROM app_schema n WHERE has_schema_privilege(n.oid, 'CREATE, USAGE WITH GRANT OPTION'))
 AND NOT EXISTS (
   SELECT FROM pg_proc p JOIN app_schema n ON n.oid = p.pronamespace
   WHERE has_schema_privilege(n.oid, 'USAGE') AND has_function_privilege(p.oid, 'EXECUTE')
     AND NOT EXISTS (SELECT FROM expected e WHERE e.oid = p.oid)
 )
 AND NOT EXISTS (
   SELECT FROM pg_class c JOIN app_schema n ON n.oid = c.relnamespace
   WHERE (EXISTS (SELECT FROM aclexplode(c.relacl) acl WHERE acl.grantee IN (0,current_user::regrole::oid))
      OR EXISTS (SELECT FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) acl
        WHERE a.attrelid=c.oid AND acl.grantee IN (0,current_user::regrole::oid)))
      AND NOT ${MANAGED_FINCH_EXTENSION_VIEW_SQL}
 ) AS qualified`

async function qualify(client: Pick<pg.Pool, 'query'>, pooledSession: boolean) {
  const { rows } = await client.query<{ qualified: unknown }>(qualifySql, [viewerRole, resolve, mark, pooledSession])
  if (rows[0]?.qualified !== true) throw new Error('Viewer database authority unavailable')
}

function verifyUrl(url: URL, username: string) {
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.username !== username ||
    !url.password ||
    !url.hostname ||
    url.pathname.length < 2 ||
    url.search ||
    url.hash
  ) {
    throw new Error('Viewer database binding unavailable')
  }
}

function sessionRoot(url: URL, sessionCa: string | undefined) {
  if (url.hostname !== sessionEndpoint || url.port !== '5432' || url.pathname !== '/postgres') {
    throw new Error('Viewer database binding unavailable')
  }
  if (!sessionCa) throw new Error('Viewer session root unavailable')
  const root = new X509Certificate(sessionCa)
  if (root.fingerprint256 !== supavisorRoot) throw new Error('Viewer session root unavailable')
  return root.toString()
}

export function viewerPool(connectionString: string, transport: ViewerTransport = 'direct', sessionCa?: string) {
  const url = new URL(connectionString)
  const pooledSession = transport === 'supavisor-session-v1'
  verifyUrl(url, pooledSession ? sessionRole : viewerRole)
  const ca = pooledSession ? sessionRoot(url, sessionCa) : undefined
  const pool = new pg.Pool({
    connectionString,
    ssl: { rejectUnauthorized: true, ...(pooledSession && { ca }) },
    ...(pooledSession && { query_timeout: 2500 }),
    max: 1,
    connectionTimeoutMillis: 2500,
    idleTimeoutMillis: 5000,
    statement_timeout: 2000,
    options: '-c search_path=pg_catalog',
    application_name: 'sophia-creative-flow-viewer',
  })
  pool.on('error', () => {})
  return pool
}

interface RetainedEntry {
  text: unknown
  expiresAt: unknown
  entrySha256: unknown
  byteLength: unknown
  projectId: unknown
  sourceId: unknown
  storageKey: unknown
}

export function viewerAuthority(pool: pg.Pool, transport: ViewerTransport = 'direct') {
  const pooledSession = transport === 'supavisor-session-v1'
  async function transaction<Result>(readOnly: boolean, run: (client: pg.PoolClient) => Promise<Result>) {
    const client = await pool.connect()
    let completed = false
    try {
      await client.query(readOnly ? 'BEGIN READ ONLY' : 'BEGIN')
      await client.query("SET LOCAL statement_timeout = '2s'; SET LOCAL lock_timeout = '1s'")
      if (pooledSession) await client.query('SET LOCAL search_path = pg_catalog')
      await qualify(client, pooledSession)
      const result = await run(client)
      await client.query('COMMIT')
      completed = true
      return result
    } finally {
      // Destroy an interrupted transaction. The database rolls it back as the socket closes.
      client.release(!completed)
    }
  }

  function operation<Result>(readOnly: boolean, query: string, permit: string) {
    return transaction(readOnly, async (client) => {
      const { rows } = await client.query<{ result: Result }>(query, [permit])
      return rows[0]?.result
    })
  }

  return {
    check: () => (pooledSession ? transaction(true, async () => {}) : qualify(pool, false)),
    async readPermit(this: void, permit: string) {
      const result = await operation<RetainedEntry | null>(
        true,
        'SELECT sophia.resolve_managed_explore_preview($1) AS result',
        permit,
      )
      if (
        typeof result?.text !== 'string' ||
        typeof result.expiresAt !== 'string' ||
        typeof result.entrySha256 !== 'string' ||
        typeof result.byteLength !== 'number' ||
        !Number.isSafeInteger(result.byteLength) ||
        typeof result.projectId !== 'string' ||
        typeof result.sourceId !== 'string' ||
        result.storageKey !== `inline/${result.projectId}/${result.sourceId}`
      ) {
        return null
      }
      return {
        expiresAt: result.expiresAt,
        entrySha256: result.entrySha256,
        byteLength: result.byteLength,
        bytes: Buffer.from(result.text, 'utf8'),
      }
    },
    async recordServed(this: void, permit: string) {
      return (
        (await operation<unknown>(false, 'SELECT sophia.mark_managed_explore_preview_served($1) AS result', permit)) ===
        true
      )
    },
  }
}
