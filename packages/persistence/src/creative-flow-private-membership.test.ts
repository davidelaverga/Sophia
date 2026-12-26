import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { MANAGED_FINCH_EXTENSION_VIEW_SQL, PRIVATE_FINCH_MEMBERSHIP_SQL } from './creative-flow-private-membership.ts'
import {
  RESEARCH_SENDER_TURN_DEFINITION_MD5,
  RESEARCH_SENDER_TURN_DEFINITION_SHA256,
  RESEARCH_SENDER_TURN_PRESENT,
  RESEARCH_SENDER_TURN_SIGNATURE,
} from './creative-flow-research-sender-catalog.ts'

for (const mode of ['fixed-assembly', 's3-assembler']) {
  test(`private Finch membership is the same at runtime and in ${mode} activation`, () => {
    const file = new URL(`../../../db/candidates/con01-${mode}-activation-check.sql`, import.meta.url)
    const sql = readFileSync(file, 'utf8')
    const predicate = sql.match(
      /-- BEGIN PRIVATE_FINCH_MEMBERSHIP_SQL\n([\s\S]+?)\n +-- END PRIVATE_FINCH_MEMBERSHIP_SQL/u,
    )?.[1]
    assert.ok(predicate, 'Missing private Finch membership SQL block')
    assert.equal(predicate.replace(/^ {7}/gmu, '').replace(/^AND /u, ''), PRIVATE_FINCH_MEMBERSHIP_SQL)
  })
}

for (const mode of ['fixed-assembly', 's3-assembler']) {
  test(`extension-view ACL exception is the same at runtime and in ${mode} activation`, () => {
    const file = new URL(`../../../db/candidates/con01-${mode}-activation-check.sql`, import.meta.url)
    const sql = readFileSync(file, 'utf8')
    const predicate = sql.match(
      /-- BEGIN MANAGED_FINCH_EXTENSION_VIEW_SQL\n([\s\S]+?)\n +-- END MANAGED_FINCH_EXTENSION_VIEW_SQL/u,
    )?.[1]
    assert.ok(predicate, 'Missing managed Finch extension view SQL block')
    assert.equal(predicate.replace(/^ {8}/gmu, '').replace(/^AND NOT /u, ''), MANAGED_FINCH_EXTENSION_VIEW_SQL)
  })
}

test('managed membership preserves the 0211 Research pair and adds the 0212 check only on its footprint', () => {
  const predicate = PRIVATE_FINCH_MEMBERSHIP_SQL
  const entries = Array.from(
    predicate.matchAll(/\('sophia_creative_flow_research_sender','([^']+)'\)/gu),
    (entry) => entry[1],
  )
  assert.deepEqual(entries, [
    'sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)',
    'sophia.record_creative_flow_research_metered_response(uuid,jsonb)',
  ])
  assert.ok(
    predicate.includes(
      `UNION ALL SELECT 'sophia_creative_flow_research_sender','${RESEARCH_SENDER_TURN_SIGNATURE}',
      '${RESEARCH_SENDER_TURN_DEFINITION_SHA256}'
    WHERE ${RESEARCH_SENDER_TURN_PRESENT}`,
    ),
  )
})

for (const mode of ['fixed-assembly', 's3-assembler']) {
  test(`0212 requires an exact sender-only entry over Research delivery in ${mode} activation`, () => {
    const file = new URL(`../../../db/candidates/con01-${mode}-activation-check.sql`, import.meta.url)
    const sql = readFileSync(file, 'utf8')
    assert.ok(
      sql.includes(
        `('${RESEARCH_SENDER_TURN_SIGNATURE}','${RESEARCH_SENDER_TURN_DEFINITION_MD5}',
       '${RESEARCH_SENDER_TURN_DEFINITION_SHA256}',false)`,
      ),
    )
    assert.ok(
      sql.includes(
        "UNION ALL SELECT 'research',d.f,d.sha FROM research_sender_turn_def d, research_sender_turn_profile p WHERE p.present",
      ),
    )
    assert.ok(
      sql.includes(
        'FROM research_sender_turn_profile s, research_delivery_profile d WHERE s.present AND NOT d.present',
      ),
    )
  })
}
