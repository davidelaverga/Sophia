import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '../../api/client.ts'
import { atOf, whereOf, withoutResources } from '../../api/needs.ts'
import { routePath } from '../../app/route.ts'
import { perform } from '../surface/perform.ts'
import { destinationOf, handlersFor, LET_IN_WORDS, NOT_AT_THE_DOOR, NOT_ON_HOME } from './handlers.ts'
import type { Destination, HomeDeps } from './handlers.ts'
import { FINCH, FIVE, need as makeNeed, NOW, project } from './test-support.ts'
import type { NeedFacts } from './to-candidates.ts'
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
    assert.deepEqual(result, { ok: true, words: 'Marked as seen.', leaves: true })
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
    assert.deepEqual(first, { ok: false, words: UNKNOWN_OUTCOME, again: true })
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
    assert.equal(offersAgain(refused), false, 'never: the same press would be refused the same')
    const notReply = await press(made, byKind('decision'), 'markSeen')
    assert.equal(notReply.ok, false)
    assert.deepEqual(left, [])
  })
})

/** Whether a result offers the same press again. */
const offersAgain = (result: Awaited<ReturnType<typeof press>>): boolean => !result.ok && Boolean(result.again)

/** A door that records the entries it was asked to let in, and answers as `answer` says. */
const door = (answer: (n: number) => Promise<void> = () => Promise.resolve()) => {
  const asked: string[] = []
  const letIn = (entryId: string) => answer(asked.push(entryId))
  return { asked, letIn }
}

describe('letIn answers the door where the card stands', () => {
  it('lets the guest in by their lobby entry, says so, and the card goes; nothing is opened', async () => {
    const { asked, letIn } = door()
    const { made, seen, left } = deps({ letIn })
    const c = byKind('guest')
    assert.deepEqual(await press(made, c, 'letIn'), { ok: true, words: LET_IN_WORDS, leaves: true })
    assert.deepEqual(asked, ['g1'])
    assert.deepEqual(left, [c.id])
    assert.deepEqual(seen, [])
  })

  it('with no door to answer from here, goes to the room, where the door is', async () => {
    const { made, seen, left } = deps()
    const result = await press(made, byKind('guest'), 'letIn')
    assert.equal(result.ok, true)
    assert.equal(seen.length, 1)
    assert.equal(seen[0]?.kind === 'project' && seen[0].view, 'studio')
    assert.deepEqual(left, [])
  })

  it('on an unknown outcome offers the press again, for the same entry, and the card stays until it is known', async () => {
    const lost = new ApiError(0, 'outcome_unknown', 'No reply', 'never')
    const { asked, letIn } = door((n) => (n === 1 ? Promise.reject(lost) : Promise.resolve()))
    const { made, left } = deps({ letIn })
    const c = byKind('guest')
    assert.deepEqual(await press(made, c, 'letIn'), { ok: false, words: UNKNOWN_OUTCOME, again: true })
    assert.deepEqual(left, [])
    assert.equal((await press(made, c, 'letIn')).ok, true)
    assert.deepEqual(asked, ['g1', 'g1'])
  })

  it('says a refusal as a refusal, and offers it again only where the service says it may be asked again', async () => {
    const refusing = (retry: ApiError['retry']) =>
      deps({ letIn: () => Promise.reject(new ApiError(403, 'forbidden', 'Not permitted', retry)) })
    const never = await press(refusing('never').made, byKind('guest'), 'letIn')
    assert.equal(never.ok, false)
    assert.notEqual(never.words, UNKNOWN_OUTCOME)
    assert.equal(offersAgain(never), false)
    assert.equal(offersAgain(await press(refusing('safe_read').made, byKind('guest'), 'letIn')), true)
  })

  it('lets in only a guest at a door, and no one once the need is gone', async () => {
    const { asked, letIn } = door()
    const { made } = deps({ letIn })
    assert.deepEqual(await press(made, byKind('decision'), 'letIn'), { ok: false, words: NOT_AT_THE_DOOR })
    const gone = deps({ letIn, needs: () => [] })
    assert.equal((await press(gone.made, byKind('guest'), 'letIn')).ok, false)
    assert.deepEqual(asked, [])
  })
})

describe('markSeen offers the press again only where it can change the answer', () => {
  const refusedAs = async (retry: ApiError['retry']) => {
    const { made } = deps({ markSeen: () => Promise.reject(new ApiError(409, 'conflict', 'Not now', retry)) })
    const result = await press(made, byKind('reply'), 'markSeen')
    return offersAgain(result)
  }

  it('where the service says it may be asked again', async () => {
    for (const retry of ['safe_read', 'same_admission_key', 'reconcile_first'] as const) {
      assert.equal(await refusedAs(retry), true, retry)
    }
  })

  it('not where it says never, or to sign in again first', async () => {
    for (const retry of ['never', 'reauthorize'] as const) assert.equal(await refusedAs(retry), false, retry)
  })

  it('not where nothing is waiting any more, or the card is not a reply', async () => {
    const { made } = deps({ needs: () => [] })
    const gone = await press(made, byKind('reply'), 'markSeen')
    assert.equal(offersAgain(gone), false)
    const notReply = await press(deps().made, byKind('decision'), 'markSeen')
    assert.equal(offersAgain(notReply), false)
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

const odd = (over: Partial<NeedFacts> = {}): NeedFacts =>
  makeNeed({
    id: 'poll:p1',
    kind: 'poll',
    title: 'Pick a date',
    ref: { kind: 'poll', id: 'p1', within: null, resourceId: null },
    ...over,
  })
const build = (n: NeedFacts) => toCandidates([n], [project()], NOW, 'simulated').candidates

describe('a need of a kind this Studio does not know (other)', () => {
  it('opens its project’s front, not "This is no longer waiting"', async () => {
    const n = odd()
    const [c] = build(n)
    assert.equal(c?.kind, 'other')
    const { made, seen } = deps({ needs: () => [n] })
    const result = await perform({ action: 'openRecord' }, c?.id ?? '', build(n), handlersFor(made))
    assert.deepEqual(result, { ok: true, words: 'Opened.' })
    assert.deepEqual(seen, [
      {
        kind: 'project',
        projectId: FINCH,
        view: 'studio',
        at: {},
        path: routePath({ projectId: FINCH, view: 'studio' }),
      },
    ])
  })

  it('opens Personal when it is private', async () => {
    const n = odd({ projectId: null, projectTitle: null })
    const { made, seen } = deps({ needs: () => [n] })
    const result = await perform({ action: 'openRecord' }, build(n)[0]?.id ?? '', build(n), handlersFor(made))
    assert.equal(result.ok, true)
    assert.deepEqual(seen, [
      { kind: 'personal', turnId: null, path: routePath({ projectId: null, view: 'studio', place: 'personal' }) },
    ])
  })

  it('still says so when the need is no longer read', async () => {
    const n = odd()
    const { made, seen } = deps({ needs: () => [] })
    const result = await perform({ action: 'openRecord' }, build(n)[0]?.id ?? '', build(n), handlersFor(made))
    assert.equal(result.ok, false)
    assert.deepEqual(seen, [])
  })

  it('also opens a need of a known kind whose reference this Studio does not know, by its scope', () => {
    const n = makeNeed({
      id: 'decision:odd',
      kind: 'decision',
      ref: { kind: 'poll', id: 'x', within: null, resourceId: null },
    })
    const [c] = build(n)
    assert.ok(c && destinationOf(c, [n])?.kind === 'project')
  })
})

describe('opening a reply is its seen mark, as on today’s Home', () => {
  it('marks it once the move is made, and the reply leaves Home', async () => {
    const { made, marks, left, seen } = deps()
    const c = byKind('reply')
    await press(made, c, 'openRecord')
    await Promise.resolve()
    assert.equal(seen.length, 1)
    assert.deepEqual(marks, ['reply:t9'])
    assert.deepEqual(left, [c.id])
  })

  it('marks nothing for any other kind', async () => {
    const { made, marks } = deps()
    for (const kind of ['decision', 'permission', 'guest', 'mention']) await press(made, byKind(kind), 'openRecord')
    assert.deepEqual(marks, [])
  })

  it('a failure is silent: the move stands, nothing is said and nothing leaves', async () => {
    const { made, seen, left } = deps({
      markSeen: () => Promise.reject(new ApiError(503, 'dependency_unavailable', 'x', 'safe_read')),
    })
    const result = await press(made, byKind('reply'), 'openRecord')
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.deepEqual(result, { ok: true, words: 'Opened.' })
    assert.equal(seen.length, 1)
    assert.deepEqual(left, [])
  })
})
