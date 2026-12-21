import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { claimRuntimeOutbox, dispatchRuntimeOutbox } from '../../packages/persistence/src/dispatch.ts'
import {
  artifacts,
  awaitReady,
  installedFixture,
  readMeter,
  signedTask,
  until,
} from '../support/creative-flow-research-installed.fixture.mjs'
import { acceptSourcedEpisodeBrief } from './creative-flow-sourced-episode-research.mjs'

const databaseUrl = process.env.SOPHIA_DISPOSABLE_DATABASE_URL
const endpoint = databaseUrl ? new URL(databaseUrl) : undefined
const testOptions = {
  timeout: 85_000,
  skip: !artifacts
    ? 'Verified installed runtime artifact required'
    : !(
          endpoint &&
          ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname) &&
          !endpoint.searchParams.has('host')
        )
      ? 'Disposable loopback PostgreSQL is required'
      : false,
}

test(
  'installed Research poll and worker dispatch share project-first locking through signed Stop',
  testOptions,
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'finch-poll-order-'))
    let fixture
    t.after(async () => {
      try {
        await fixture?.runtime.stop()
      } finally {
        await rm(root, { force: true, recursive: true })
      }
    })

    fixture = await installedFixture(t, root)
    const { world, runtime, approval, proceed, trace } = fixture
    const { owner, worker, policy, runtimeId } = world
    const { projectId } = policy
    await awaitReady(world, runtime)
    for (const migration of [
      '0205_creative_flow_finch_metering.sql',
      '0206_creative_flow_ask_delivery.sql',
      '0207_creative_flow_research_receipt_recovery.sql',
      '0208_runtime_poll_lock_order.sql',
    ]) {
      await owner.query(await readFile(new URL('../../db/migrations/' + migration, import.meta.url), 'utf8'))
    }
    const brief = await acceptSourcedEpisodeBrief(world, [])
    await writeFile(approval, JSON.stringify(await world.qualify()), { mode: 0o600 })
    const requestKey = randomUUID()
    const admit = () =>
      world.signed(
        '/api/v1/conversations/' + world.conversationId + '/research/qualified',
        { briefDecisionId: brief.decisionId, question: 'Prepare the fictional Finch Stop handoff.' },
        requestKey,
      )
    const started = await admit()
    assert.equal(started.statusCode, 202, started.body)
    const { task } = started.json()
    fixture.selectOperation(task)
    const [delivery] = await claimRuntimeOutbox(worker, 'fictional-finch-lock-order', 1, 60)
    assert.equal(delivery?.destination, 'native.create')
    assert.equal(delivery.project_id, projectId)
    assert.ok(delivery.lease_token)

    // Only test scheduling uses the owner. The two contending operations keep their real API and
    // worker identities, and the worker still executes the stock checked dispatch under its lease.
    const gate = await owner.connect()
    let dispatched
    try {
      await gate.query('BEGIN')
      const {
        rows: [blocker],
      } = await gate.query('SELECT pg_backend_pid() AS pid')
      await gate.query('SELECT id FROM sophia.outbox WHERE (project_id,id)=($1,$2) FOR UPDATE', [
        projectId,
        delivery.id,
      ])
      dispatched = dispatchRuntimeOutbox(worker, projectId, delivery.id, delivery.lease_token).then(
        (outcome) => ({ outcome }),
        (error) => ({ error }),
      )
      const workerPid = await until(async () => {
        const {
          rows: [blocked],
        } = await owner.query(
          `SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))
         AND query LIKE 'SELECT sophia.dispatch_native_interactive_checked(%'`,
          [blocker.pid],
        )
        return blocked?.pid ?? false
      }, 'checked dispatch did not stop after taking the project lock')
      await until(async () => {
        const { rows } = await owner.query(
          `SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))
         AND query LIKE 'SELECT sophia.runtime_poll(%'`,
          [workerPid],
        )
        return rows.length === 1
      }, 'the installed bridge did not poll behind the dispatch project lock')
      // Old poll also waits on dispatch, but holds this tuple first and deadlocks on release.
      await gate.query('SELECT id FROM sophia.runtime_instances WHERE id=$1 FOR UPDATE NOWAIT', [runtimeId])
    } finally {
      await gate.query('ROLLBACK')
      gate.release()
    }
    const dispatchedResult = await dispatched
    if (dispatchedResult.error) throw dispatchedResult.error
    assert.equal(dispatchedResult.outcome?.result, 'enqueued')
    await until(async () => {
      const observed = await readFile(trace, 'utf8').catch((error) =>
        error.code === 'ENOENT' ? '' : Promise.reject(error),
      )
      if (observed !== 'vault-after-claim\n') return false
      return (await readMeter(world, task)).some((row) => row.claims === 1 && row.delivered === 1)
    }, 'the installed bridge did not receive the queued Research and reach the held vault')

    const before = await signedTask(world, task.taskId)
    const { goalId } = before.task
    const {
      rows: [goal],
    } = await owner.query('SELECT revision::int,authority_epoch::int FROM sophia.goals WHERE (project_id,id)=($1,$2)', [
      projectId,
      goalId,
    ])
    const stopKey = randomUUID()
    const stop = () =>
      world.signed(
        '/api/v1/projects/' + projectId + '/commands',
        {
          kind: 'stop',
          goalId,
          expectedGoalRevision: goal.revision,
          expectedAuthorityEpoch: goal.authority_epoch,
          bodySourceId: null,
        },
        stopKey,
      )
    const stopped = await stop()
    assert.equal(stopped.statusCode, 202, stopped.body)
    assert.deepEqual((await stop()).json(), stopped.json())
    const [stopDelivery] = await claimRuntimeOutbox(worker, 'fictional-finch-lock-order', 1, 60)
    assert.equal(stopDelivery?.destination, 'native.stop')
    assert.equal(stopDelivery.project_id, projectId)
    assert.ok(stopDelivery.lease_token)
    assert.equal(
      (await dispatchRuntimeOutbox(worker, projectId, stopDelivery.id, stopDelivery.lease_token)).result,
      'enqueued',
    )
    const checked = await until(async () => {
      const {
        rows: [counts],
      } = await owner.query(
        `SELECT count(DISTINCT c.id)::int AS commands, count(*) FILTER(WHERE r.stage='checked')::int AS checked
       FROM sophia.runtime_commands c LEFT JOIN sophia.runtime_receipts r ON (r.project_id,r.runtime_command_id)=(c.project_id,c.id)
       WHERE (c.project_id,c.attempt_id,c.kind)=($1,$2,'stop')`,
        [projectId, task.attemptId],
      )
      return counts.checked === 1 && counts
    }, 'the installed bridge did not check the signed Stop')
    assert.deepEqual(checked, { commands: 1, checked: 1 })
    await writeFile(proceed, 'Release the fictional vault after the checked Stop.', { mode: 0o600 })
    const final = await until(async () => {
      const state = await signedTask(world, task.taskId)
      return state.task.state === 'cancelled' && state.task.phase === 'stopped' && state
    }, 'the signed task did not settle to cancelled and stopped')
    assert.equal(final.result, null)
    const replay = await admit()
    assert.equal(replay.statusCode, 202, replay.body)
    assert.equal(replay.json().task.taskId, task.taskId)
    assert.equal(replay.json().message.id, started.json().message.id)
    assert.equal(await readFile(trace, 'utf8'), 'vault-after-claim\n')
    const rows = await readMeter(world, task)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].claims, 1)
    assert.ok(['uncertain', 'released'].includes(rows[0].state), rows[0].state)
    assert.equal(rows[0].metering.metered_response, null)
    await runtime.stop()
    assert.equal(await runtime.retirement, 'retired')
  },
)
