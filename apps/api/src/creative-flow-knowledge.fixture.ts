// Fictional Finch Knowledge bytes and a separate, uncarried Personal note for the combined loopback fixture.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type pg from 'pg'
import { FINCH, OWNER } from './creative-flow-resource-fixture.ts'

const raw = readFileSync(new URL('./fixtures/finch-explore-source/behavior-contract.json.fixture', import.meta.url))
assert.equal(
  createHash('sha256').update(raw).digest('hex'),
  '1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506',
)
const fixture: unknown = JSON.parse(raw.toString('utf8'))

function interaction(which: 'A' | 'B') {
  assert(fixture && typeof fixture === 'object')
  const directions: unknown = Reflect.get(fixture, 'directions')
  assert(directions && typeof directions === 'object')
  const direction: unknown = Reflect.get(directions, which)
  assert(direction && typeof direction === 'object')
  const text: unknown = Reflect.get(direction, 'interaction')
  assert(typeof text === 'string')
  return text
}

export const KNOWLEDGE_CANARY = 'CF04B_KNOWLEDGE_CANARY'
export const PERSONAL_CANARY = 'CF04B_PERSONAL_CANARY'
const passage = `Direction A: ${interaction('A')}`
const markdown = `# Fictional Finch Work evidence\n\n${passage}\n\nDirection B: ${interaction('B')}\n\n${KNOWLEDGE_CANARY}\n`
const locator = {
  block: 1,
  word: 0,
  count: Array.from(passage.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)).length,
}

export async function seedCreativeFlowKnowledge(owner: pg.Pool) {
  const [artifactId, versionId, goalId] = [randomUUID(), randomUUID(), randomUUID()]
  await owner.query(
    `INSERT INTO sophia.goals(project_id,id,title,outcome,criteria,mission_revision)
      VALUES($1,$2,'Read fictional Finch evidence','Compare the fictional workflows','[]',1)`,
    [FINCH, goalId],
  )
  await owner.query(
    "INSERT INTO sophia.artifacts(project_id,id,title,format) VALUES($1,$2,'Fictional Finch evidence','markdown')",
    [FINCH, artifactId],
  )
  const { rows } = await owner.query<{ source_id: string }>(
    `INSERT INTO sophia.artifact_versions(project_id,id,artifact_id,source_id,source_hash,goal_id,
        goal_revision,authority_epoch,state,version_number)
      SELECT $1,$2,$3,(src).id,(src).sha256,$4,1,1,'stable',1
      FROM (SELECT sophia.put_text_source($1,$5,'text/markdown',$6) AS src) s
      RETURNING source_id`,
    [FINCH, versionId, artifactId, goalId, OWNER, markdown],
  )
  const source = rows[0]
  assert.ok(source)
  await owner.query('UPDATE sophia.artifacts SET stable_version_id=$2 WHERE project_id=$1 AND id=$3', [
    FINCH,
    versionId,
    artifactId,
  ])
  await owner.query("INSERT INTO sophia.personal_notes(owner_id,body,kept_by) VALUES($1,$2,'person')", [
    OWNER,
    PERSONAL_CANARY,
  ])
  return { artifactId, versionId, sourceId: source.source_id, passage, locator }
}
