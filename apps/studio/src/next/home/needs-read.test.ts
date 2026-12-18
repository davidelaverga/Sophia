import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '../../api/client.ts'
import { combineReads, failedOf, readyOf } from './needs-read.ts'
import { FIVE, NOW } from './test-support.ts'

describe('how a read ends', () => {
  it('a 401 and a 403 are a closed door, never a failure to read', () => {
    assert.deepEqual(failedOf(new ApiError(401, 'unauthorized', 'x', 'never')), { kind: 'refused', status: 401 })
    assert.deepEqual(failedOf(new ApiError(403, 'forbidden', 'x', 'never')), { kind: 'refused', status: 403 })
  })
  it('anything else is a failure to read', () => {
    assert.deepEqual(failedOf(new ApiError(503, 'dependency_unavailable', 'x', 'safe_read')), { kind: 'failed' })
    assert.deepEqual(failedOf(new Error('offline')), { kind: 'failed' })
  })
  it('a read is on the service’s clock', () => {
    const skewed = readyOf({ needs: FIVE, readAt: new Date(NOW + 60_000).toISOString() }, NOW)
    assert.equal(skewed.kind === 'ready' && skewed.now, NOW + 60_000)
    const unreadable = readyOf({ needs: [], readAt: 'garbage' }, NOW)
    assert.equal(unreadable.kind === 'ready' && unreadable.now, NOW)
  })
})

describe('both reads must have answered (combineReads)', () => {
  const ready = readyOf({ needs: FIVE, readAt: new Date(NOW).toISOString() }, NOW)

  it('needs read first, projects later: Home waits, it does not drop the needs', () => {
    assert.deepEqual(combineReads(ready, 'pending'), { kind: 'loading' })
    assert.equal(combineReads(ready, 'answered'), ready)
  })

  it('the projects read failing is a failed read with Try again, never a dropped note', () => {
    assert.deepEqual(combineReads(ready, 'failed'), { kind: 'failed' })
  })

  it('every other state of the needs read is told first, whatever the projects did', () => {
    for (const state of [{ kind: 'loading' }, { kind: 'slow' }, { kind: 'stopped' }, { kind: 'failed' }] as const) {
      for (const projects of ['pending', 'failed', 'answered'] as const)
        assert.deepEqual(combineReads(state, projects), state)
    }
    const refused = { kind: 'refused', status: 401 } as const
    assert.deepEqual(combineReads(refused, 'failed'), refused)
  })
})
