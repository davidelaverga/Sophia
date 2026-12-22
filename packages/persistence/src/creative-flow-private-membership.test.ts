import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { MANAGED_FINCH_EXTENSION_VIEW_SQL, PRIVATE_FINCH_MEMBERSHIP_SQL } from './creative-flow-private-membership.ts'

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
