import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SlideHost, designer } from '../../renderers/web/deck/host.ts'
import { validate, digest } from '../../renderers/web/deck/outline.ts'
import { brief, edit, facts, replay } from '../support/slide-app/standin.mjs'
const native = { skip: !process.env.SC1_CALDER || process.env.SC1_NATIVE_REQUIRED !== '1' }
const op = digest('op'),
  key = digest('message')
function fixture() {
  const file = join(mkdtempSync(join(tmpdir(), 'sc1-returns-')), 'db')
  const grant = {
    actor: 'owner',
    scope: 'one',
    role: designer,
    attempt: 'bound',
    audience: 'private',
    remaining: 3,
    epoch: 1,
    allowed: true,
  }
  const open = () => new SlideHost(file, () => grant)
  return { open, grant }
}
function snapshot() {
  return validate({ facts, slides: JSON.parse(replay({ goal: brief })), offsets: {} })
}
test('an unfinished or fenced operation cannot yield a handback', () => {
  const { open } = fixture()
  const host = open()
  try {
    host.reserveConversation(op, '', key)
    assert.throws(() => host.handback(op, ''), /stale result/)
    host.dispatchConversation(op, key)
    assert.throws(() => host.handback(op, ''), /stale result/)
    assert.equal(host.status(op).wake, 'reconcile')
    host.control(op, 'stop')
    assert.throws(() => host.handback(op, ''), /stopped/)
  } finally {
    host.close()
  }
})
test('optional exhibits are a host setting and do not weaken the qualification profile', native, () => {
  const input = snapshot()
  assert.equal(input.slides.length, 4)
  assert.throws(() => validate({ ...input, facts: { ...facts, exhibits: 'other' } }))
  const { exhibits, ...strict } = facts
  assert.equal(exhibits, 'optional')
  assert.throws(() => validate({ ...input, facts: strict }))
  input.slides[1].kind = 'data'
  input.slides[1].layout.chart = [0, 0, 500, 500]
  assert.throws(() => validate(input))
})
test('held, revoked and late completion cannot apply or restart the writer', native, async () => {
  const { open, grant } = fixture()
  const host = open()
  try {
    host.reserveConversation(op, '', key)
    host.control(op, 'hold')
    assert.throws(() => host.dispatchConversation(op, key))
    host.control(op, 'resume')
    assert.throws(() => host.dispatchConversation(op, digest('wrong')))
    host.dispatchConversation(op, key)
    assert.throws(() => host.reserveConversation(digest('other'), '', key))
    grant.allowed = false
    await assert.rejects(host.returnConversation(op, key, snapshot(), async () => true))
    grant.allowed = true
    await assert.rejects(
      host.returnConversation(op, key, snapshot(), async () => false),
      /changed/,
    )
    await assert.rejects(
      host.returnConversation(op, key, snapshot(), async () => {
        host.control(op, 'stop')
        return true
      }),
      /stopped/,
    )
    assert.equal(host.status(op).state, 'stopped')
    assert.equal(host.status(op).sha, null)
  } finally {
    host.close()
  }
})
test(
  'reopen and duplicate completion retain the old bytes, stale parent cannot fork a second child',
  native,
  async () => {
    const { open, grant } = fixture()
    let host = open()
    try {
      const input = snapshot()
      host.reserveConversation(op, '', key)
      host.dispatchConversation(op, key)
      const a = await host.returnConversation(op, key, input, async () => true)
      const first = host.handback(op, '')
      assert.deepEqual(first, { operation: op, parent: '', revision: digest(input), sha: a })
      host.close()
      host = open()
      assert.deepEqual(host.handback(op, ''), first)
      assert.throws(() => host.handback(op, key), /stale result/)
      assert.equal(digest(host.read(op, a)), a)
      await assert.rejects(
        host.returnConversation(op, key, input, async () => true),
        /stale/,
      )
      const change = digest('change'),
        k = digest(edit)
      host.reserveConversation(change, digest(input), k)
      host.dispatchConversation(change, k)
      const next = {
        facts,
        slides: JSON.parse(replay({ goal: brief, parent: digest(input), existing: input.slides, change: edit })),
        offsets: {},
      }
      const b = await host.returnConversation(change, k, next, async () => true)
      assert.notEqual(a, b)
      host.close()
      host = open()
      assert.throws(() => host.handback(op, ''), /stale result/)
      const expected = { operation: change, parent: first.revision, revision: digest(next), sha: b }
      assert.deepEqual(host.handback(change, first.revision), expected)
      assert.deepEqual(host.handback(change, first.revision), expected)
      assert.equal(digest(host.read(change, b)), b)
      assert.throws(() => host.reserveConversation(digest('late'), digest(input), digest('new')), /stale parent/)
      assert.equal(digest(host.read(op, a)), a)
      assert.equal(host.conversationJobs().length, 2)
      grant.epoch++
      assert.throws(() => host.handback(change, first.revision))
      assert.deepEqual(host.conversationJobs(), [])
      assert.throws(() => host.read(op, a))
    } finally {
      host.close()
    }
  },
)
