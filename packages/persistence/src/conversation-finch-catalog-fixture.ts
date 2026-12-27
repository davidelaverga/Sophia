import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import type pg from 'pg'
import {
  RESEARCH_SENDER_TURN_DEFINITION_SHA256,
  RESEARCH_SENDER_TURN_SIGNATURE,
} from './creative-flow-research-sender-catalog.ts'

// Full pg_get_functiondef fingerprints reviewed on 0209, separate from the sealed S1-S4 bodies.
const changedFunctions = [
  [
    'sophia.conversation_ask(uuid,uuid,sophia.conversation_messages)',
    '13eec7af96d6e606d61583f95524def0712f9298bd534dc334be905f9a4af695',
  ],
  ['sophia.conversation_ask_capability(uuid)', '7bfd8a95acc410c5b87811b1905bbbfccb2c0e069a2fca8aba79cb135600a4f5'],
  ['sophia.conversation_dispatch(sophia.outbox)', 'b72666963ff6177e8f4c4fa119b82b527ec984b70cec05dd0f42a82271121e58'],
  ['sophia.conversation_set_grant(uuid,jsonb)', 'a3448c7101ea1efcdeb6f8886505318af5822c8c9d58bcf2678e07fc37bf81bb'],
  [
    'sophia.runtime_conversation_claim(bytea,text,text,jsonb)',
    'de37b860b11dc61c08a10294072dc5474b4fef6d99b18b4a9c60cfc52861d713',
  ],
  [
    'sophia.runtime_conversation_go(bytea,text,text,jsonb)',
    'c0c7455d5e916db3e0f9c57c9db31a4f2a600c4623eca8d0e8c69ea44f292c91',
  ],
  [
    'sophia.send_conversation_message(uuid,text,text,boolean,text)',
    'a8b9090b76315dec65776b1c2f0c2f50648651a2e9d32f214bfebb9c08d227ef',
  ],
] as const

// New functions have either owner-only or owner-and-API EXECUTE. None has a grant option.
const addedFunctions = [
  [
    'sophia.conversation_bind_finch_work(uuid,uuid,uuid,uuid,bigint,text)',
    'f8e60a82e9654332d3f07c9ff4e289244398a9dca140b012a8ba03a182270ad1',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.conversation_finch_binding_kept()',
    '81ae69da8f212f93365894318ac4677305b32fe5486ba283d10eab9979c93289',
    false,
    'v',
    'pg_catalog',
    false,
  ],
  [
    'sophia.conversation_finch_reply_capability(uuid,uuid)',
    'bcdd7a93f2c611984432c64418576943c8718c57a7f9f9103ed21f735b0a26f9',
    true,
    's',
    'pg_catalog, sophia',
    true,
  ],
  [
    'sophia.conversation_finch_reply_current(sophia.conversation_replies,text,uuid)',
    '4b369696019e05dd30f47d7e3bfee9878b9e000a2654c067579f874cd06edbb7',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.conversation_finch_reservation_scope()',
    'a5a88f6384b66c1304f8203c25a36101b66f6dac6eda59e565ab5146e90fdb13',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.conversation_finch_scope_matches(sophia.conversation_grants,uuid,uuid)',
    '3473144451436fa8363eb7bf907512106fa8c0a696c74ca3c3e3edd80881f15e',
    false,
    's',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.conversation_finch_send_semantic(uuid,text)',
    '234deb69b9e1d9c8156f34dbadd08fa017f0c493e7f90cee03ecd3c9d7ac0f76',
    false,
    'i',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.conversation_reply_capability_for(uuid,uuid,boolean)',
    'ba8af141e384b7e425f8e8088dde8e90f7ff8732f9c9a03b33cd370920d3b874',
    true,
    's',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.recover_finch_conversation_message(uuid,text,text,text)',
    'eab576b0a33c4281cc1c324dbe1ffe5249a54ecd44b70ced6f6fa5e44a04d9f4',
    true,
    'v',
    'pg_catalog, sophia',
    true,
  ],
  [
    'sophia.send_finch_conversation_message(uuid,text,text,text)',
    '192fe452df0c87d1dd59b3765cb4dda9f1d304e141a84824bd9a654174d7121f',
    true,
    'v',
    'pg_catalog, sophia',
    true,
  ],
] as const

// Full 0210 fingerprints were measured on PG16.16 and PG17.6.
const solChangedFunctions = [
  [
    'sophia.creative_flow_claim_core(uuid,uuid,text,boolean)',
    'a4550ad88058a86b43095b57a77b14aff3c13623a19addcd47cf699663c7c10f',
  ],
  [
    'sophia.creative_flow_finch_scope(bytea,text,text,jsonb)',
    '9c4716408cb39e6e5ec9d2c1541d9b9f7c2452a4a42ed57aa4433a2b7170627e',
  ],
  [
    'sophia.creative_flow_live_check(sophia.creative_flow_operations)',
    'fcf1c60fb0ce00f111614224c45b44d39e4eb64d693cfa956ad3a9798b6ee14d',
  ],
  ['sophia.creative_flow_payer_isolated(uuid)', '4274c7fd63128a95428f848974f57aedb4c6ddf84e54e0d39c684d893d9a40a2'],
  [
    'sophia.creative_flow_queue_core(uuid,text,jsonb,boolean)',
    'f648db0bb78635b6d7d689d8024483473dd83f400f611fb97f1b896bda124755',
  ],
  [
    'sophia.creative_flow_research_authorized(sophia.creative_flow_research_runs,boolean)',
    '01045e1cb02c8fcdbfbc1ac4d461edc73f15224efcdcddd78026c687b3052515',
  ],
  [
    'sophia.native_interactive_qualified(sophia.native_interactive_grants,sophia.runtime_instances)',
    '1877ab21a9b70dd7915af2d7b659066adcea283b5bd6cf614ab5345a93c5ea03',
  ],
  [
    'sophia.start_qualified_work_research(uuid,uuid,text,text)',
    'c21a5c936e88b76ae8ffa9120e3af967839147a62d77e0338f5b1865cae63d07',
  ],
] as const

const solAddedFunctions = [
  [
    'sophia.creative_flow_live_funding_denial(sophia.creative_flow_resources,sophia.creative_flow_operations,boolean)',
    '30cb3a0285fbf24e3e5f9720b4c487943c8afaee89ede5b7437ff55003af6b34',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.creative_flow_sol_finch_grant_current(sophia.native_interactive_grants)',
    'e981a9b7fa8f11f60babfb7e8f685f8cf623d7bbd2698c10abfbabf65ef16bd0',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.creative_flow_sol_finch_policy()',
    'bbb3adaf11f1c8db2b4cbd7fd96b132aa731c27cdd54705612b015bc9ef6937e',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.creative_flow_sol_finch_sources(sophia.native_interactive_runs,sophia.creative_flow_finch_policies,sophia.native_sourced_explore_inputs,sophia.native_interactive_revisions)',
    '16be4cbadb55364058b67e6fb089c31145ff2a8e79436f83e24a9ca5234a23b7',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.creative_flow_sol_live_check(sophia.creative_flow_operations,sophia.creative_flow_resources)',
    '17926690f316223d6324b9050d8e545df5d9fe6d7838baae203c84d42f478077',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.creative_flow_sol_research_current(sophia.creative_flow_research_executors,uuid)',
    '14fe3e4bc664b836d376b501d25997caad0591aa404514e829b655c91e445f73',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.creative_flow_sol_research_policy()',
    'a3823e988e6ff8544c8fe2f083f9c6819d412c59b2923ae2009a3dd6d6974c1f',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.creative_flow_sol_scope_current(sophia.creative_flow_sol_work,sophia.creative_flow_resources)',
    '3cf716eb69aea2080dbd4e4a4015bd9685d58bdf156fe00c494b779c28c0ed39',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.creative_flow_sol_work_enroll()',
    '3109d22256561f1b03d46c5a13324db0f6db4c56e2bc5010a22577672cca0b55',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.creative_flow_stage_payer()',
    '9edf27da3d89056925f127e6e3c008cc18f3dbe7d3d01f5a1b2a19543091f75f',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
] as const

// 0211 is additive. PG16.16 and PG17.6 produce the same five full definitions and routine ACLs.
const researchDeliveryFunctions = [
  [
    'sophia.prune_work_research_delivery()',
    '0dfdcf2dd36906e0ed76b6cdd9e96dfebc94350447194f6449e638317eba4be8',
    true,
    'v',
    'pg_catalog, sophia',
    true,
  ],
  [
    'sophia.read_work_research_delivery(uuid,uuid,uuid,text)',
    '5e437e9699a54a7826e1a2ed45f333447f9456eb73931492b5c6b8623d12cdfc',
    true,
    's',
    'pg_catalog, sophia',
    true,
  ],
  [
    'sophia.runtime_work_research_delivery(bytea,text,text,jsonb)',
    '1bc89806ce10f64381a6bb12c8ae55c79f0ae4475ba00f606d641e38c6758e28',
    true,
    'v',
    'pg_catalog, sophia',
    true,
  ],
  [
    'sophia.stage_work_research_delivery(uuid,uuid,bytea)',
    '71baa77d3ca20b8e21eddf4f007510adee77192a4a48bb450e5d4065a18d3786',
    true,
    'v',
    'pg_catalog, sophia',
    true,
  ],
  [
    'sophia.start_work_research_delivery(uuid,uuid,text,text)',
    '244eaa4872cbe00a473b5958e4f3a11f953e993cc2123db8403591996bbbd8b6',
    true,
    'v',
    'pg_catalog, sophia',
    true,
  ],
] as const

// 0213 is additive. Only the authenticated Work entry point is a definer or grants API execution.
// Pin the complete pg_get_functiondef bytes on both PostgreSQL 16 and 17.
const retainedB2Functions = [
  [
    'sophia.clear_retained_b2_bundle()',
    '0e0a0d312dbe525445d394f68e3de60268ff19189367b613c5b850062cba7f66',
    false,
    'v',
    'pg_catalog',
    false,
  ],
  [
    'sophia.enroll_retained_b2(uuid,uuid,uuid,timestamp with time zone,jsonb,jsonb)',
    '5d3e01bd3574d2ecfe39252d5b063616f4f1f13aeceb9bb3eb75727d63f55daf',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.erase_retained_b2()',
    '4f61503863f4bb3837513f2a9c725333f0448151b2e4a63ff6b6d290c20dcbd6',
    false,
    'v',
    'pg_catalog',
    false,
  ],
  [
    'sophia.keep_retained_b2()',
    '12c77416a4ad6cd49fa1a29cb629ef85df5f9f9822b1178fb3cf734bdd0c7cb0',
    false,
    'v',
    'pg_catalog',
    false,
  ],
  [
    'sophia.lock_retained_b2_work(uuid,uuid,uuid)',
    '9b8471549350fad3e965eec6a6b237af42f8235ba2f96baf715dcc0c6fc00469',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.purge_retained_b2(uuid,uuid,uuid)',
    '7f43e226e191f792d3c433bf41bf3a4bac0c39d22ce6ca042268bfa1f5b53b5d',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.retained_b2_matches(jsonb,jsonb)',
    '0461e48a3a420924e17b65e2195eebee7533518467f52e96260b24b7b88cec4e',
    false,
    'i',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.retained_b2_seal(sophia.retained_b2_grants,jsonb,uuid,text)',
    '89dbb8ae6421756e7933458ecfc458126f4d47ded15ee8b437f74bc63dbab6ab',
    false,
    'v',
    'pg_catalog, sophia',
    false,
  ],
  [
    'sophia.retained_b2_work(uuid,uuid,text,text,jsonb)',
    'c2f4b88e5cbe6adf04f31827cb722c17d1e27b47383f14c476cc61dbca92bced',
    true,
    'v',
    'pg_catalog, sophia',
    true,
  ],
] as const

type RoutineIdentity = {
  signature: string
  definition: string
  owner: string
  secdef: boolean
  volatility: string
  config: string[] | null
  acl: string[] | null
}

export async function sophiaRoutines(c: pg.Client) {
  const { rows } = await c.query<RoutineIdentity>(`SELECT oid::regprocedure::text AS signature,
    pg_get_functiondef(oid) AS definition,proowner::regrole::text AS owner,prosecdef AS secdef,
    provolatile AS volatility,proconfig AS config,proacl::text[] AS acl
    FROM pg_proc WHERE pronamespace='sophia'::regnamespace AND prokind IN ('f','p') ORDER BY 1`)
  return new Map(
    rows.map(({ signature, definition, ...metadata }) => [
      signature,
      { ...metadata, digest: createHash('sha256').update(definition).digest('hex') },
    ]),
  )
}

export async function assertFinchRoutines(prior: Awaited<ReturnType<typeof sophiaRoutines>>, current: pg.Client) {
  const expected = new Map(prior)
  for (const [signature, digest] of [...changedFunctions, ...solChangedFunctions]) {
    const predecessor = expected.get(signature)
    assert.ok(predecessor, `${signature} must exist before the Finch changes`)
    assert.notEqual(digest, predecessor.digest, `${signature} must change at the reviewed migration`)
    expected.set(signature, { ...predecessor, digest })
  }
  const { rows: owners } = await current.query<{ name: string }>('SELECT current_user AS name')
  const sessionOwner = owners[0]
  assert.ok(sessionOwner)
  const owner = sessionOwner.name
  for (const [signature, digest, secdef, volatility, searchPath, api] of [
    ...addedFunctions,
    ...solAddedFunctions,
    ...researchDeliveryFunctions,
    ...retainedB2Functions,
    [RESEARCH_SENDER_TURN_SIGNATURE, RESEARCH_SENDER_TURN_DEFINITION_SHA256, true, 'v', 'pg_catalog, sophia', false],
  ] as const) {
    assert.equal(expected.has(signature), false, `${signature} must be new in 0209 through 0213`)
    expected.set(signature, {
      digest,
      owner,
      secdef,
      volatility,
      config: [`search_path=${searchPath}`],
      acl: [`${owner}=X/${owner}`, ...(api ? [`sophia_api=X/${owner}`] : [])],
    })
  }
  assert.deepEqual(await sophiaRoutines(current), expected)
}
