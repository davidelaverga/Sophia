import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '../../api/client.ts'
import { atOf, whereOf, withoutResources } from '../../api/needs.ts'
import { routePath } from '../../app/route.ts'
import { perform } from '../surface/perform.ts'
import { destinationOf, handlersFor, NOT_ON_HOME } from './handlers.ts'
import type { Destination, HomeDeps } from './handlers.ts'
import { FIVE, NOW, project } from './test-support.ts'
import { toCandidates } from './to-candidates.ts'
import type { Candidate } from './candidates.ts'
import { UNKNOWN_OUTCOME } from '../surface/host-view.ts'

const candidates = toCandidates(FIVE, [project()], NOW, 'simulated').candidates
const byKind = (kind: string): Candidate => {
  const c = candidates.find((x) => x.kind === kind)
  assert.ok(c)
  return c
}

function deps(over: Partial<HomeDeps> = {}) {
  const seen: Destination[] = []
  const left: string[] = []
  const marks: string[] = []
  const made: HomeDeps = {
    needs: () => FIVE,
    navigate: (d) => void seen.push(d),
    markSeen: (id) => {
      marks.push(id)
      return Promise.resolve()
    },
    onSeen: (id) => void left.push(id),
    ...over,
  }
  return { made, seen, left, marks }
}
const press = (made: HomeDeps, c: Candidate, action: string) => perform({ action }, c.id, candidates, handlersFor(made))

describe('openRecord lands where api/needs.ts says', () => {
  for (const need of FIVE) {
    it(`for a ${need.kind}`, async () => {
      const { made, seen } = deps()
      const c = byKind(need.kind)
      const result = await press(made, c, 'openRecord')
      assert.equal(result.ok, true)
      assert.equal(seen.length, 1)
      const where = whereOf({ kind: need.kind as never, projectId: need.projectId, ref: need.ref as never })
      const got = seen[0]
      if ('place' in where) {
        assert.deepEqual(got, {
          kind: 'personal',
          turnId: 't9',
          path: routePath({ projectId: null, view: 'studio', place: 'personal' }),
        })
      } else {
        assert.deepEqual(got, {
          kind: 'project',
          ...where,
          path: routePath({ projectId: where.projectId, view: where.view }),
        })
      }
    })
  }

  it('hands a permission on as Resources, as today’s Places asks, which then opens its task', () => {
    const c = byKind('permission')
    const d = destinationOf(c, FIVE)
    assert.ok(d && d.kind === 'project')
    assert.equal(d.view, 'resources')
    assert.deepEqual(withoutResources(d.view, d.at), { view: 'work', at: { taskId: 'task-1' } })
    assert.deepEqual(d.at, atOf(FIVE[0]?.ref as never))
  })

  it('says so in words when the record is gone', async () => {
    const { made, seen } = deps({ needs: () => [] })
    const result = await press(made, byKind('decision'), 'openRecord')
    assert.equal(result.ok, false)
    assert.equal(seen.length, 0)
  })
})

describe('a live room', () => {
  it('opens its project', async () => {
    const live = toCandidates([], [project({ room: { people: ['Mara'], sophia: true } })], NOW, 'simulated').candidates
    const { made, seen } = deps()
    const result = await perform({ action: 'openRecord' }, live[0]?.id ?? '', live, handlersFor(made))
    assert.equal(result.ok, true)
    assert.equal(seen[0]?.kind, 'project')
  })
})

describe('markSeen', () => {
  it('marks the reply by its need id and tells the host it left', async () => {
    const { made, marks, left } = deps()
    const c = byKind('reply')
    const result = await press(made, c, 'markSeen')
    assert.deepEqual(result, { ok: true, words: 'Marked as seen.' })
    assert.deepEqual(marks, ['reply:t9'])
    assert.deepEqual(left, [c.id])
  })

  it('on an unknown outcome offers to try again, and the press again marks the same need', async () => {
    let calls = 0
    const { made, marks, left } = deps({
      markSeen: (id) => {
        marks.push(id)
        calls += 1
        return calls === 1 ? Promise.reject(new ApiError(0, 'outcome_unknown', 'No reply', 'never')) : Promise.resolve()
      },
    })
    const c = byKind('reply')
    const first = await press(made, c, 'markSeen')
    assert.deepEqual(first, { ok: false, words: UNKNOWN_OUTCOME })
    assert.deepEqual(left, [])
    const second = await press(made, c, 'markSeen')
    assert.equal(second.ok, true)
    assert.deepEqual(marks, ['reply:t9', 'reply:t9'])
  })

  it('says a refusal as a refusal, and marks only a reply', async () => {
    const { made, left } = deps({
      markSeen: () => Promise.reject(new ApiError(403, 'forbidden', 'Not permitted', 'never')),
    })
    const refused = await press(made, byKind('reply'), 'markSeen')
    assert.equal(refused.ok, false)
    assert.notEqual(refused.words, UNKNOWN_OUTCOME)
    const notReply = await press(made, byKind('decision'), 'markSeen')
    assert.equal(notReply.ok, false)
    assert.deepEqual(left, [])
  })
})

describe('what Home does not serve yet', () => {
  for (const action of ['joinRoom', 'approveVersion', 'sendToBuild', 'pinComment']) {
    it(`refuses ${action} in words`, async () => {
      const { made, seen, marks } = deps()
      const result = await press(made, byKind('decision'), action)
      assert.deepEqual(result, { ok: false, words: NOT_ON_HOME })
      assert.deepEqual([seen.length, marks.length], [0, 0])
    })
  }
})
