import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import type pg from 'pg'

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

// What 0210 (forgetting a private note with its words) adds after 0209, by its authority. It replaces nothing, so once
// each is checked it is set aside and everything else is still compared with 0208 and 0209 exactly.
const addedBy0210 = [
  ['sophia.forget_personal_words(text,uuid,text)', 'v', true],
  ['sophia.personal_forget_copies(uuid,uuid[])', 's', false],
  ['sophia.personal_forget_reach(uuid)', 's', false],
  ['sophia.personal_forgettable(uuid)', 's', false],
  ['sophia.personal_note_phrases(text)', 'i', false],
  ['sophia.personal_plain(text)', 'i', false],
  ['sophia.personal_reach_digest(uuid,uuid[])', 's', false],
  ['sophia.personal_sophia_writing()', 's', false],
  ['sophia.personal_text_says(text[],text)', 'i', false],
  ['sophia.preview_personal_forget(uuid)', 's', true],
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

export async function assertFinch0209Routines(prior: Awaited<ReturnType<typeof sophiaRoutines>>, current: pg.Client) {
  const expected = new Map(prior)
  for (const [signature, digest] of changedFunctions) {
    const predecessor = expected.get(signature)
    assert.ok(predecessor, `${signature} must exist before 0209`)
    assert.notEqual(digest, predecessor.digest, `${signature} must change in 0209`)
    expected.set(signature, { ...predecessor, digest })
  }
  const { rows: owners } = await current.query<{ name: string }>('SELECT current_user AS name')
  const sessionOwner = owners[0]
  assert.ok(sessionOwner)
  const owner = sessionOwner.name
  for (const [signature, digest, secdef, volatility, searchPath, api] of addedFunctions) {
    assert.equal(expected.has(signature), false, `${signature} must be new in 0209`)
    expected.set(signature, {
      digest,
      owner,
      secdef,
      volatility,
      config: [`search_path=${searchPath}`],
      acl: [`${owner}=X/${owner}`, ...(api ? [`sophia_api=X/${owner}`] : [])],
    })
  }
  const now = await sophiaRoutines(current)
  for (const [signature, volatility, api] of addedBy0210) {
    assert.equal(expected.has(signature), false, `${signature} must be new in 0210`)
    const added = now.get(signature)
    assert.ok(added, `${signature} must exist after 0210`)
    assert.deepEqual(
      { owner: added.owner, volatility: added.volatility, config: added.config, acl: added.acl },
      {
        owner,
        volatility,
        config: [signature.includes('personal_plain') ? 'search_path=pg_catalog' : 'search_path=pg_catalog, sophia'],
        acl: [`${owner}=X/${owner}`, ...(api ? [`sophia_api=X/${owner}`] : [])],
      },
      signature,
    )
    now.delete(signature)
  }
  assert.deepEqual(now, expected)
}
