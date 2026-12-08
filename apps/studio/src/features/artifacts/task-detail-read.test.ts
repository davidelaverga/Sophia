import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '../../api/client.ts'
import { fenced, reportFenceKey, reportRead, type ReportFence } from './report-read.ts'
import {
  currentTaskRead,
  ownedTaskRead,
  stampedTaskRead,
  taskAuthority,
  taskFenced,
  taskQueryOf,
  type TaskScope,
} from './task-detail-read.ts'

// The task's refusal belongs to this account and project. A held older answer and a 503 leave it in place.
const P = 'p1'
const T = 't1'
const scope = (account: string): TaskScope => ({ account, projectId: P, taskId: T })
const taskOf = (client: QueryClient, at: TaskScope) => taskFenced(taskAuthority({ client, ...at }))
const reportOf = (c: QueryClient, a: string) =>
  fenced(c.getQueryData<ReportFence>(reportFenceKey(a)) ?? { refusedAt: 0, allowedFrom: 0 })
const refuse = (status: number, code: string) => () => Promise.reject(new ApiError(status, code, 'No', 'never'))

describe('a native task’s own refusal', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  before(() => {
    const saved = new Map<string, string>()
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => saved.get(key) ?? null,
        setItem: (key: string, value: string) => saved.set(key, value),
      },
    })
  })
  after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })

  it('keeps the task’s refusal for its account and project, including in a new cache', async () => {
    const at = scope('member')
    const client = new QueryClient()
    await assert.rejects(ownedTaskRead({ client, ...at }, refuse(422, 'not_found')))
    assert.equal(taskOf(client, at), true)
    assert.equal(taskOf(new QueryClient(), at), true, 'the same account in a new cache')
    assert.equal(taskOf(client, { ...at, taskId: 't2' }), false, 'another task')
    assert.equal(taskOf(client, { ...at, projectId: 'p2' }), false, 'another project')
    assert.equal(taskOf(client, scope('other-account')), false, 'another account')
  })

  it('a held older 200 never lifts it, a later 503 keeps it, a task GET since lifts it', async () => {
    const at = scope('ordered')
    const client = new QueryClient()
    const owner = { client, ...at }
    let answer!: (v: string) => void
    const older = ownedTaskRead({ ...owner, client: new QueryClient() }, () => new Promise<string>((r) => (answer = r)))
    await assert.rejects(ownedTaskRead(owner, refuse(403, 'forbidden')))
    answer('old')
    await older
    assert.equal(taskOf(new QueryClient(), at), true, 'late older answer from a previous cache')
    await assert.rejects(ownedTaskRead(owner, refuse(503, 'unavailable')))
    assert.equal(taskOf(client, at), true, 'later ordinary failure')
    await ownedTaskRead(owner, () => Promise.resolve('fresh'))
    assert.equal(taskOf(new QueryClient(), at), false, 'a task GET set out since')
  })

  it('task and report authority stay apart', async () => {
    const at = scope('separate')
    const client = new QueryClient()
    await assert.rejects(ownedTaskRead({ client, ...at }, refuse(422, 'not_found')))
    assert.equal(reportOf(client, 'a1'), false, 'a task refusal marks no report')
    await reportRead('a1', () => Promise.resolve(['v']))({ client })
    assert.equal(taskOf(client, at), true, 'a report read does not lift the task')
  })

  it('only a current allowed read can supply a historical receipt’s derived task status', async () => {
    const owner = { client: new QueryClient(), ...scope('checked-receipt') }
    const first = await stampedTaskRead(owner, () => Promise.resolve('first'))
    const delayed = Promise.withResolvers<string>()
    const old = stampedTaskRead(owner, () => delayed.promise)
    await assert.rejects(ownedTaskRead(owner, refuse(403, 'forbidden')))
    await assert.rejects(stampedTaskRead(owner, refuse(503, 'unavailable')))
    assert.equal(currentTaskRead(taskAuthority(owner), first.readFrom), false)
    const fresh = await stampedTaskRead(owner, () => Promise.resolve('fresh'))
    delayed.resolve('old')
    const earlier = await old
    assert.equal(currentTaskRead(taskAuthority(owner), earlier.readFrom), false)
    assert.equal(currentTaskRead(taskAuthority(owner), fresh.readFrom), true)
  })

  it('Try again finds every reader’s query of this task (origin variant included), none of another task or project', () => {
    const client = new QueryClient()
    for (const key of [
      ['native-task', P, T, 'research', 'r1', 'Davide'],
      ['native-task', P, T, 'notice', 3, 'Davide'],
      ['native-task-origin', P, T, 'Davide'],
      ['native-task', P, 't2', 'Davide'],
      ['native-task-origin', 'p2', T, 'Davide'],
      ['report-versions', 'a1', 'Davide'],
    ])
      client.setQueryData(key, { ok: true })
    const found = client
      .getQueryCache()
      .findAll({ predicate: taskQueryOf(P, T) })
      .map((q) => q.queryKey)
    assert.deepEqual(found.length, 3)
    assert.ok(found.every((k) => k[1] === P && k[2] === T))
  })
})
