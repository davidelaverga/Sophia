import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { atPace } from './at-pace.ts'

const pace = () => {
  const taken: string[] = []
  return { taken, ...atPace<number>(60, (who, n) => taken.push(`${who}${String(n)}`)) }
}

describe('what each says of themselves in a call', () => {
  let now = 0
  const passes = (ms: number) => {
    now += ms
    mock.timers.tick(ms)
  }
  beforeEach(() => {
    now = 1000
    mock.timers.enable({ apis: ['setTimeout'] })
    mock.method(performance, 'now', () => now)
  })
  afterEach(() => {
    mock.timers.reset()
    mock.restoreAll()
  })
  it('is taken at once, and then the last of what came too soon', () => {
    const { taken, take } = pace()
    for (let n = 1; n <= 50; n += 1) take('ana', n)
    assert.deepEqual(taken, ['ana1'])
    passes(60)
    assert.deepEqual(taken, ['ana1', 'ana50'])
    passes(60)
    take('ana', 51)
    assert.deepEqual(taken, ['ana1', 'ana50', 'ana51'])
  })
  it('never holds back another’s', () => {
    const { taken, take } = pace()
    take('ana', 1)
    take('bea', 1)
    assert.deepEqual(taken, ['ana1', 'bea1'])
  })
  it('isn’t told of whoever left', () => {
    const { taken, take, forget } = pace()
    take('ana', 1)
    take('ana', 2)
    forget('ana')
    passes(600)
    assert.deepEqual(taken, ['ana1'])
  })
})
