import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PRIVATE_FINCH_MEMBERSHIP_SQL } from './creative-flow-private-membership.ts'

for (const mode of ['fixed-assembly', 's3-assembler']) {
  test(`private Finch membership is the same at runtime and in ${mode} activation`, () => {
    const file = new URL(`../../../db/candidates/con01-${mode}-activation-check.sql`, import.meta.url)
    const sql = readFileSync(file, 'utf8')
    const marked = sql.match(
      /-- BEGIN PRIVATE_FINCH_MEMBERSHIP_SQL\n([\s\S]+?)\n +-- END PRIVATE_FINCH_MEMBERSHIP_SQL/u,
    )
    assert.ok(marked)
    const predicate = marked[1].replace(/^ {7}/gmu, '').replace(/^AND /u, '')
    assert.equal(predicate, PRIVATE_FINCH_MEMBERSHIP_SQL)
  })
}
