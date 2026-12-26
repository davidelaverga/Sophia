import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { withActor, withdrawConversationMessage } from '../../packages/persistence/src/index.ts'
import { acceptSourcedEpisodeBrief, dispatchEpisodeCreate } from './creative-flow-sourced-episode-research.mjs'
import {
  artifacts,
  awaitReady,
  installedFixture,
  readMeter,
  signedTask,
  until,
} from '../support/creative-flow-research-installed.fixture.mjs'

test(
  'recovers a lost signed Research 202 after the published task retires',
  {
    timeout: 85_000,
    skip: !process.env.SOPHIA_DISPOSABLE_DATABASE_URL
      ? 'Requires a disposable PostgreSQL server'
      : !artifacts && 'Requires the verified installed runtime artifact',
  },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'sophia-research-recovery-'))
    t.after(() => rm(root, { force: true, recursive: true }))
    const fixture = await installedFixture(t, root, '', 'pair')
    const { world, runtime, approval, proceed, selectOperation, trace } = fixture
    try {
      const migrations = new URL('../../db/migrations/', import.meta.url)
      for (const name of (await readdir(migrations)).filter((file) => file.endsWith('.sql') && file.slice(0, 4) > '0204').sort())
        await world.owner.query(await readFile(new URL(name, migrations), 'utf8'))
      const brief = await acceptSourcedEpisodeBrief(world, [])
      await awaitReady(world, runtime)
      await writeFile(approval, JSON.stringify(await world.qualify()), { mode: 0o600 })
      await writeFile(proceed, 'allow deterministic Research provider', { mode: 0o600 })

      const { projectId } = world.policy
      const { conversationId } = world
      const route = '/api/v1/conversations/' + conversationId + '/research/qualified'
      const input = {
        briefDecisionId: brief.decisionId,
        question: 'Who acts first in each fictional Finch handoff?',
      }
      const key = randomUUID()
      const start = () => world.signed(route, input, key)
      // Capture the raw response only as the test oracle. The retry has no task ID and does not decode it.
      const lost = await start()
      assert.equal(lost.statusCode, 202, lost.body)
      const { rows: [attempt] } = await world.owner.query(
        `SELECT r.task_id AS "taskId",r.attempt_id AS "attemptId"
         FROM sophia.creative_flow_research_runs r JOIN sophia.creative_flow_operations o ON o.id=r.operation_id
         WHERE (r.project_id,o.request_key)=($1,$2)`,
        [projectId, key],
      )
      assert.ok(attempt)
      selectOperation(attempt)
      await dispatchEpisodeCreate(world, 'fictional-recovery-research')

      const published = await until(async () => {
        const detail = await signedTask(world, attempt.taskId)
        const metering = await readMeter(world, attempt)
        return metering[0]?.ended && detail.task.phase === 'result_ready' && detail.result?.provider && detail.result
      }, 'Research did not publish and finish its turn')
      await Promise.race([
        runtime.exited,
        pause(8000, undefined, { ref: false }).then(() => assert.fail('Research runtime did not exit')),
      ])
      assert.equal(await runtime.retirement, 'retired')
      const { rows: [retired] } = await world.owner.query(
        `SELECT ready_state,ready_reason,seen_at>=now()-interval '90 seconds' AS fresh
         FROM sophia.runtime_instances WHERE id=$1`,
        [world.runtimeId],
      )
      assert.deepEqual(retired, { ready_state: 'not_ready', ready_reason: 'Private Research runtime closed', fresh: true })

      const effects = async () => {
        const { rows: [counts] } = await world.owner.query(
          `SELECT
          (SELECT count(*)::int FROM sophia.research_tasks WHERE project_id=$1) AS tasks,
          (SELECT count(*)::int FROM sophia.conversation_messages WHERE conversation_id=$2) AS messages,
          (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1 AND destination='native.create') AS creates,
          (SELECT count(*)::int FROM sophia.creative_flow_research_sends WHERE project_id=$1) AS sends,
          (SELECT count(*)::int FROM sophia.creative_flow_operations WHERE project_id=$1 AND stage='research') AS operations,
          (SELECT sum(settled_micros)::int FROM sophia.creative_flow_operations
           WHERE project_id=$1 AND stage='research') AS settled_micros`,
          [projectId, conversationId],
        )
        return { ...counts, trace: await readFile(trace, 'utf8'), metering: await readMeter(world, attempt) }
      }
      const before = await effects()
      assert.equal(before.tasks, 1)
      assert.equal(before.operations, 1)
      assert.equal(before.creates, 1)
      assert.equal(before.sends, 6)
      assert.equal(before.settled_micros, 6138)
      assert.equal(
        before.metering.filter(({ delivered, state, ended }) => delivered === 1 && state === 'settled' && ended).length,
        6,
      )
      assert.equal(before.trace.split('\n').filter((line) => line.startsWith('provider:')).length, 6)
      assert.equal((await world.signed(route, input, randomUUID())).statusCode, 503)

      const recovered = await start()
      assert.equal(recovered.statusCode, 202, recovered.body)
      assert.match(recovered.headers['cache-control'], /\bno-store\b/)
      assert.deepEqual(recovered.json(), lost.json())
      assert.deepEqual((await signedTask(world, recovered.json().task.taskId)).result, published)
      assert.equal((await world.signed(route, { ...input, question: 'Different question' }, key)).statusCode, 409)
      assert.equal((await world.signed(route, { ...input, briefDecisionId: randomUUID() }, key)).statusCode, 409)
      const setMemberRole = (role) => world.owner.query(
        'UPDATE sophia.project_members SET role=$3 WHERE (project_id,actor_id)=($1,$2)',
        [projectId, world.policy.ownerId, role],
      )
      assert.equal((await setMemberRole('viewer')).rowCount, 1)
      assert.equal((await start()).statusCode, 403)
      assert.equal((await setMemberRole('admin')).rowCount, 1)
      assert.deepEqual((await start()).json(), recovered.json())
      assert.deepEqual(await effects(), before)

      await withActor(world.api, world.policy.ownerId, 'write', (client) =>
        withdrawConversationMessage(client, conversationId, recovered.json().message.id, randomUUID()),
      )
      assert.equal((await start()).statusCode, 503)
      assert.deepEqual(await effects(), before)
      t.diagnostic('Retired ready lease, exact 202 recovery, one delivery, six synthetic sends, 6138 settled microdollars')
    } finally {
      await runtime.stop()
    }
  },
)
