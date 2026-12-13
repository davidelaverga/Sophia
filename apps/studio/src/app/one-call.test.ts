import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { oneCall } from './one-call.ts'

interface Call {
  projectId: string
}

const call = (projectId: string): Call => ({ projectId })

describe('one call at a time', () => {
  it('ends nobody’s call when a project without one reports', () => {
    const one = oneCall<Call>()
    one.report('pitch', call('pitch'))
    assert.equal(one.report('notes', null), null)
  })

  it('leaves the call before when one starts in another project, and says no end for it', () => {
    const one = oneCall<Call>()
    const pitch = call('pitch')
    one.report('pitch', pitch)
    assert.deepEqual(one.report('notes', call('notes')), { leave: pitch, ended: null })
  })

  it('says the end of the call that runs, as it last reported, once', () => {
    const one = oneCall<Call>()
    one.report('pitch', call('pitch'))
    const ending = call('pitch')
    assert.deepEqual(one.report('pitch', ending), { leave: null, ended: null })
    assert.deepEqual(one.report('pitch', null), { leave: null, ended: ending })
    assert.equal(one.report('pitch', null), null)
  })
})
